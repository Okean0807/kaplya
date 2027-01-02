import { smoothstep } from "./rates.ts";
import type { Tolerance } from "./phase21.ts";
import {
  combineLimits,
  lightAtDepth,
  osmoticStress,
  phFactor,
  phFromCo2,
  photoFactor,
  relativeMonod,
  temperatureResponse,
  temperatureStress,
  type LimitationMode,
} from "./rates.ts";
import { GLUCOSE_HALF, GLUCOSE_REF, GLUCOSE_VMAX_RATIO } from "./phase11.ts";

export type LifePhase = "active" | "stressed" | "dormant" | "dead";

export type DeathCause =
  | "starvation"
  | "hypoxia"
  | "osmoticStress"
  | "oxidative"
  | "temperature"
  | "pH"
  | "toxicity"
  | "predation"
  | "lysis"
  | "age";

export type PhysiologicalState = {
  energy: number;
  biomass: number;
  oxygenStress: number;
  osmoticStress: number;
  temperatureStress: number;
  pHStress: number;
  nutrientStress: number;
  toxinStress: number;
  phase: LifePhase;
};

export type MediumSample = {
  oxygen: number;
  co2: number;
  doc: number;
  nitrogen: number;
  phosphorus: number;
  solids: number;
  pH: number;
  /** Phase 11: glucose around the cell. Absent = none. */
  glucose?: number;
};

/**
 * Local cell increments per second (positive = release).
 * `reduced` is pool-units of organic carbon kept in the body, not a grid delta.
 */
export type ChemFlux = {
  oxygen: number;
  co2: number;
  doc: number;
  ammonium: number;
  nitrate: number;
  phosphate: number;
  reduced: number;
};

export type AssimilationInput = {
  photo: number;
  scavenge: number;
  filter: number;
  hunt: number;
  speed: number;
  size: number;
  armor: number;
  life: number;
  mutate: number;
  school: number;
  venom: number;
  latch: number;
  graze: number;
  sip: number;
  light: number;
  zUm: number;
  heightUm: number;
  turbidity: number;
  mineralFactor: number;
  temperatureC: number;
  medium: MediumSample;
  favored: boolean;
  dormant: boolean;
  weatherSnow: boolean;
  lightPower: number;
  headcount: number;
  latchers: number;
  venoms: number;
  toxinCost: number;
  limitation: LimitationMode;
  /** Phase 21B. Absent: the common ranges. */
  tolerance?: Tolerance;
};

export type Assimilation = {
  energyRate: number;
  maintenance: number;
  photosynthesis: number;
  heterotrophy: number;
  respiration: number;
  flux: ChemFlux;
  state: PhysiologicalState;
  /** Phase 11: energy rate from glucose. Present only when glucose was around the cell. */
  heteroGlucose?: number;
  /** Damage per second added to each accumulator. Negative values heal. */
  damage: { hypoxia: number; osmotic: number; heat: number; ph: number };
};

const N_REF = 0.4;
const P_REF = 0.3;
const CO2_REF = 0.3;
const O2_REF = 0.72;
/** Phase 13 (A019): 1.8x scale on single-Monod DOC (K = 0.08) & glucose restores rich-medium GROWTH_CLOCK = 8 rate. */
export const HETERO_VMAX_SCALE = 1.8;

function blankFlux(): ChemFlux {
  return { oxygen: 0, co2: 0, doc: 0, ammonium: 0, nitrate: 0, phosphate: 0, reduced: 0 };
}

/**
 * Causal metabolism. At 20 °C, O₂ 0.72, CO₂ 0.30, DOC 0.24, N 0.4, P 0.3
 * the energy rate stays close to the old gain − cost, but each term is a
 * real uptake or a real maintenance respiration.
 */
