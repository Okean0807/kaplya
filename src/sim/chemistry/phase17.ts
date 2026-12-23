/**
 * Phase 17: acid-base reagents, hydrogen peroxide, a metal chelator and the unit scale.
 * Pure kinetics: no World, no random numbers, no grid size.
 *
 * All five reagents are "lazy" (see lazy.ts): the fields appear with the first dose, so a world that never
 * received one executes the same floating-point operations as before.
 */
import { phFromCo2 } from "./rates.ts";

/**
 * Unit scale (A022). Air-saturated fresh water at 20 °C holds 9.09 mg/L = 284 µM O₂ and the model calls that 0.78,
 * so one pool unit is 284 / 0.78 = 364 µM. Reactions exchange C, N, P and O₂ in the same pool units, therefore one
 * scale serves all pools that take part in them.
 */
export const O2_SATURATION_UM = 284;
export const O2_SATURATION_UNITS = 0.78;
export const UM_PER_UNIT = O2_SATURATION_UM / O2_SATURATION_UNITS;

export function unitsToMicromolar(units: number): number {
  return units * UM_PER_UNIT;
}

export function micromolarToUnits(um: number): number {
  return um / UM_PER_UNIT;
}

/** [H⁺] in µM of a pH and back. */
export function phToMicromolarH(pH: number): number {
  return 10 ** (6 - pH);
}

/** Acid-base (A023). Background alkalinity of the drop when `alkalinity` = 1: 0.3 units ≈ 109 µeq/L, soft water. */
export const BACKGROUND_ALK_UNITS = 0.3;
export const KW = 1e-14;
/** CO₂ + OH⁻ → HCO₃⁻, 1/s. */
export const CO2_HYDROXYL_RATE = 1.5;
export const PH_MIN = 2;
export const PH_MAX = 12;

/** Ambipolar diffusion of the added electrolyte, µm²/s: HCl 3.3e-9, NaOH 2.1e-9, NaHCO₃ 1.26e-9 m²/s (dilute, 25 °C). */
export const D_ACID = 3300;
export const D_BASE = 2130;
export const D_BICARBONATE = 1260;
/** H₂O₂ 1.4e-9 m²/s; EDTA and Cu-EDTA ~6e-10 m²/s. */
export const D_PEROXIDE = 1400;
export const D_CHELATOR = 600;

/**
 * pH with added strong acid, strong base and bicarbonate (pool units). The charge balance
 * H + A = Kc/H + Kw/H, A = alkalinity, is solved for H. Kc is taken from the model's own phFromCo2, so with nothing
 * added the result is phFromCo2 itself, and the added ions act with the slope of a real carbonate buffer.
 */
export function phWithIons(co2: number, alkalinity: number, acid: number, base: number, bicarbonate: number): number {
  const plain = phFromCo2(co2, alkalinity);
  if (!(acid > 0) && !(base > 0) && !(bicarbonate > 0)) return plain;
  const toMolar = UM_PER_UNIT * 1e-6;
  const h0 = 10 ** -plain;
  const a0 = BACKGROUND_ALK_UNITS * Math.max(0.25, alkalinity) * toMolar;
  // free OH⁻ only survives where CO₂ is used up: below the 0.02 floor of phFromCo2 the carbonate term follows CO₂ to zero
  const carbon = base > 0 ? Math.min(1, Math.max(0, co2) / 0.02) : 1;
  const q = Math.max(0, h0 * (a0 + h0) - KW) * carbon + KW;
  const a = a0 + (Math.max(0, bicarbonate) + Math.max(0, base) - Math.max(0, acid)) * toMolar;
  const root = Math.sqrt(a * a + 4 * q);
  const h = a >= 0 ? (2 * q) / (a + root) : (root - a) / 2;
  return Math.min(PH_MAX, Math.max(PH_MIN, -Math.log10(Math.max(1e-14, h))));
}

/** Free ammonia NH₃ is the toxic form (A023): pKa 9.25 at 25 °C. */
export const AMMONIA_PKA = 9.25;
/** NH₃ tolerated without harm, units (≈ 11 µM), and pH-type damage per second per unit above it. */
export const AMMONIA_SAFE = 0.03;
export const AMMONIA_HARM = 0.6;

export function ammoniaFraction(pH: number): number {
  return 1 / (1 + 10 ** (AMMONIA_PKA - pH));
}

export function ammoniaDamage(ammonium: number, pH: number): number {
  return AMMONIA_HARM * Math.max(0, Math.max(0, ammonium) * ammoniaFraction(pH) - AMMONIA_SAFE);
}

/** Share of dissolved copper that is free Cu²⁺ (first hydrolysis, pK 7.7), relative to the same water without reagents. */
export const COPPER_HYDROLYSIS_PK = 7.7;
export function copperAvailability(pH: number, plainPH: number): number {
  const free = (p: number) => 1 / (1 + 10 ** (p - COPPER_HYDROLYSIS_PK));
  return free(pH) / free(plainPH);
}

/** Hydrogen peroxide (A024). H₂O₂ → H₂O + ½ O₂, first order: trace decay in the dark plus photolysis. */
export const PEROXIDE_DARK_RATE = 0.003;
export const PEROXIDE_LIGHT_RATE = 0.006;
/** Catalase of one cell: share of the peroxide in its grid cell destroyed per second. */
export const CATALASE_BASE = 0.06;
export const CATALASE_GAIN = 0.3;
/** Reactive-oxygen pressure per unit H₂O₂, through the existing ROS → damage → repair machinery. */
export const PEROXIDE_ROS_GAIN = 8;

export function peroxideDecayRate(light: number): number {
  return PEROXIDE_DARK_RATE + PEROXIDE_LIGHT_RATE * Math.min(2, Math.max(0, light));
}

export function catalaseRate(antioxidant: number, active: boolean): number {
  return (CATALASE_BASE + CATALASE_GAIN * Math.min(1, Math.max(0, antioxidant))) * (active ? 1 : 0.1);
}

export function peroxidePressure(peroxide: number): number {
  return PEROXIDE_ROS_GAIN * Math.max(0, peroxide);
}

/**
 * Lethal oxidative damage (A026). Growth already stops at damage > 1 (splitBudget); without a lethal limit damage grew
 * without bound and poisoned cells, resting as persisters, outlived healthy ones. The value is twice the growth stop.
 * The highest damage any cell reaches in the earlier copper presets is 1.96 on 4 grid layers and 1.78 on 6, so their trajectories do not change.
 */
export const OXIDATIVE_LETHAL_DAMAGE = 2;

/** Cu²⁺ + EDTA → Cu-EDTA, 1 : 1, irreversible at log K = 18.8 (A025). Rate toward completion, 1/s. */
export const CHELATION_RATE = 2;