export function assimilate(input: AssimilationInput, biomass: number, energy: number): Assimilation {
  const q = temperatureResponse(input.temperatureC);
  const i = lightAtDepth(input.light, input.zUm, input.heightUm, input.turbidity);
  const curve = photoFactor(i);
  const m = input.medium;
  const co2L = relativeMonod(m.co2, 0.08, CO2_REF);
  const nL = relativeMonod(m.nitrogen, 0.09, N_REF);
  const pL = relativeMonod(m.phosphorus, 0.07, P_REF);
  const o2L = relativeMonod(m.oxygen, 0.1, O2_REF);
  const docL = relativeMonod(m.doc, 0.08, 0.24);
  const nutrients = combineLimits([nL, pL], input.limitation);
  const tol = input.tolerance;
  const phF = tol ? phFactor(m.pH, tol.pHLow, tol.pHHigh) : phFactor(m.pH);
  // A085: a salt lover is hurt by fresh water, not by salt
  const osmo = tol?.brine ? 1 - smoothstep(tol.brine[0], tol.brine[1], m.solids) : tol ? osmoticStress(m.solids, input.armor) * (1 - tol.salt) : osmoticStress(m.solids, input.armor);
  const tStress = temperatureStress(input.temperatureC, tol?.hotC);
  const osmoGain = 1 - osmo * 0.55;
  const nutrientStress = Math.min(1, Math.max(0, 1 - Math.min(nL, pL)));
  const oxygenStress = Math.min(1, Math.max(0, 1 - Math.min(1.4, o2L)));
  const phStress = Math.min(1, Math.max(0, 1 - phF));

  let photo =
    input.photo *
    curve *
    input.mineralFactor *
    6.4 *
    q *
    Math.min(1.7, co2L) *
    Math.min(1.7, nutrients) *
    phF *
    osmoGain;
  if (input.favored) photo += 2.35 * osmoGain;
  if (input.lightPower > 1.05 && input.photo > 0.55) photo *= 1.08;
  if (input.weatherSnow) photo *= 0.58 + input.armor * 0.16;
  if (input.dormant) photo *= 0.04;

  // Phase 13 (A019): DOC saturates once by Monod (K = 0.08, reference 0.24); HETERO_VMAX_SCALE = 1.8 restores rich-medium growth while keeping K_half = 0.08 and ABX energy balance intact
  const heteroBase =
    (input.scavenge * 2.4 + input.filter * 1.15) * 0.24 * HETERO_VMAX_SCALE * q * Math.min(1.6, o2L) * docL * phF * osmoGain;
  let hetero = input.dormant ? heteroBase * 0.04 : heteroBase;
  // Phase 11 (A011): glucose rides the same heterotrophic path as DOC with a lower half-saturation and a higher maximum
  let heteroGlucose = 0;
  if (m.glucose !== undefined && m.glucose > 0) {
    const glucoseL = relativeMonod(m.glucose, GLUCOSE_HALF, GLUCOSE_REF);
    const glucoseBase =
      (input.scavenge * 2.4 + input.filter * 1.15) *
      GLUCOSE_REF *
      HETERO_VMAX_SCALE *
      q *
      Math.min(1.6, o2L) *
      glucoseL *
      phF *
      osmoGain *
      GLUCOSE_VMAX_RATIO;
    heteroGlucose = input.dormant ? glucoseBase * 0.04 : glucoseBase;
  }

  if (tol) {
    photo *= tol.income;
    hetero *= tol.income;
    heteroGlucose *= tol.income;
  }

  const metab =
    0.34 +
    input.speed * 0.52 +
    input.hunt * (input.venom > 0.7 ? 0.28 : 0.55) +
    input.graze * 0.12 +
    input.scavenge * 0.16 +
    input.photo * 0.16 +
    input.filter * 0.14 +
    input.venom * (input.speed < 0.4 ? 0.06 : 0.16) +
    input.latch * 0.1 +
    input.school * 0.05 +
    input.mutate * 0.18;
  let maintenance = (1.05 + input.size * 1.05) * metab * 1.02 * q;
  maintenance *= 0.82 + 0.18 * Math.max(0.2, biomass);
  maintenance *= 1 + osmo * 0.85;
  maintenance *= 1 + tStress * 1.5;
  if (input.lightPower < 0.5 && input.photo > 0.62 && input.scavenge + input.hunt + input.filter < 0.4) maintenance *= 1.12;
  if (input.dormant) maintenance *= 0.015;
  if (input.latch > 0.55 && input.latchers > 16) maintenance *= 1 + (input.latchers - 16) * 0.055;
  if (input.venom > 0.62 && input.venom > input.filter && input.venoms > 24) maintenance *= 1 + (input.venoms - 24) * 0.03;
  if (input.headcount > 300) maintenance *= 1 + (input.headcount - 300) / 900;
  if (tol?.pump) maintenance *= 1 - tol.pump * Math.min(1, Math.max(0, i));
  maintenance += Math.max(0, input.toxinCost);

  const aerobic = Math.min(1.4, o2L);
  const respire = maintenance * (0.35 + 0.65 * aerobic);
  let energyRate = photo + hetero - maintenance;
  if (heteroGlucose > 0) energyRate += heteroGlucose;

  const flux = blankFlux();
  const rest = input.dormant ? 0.05 : 1;
  if (photo > 0) {
    flux.oxygen += photo * 0.012 * rest;
    flux.co2 -= photo * 0.011 * rest;
    flux.ammonium -= photo * 0.0032 * rest;
    flux.phosphate -= photo * 0.0026 * rest;
    flux.reduced += photo * 0.0000048 * rest;
    flux.doc += photo * 0.0011 * rest;
  }
  if (hetero > 0) {
    flux.doc -= hetero * 0.01 * rest;
    flux.oxygen -= hetero * 0.009 * rest;
    flux.co2 += hetero * 0.008 * rest;
    flux.reduced += hetero * 0.000003 * rest;
  }
  if (respire > 0) {
    flux.oxygen -= respire * 0.008 * rest;
    flux.co2 += respire * 0.007 * rest;
    flux.reduced -= respire * 0.0000022 * rest;
  }

  const phase: LifePhase = input.dormant
    ? "dormant"
    : Math.max(oxygenStress, osmo, tStress, phStress, nutrientStress) > 0.45
      ? "stressed"
      : "active";

  const hurt = (stress: number, line: number) => (input.dormant ? -0.01 : stress > line ? 0.03 : -0.025);
  return {
    energyRate,
    maintenance,
    photosynthesis: photo,
    heterotrophy: hetero,
    respiration: heteroGlucose > 0 ? hetero + heteroGlucose + respire : hetero + respire,
    flux,
    ...(heteroGlucose > 0 ? { heteroGlucose } : {}),
    state: {
      energy,
      biomass,
      oxygenStress,
      osmoticStress: osmo,
      temperatureStress: tStress,
      pHStress: phStress,
      nutrientStress,
      toxinStress: Math.min(1, input.toxinCost / 4),
      phase,
    },
    damage: {
      hypoxia: input.photo > 0.45 ? -0.02 : hurt(oxygenStress, 0.72),
      osmotic: hurt(osmo, 0.7),
      heat: hurt(tStress, 0.6),
      ph: hurt(phStress, 0.55),
    },
  };
}

export function phaseOf(dormant: boolean, dead: boolean, stress: number): LifePhase {
  if (dead) return "dead";
  if (dormant) return "dormant";
  if (stress > 0.45) return "stressed";
  return "active";
}

export { phFromCo2 };
