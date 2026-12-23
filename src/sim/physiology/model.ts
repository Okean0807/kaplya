import { relativeMonod } from "../chemistry/rates.ts";
import { copperPressure } from "../chemistry/phase11.ts";
import { peroxidePressure } from "../chemistry/phase17.ts";

/**
 * Physiology sits on top of the existing assimilation.
 * It does not invent a second metabolism or a scripted winner.
 * Alleles already expressed by the genome are the only source of new capabilities.
 */

export type CarbonSource = "organic" | "inorganic" | "detritus" | "prey";
export type EnergySource = "light" | "organic" | "detritus" | "prey";
export type ElectronDonor = "organic" | "inorganic" | "light";
export type ElectronAcceptor = "oxygen" | "co2" | "nitrate" | "sulfate";
export type StrategyId = "aerobic" | "facultative" | "anaerobic";
export type PathwayId = "aerobic" | "alternative";

export type MetabolicStrategy = {
  mode: StrategyId;
  carbon: CarbonSource[];
  energy: EnergySource[];
  donors: ElectronDonor[];
  acceptors: ElectronAcceptor[];
};

export type LimitationState = {
  carbon: number;
  nitrogen: number;
  phosphorus: number;
  oxygen: number;
  light: number;
  temperature: number;
  osmotic: number;
};

export type CellPhys = {
  pathway: PathwayId;
  switchLeft: number;
  ros: number;
  damage: number;
  memoryO2: number;
  memoryNutrient: number;
  memoryStress: number;
  limitC: number;
  limitN: number;
  limitP: number;
  limitO2: number;
  limitLight: number;
  growth: number;
  mode: StrategyId;
};

export type TraitSketch = {
  photo: number;
  scavenge: number;
  filter: number;
  graze: number;
  hunt: number;
  sip: number;
  spore: number;
  speed: number;
  sense: number;
  armor: number;
  venom: number;
  latch: number;
  school: number;
  oxygenAllele: number;
  heatAllele: number;
  resistant: boolean;
};

export type LocalMedium = {
  oxygen: number;
  co2: number;
  doc: number;
  nitrogen: number;
  phosphorus: number;
  light: number;
  pH: number;
  temperature: number;
  osmolarity: number;
  /** Phase 11: free copper around the cell. Absent = none. */
  copper?: number;
  /** Phase 17: hydrogen peroxide around the cell. Absent = none. */
  peroxide?: number;
};

export const SWITCH_SECONDS = 2.8;

const DOC_REF = 0.24;
const N_REF = 0.4;
const P_REF = 0.3;
const O2_REF = 0.72;

/** Canonical cellular stoichiometry used by the internal C/N/P reserve. */
export const RESERVE_N_PER_C = 0.16;
export const RESERVE_P_PER_C = 0.03;

/**
 * Fraction of a structural body that can currently be rebuilt from internal C/N/P stores.
 * This is a material-availability metric, not an energy conversion law.
 */
export function reserveReadiness(
  carbonReserve: number,
  nitrogenReserve: number,
  phosphorusReserve: number,
  structuralCarbon: number,
): number {
  const c = Math.max(0, carbonReserve);
  const n = Math.max(0, nitrogenReserve);
  const p = Math.max(0, phosphorusReserve);
  const body = Math.max(1e-12, structuralCarbon);
  return clamp01(Math.min(c / body, n / (body * RESERVE_N_PER_C), p / (body * RESERVE_P_PER_C)));
}

/** Whether the reserve can fund the requested fraction of a new body materially. */
export function reserveCanBuild(
  fraction: number,
  carbonReserve: number,
  nitrogenReserve: number,
  phosphorusReserve: number,
  structuralCarbon: number,
): boolean {
  const need = Math.max(0, fraction);
  return reserveReadiness(carbonReserve, nitrogenReserve, phosphorusReserve, structuralCarbon) + 1e-12 >= need;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function num(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

export function defaultPhys(): CellPhys {
  return {
    pathway: "aerobic",
    switchLeft: 0,
    ros: 0,
    damage: 0,
    memoryO2: 0.72,
    memoryNutrient: 0.45,
    memoryStress: 0,
    limitC: 1,
    limitN: 1,
    limitP: 1,
    limitO2: 1,
    limitLight: 1,
    growth: 1,
    mode: "facultative",
  };
}

export function normalizePhys(raw: Partial<CellPhys> | null | undefined): CellPhys {
  const base = defaultPhys();
  if (!raw) return base;
  const mode: StrategyId = raw.mode === "aerobic" || raw.mode === "anaerobic" || raw.mode === "facultative" ? raw.mode : base.mode;
  return {
    pathway: raw.pathway === "alternative" ? "alternative" : "aerobic",
    switchLeft: Math.max(0, num(raw.switchLeft, 0)),
    ros: Math.max(0, num(raw.ros, 0)),
    damage: Math.max(0, num(raw.damage, 0)),
    memoryO2: num(raw.memoryO2, base.memoryO2),
    memoryNutrient: num(raw.memoryNutrient, base.memoryNutrient),
    memoryStress: Math.max(0, num(raw.memoryStress, 0)),
    limitC: clamp01(num(raw.limitC, 1)),
    limitN: clamp01(num(raw.limitN, 1)),
    limitP: clamp01(num(raw.limitP, 1)),
    limitO2: clamp01(num(raw.limitO2, 1)),
    limitLight: clamp01(num(raw.limitLight, 1)),
    growth: clamp01(num(raw.growth, 1)),
    mode,
  };
}

/** Genetic oxygen handling plus defence. Not a random antioxidant knob. */
export function antioxidantCapacity(oxygenAllele: number, armor: number, heatAllele: number): number {
  return clamp01(0.55 * oxygenAllele + 0.3 * armor + 0.15 * heatAllele);
}

export function strategyMode(t: TraitSketch): StrategyId {
  const organic = t.scavenge + t.filter + t.graze + t.sip;
  if (t.oxygenAllele < 0.28 && t.spore > 0.32 && t.photo < 0.25) return "anaerobic";
  if (t.oxygenAllele > 0.55 && organic < 0.4) return "aerobic";
  if (organic > 0.35 && t.oxygenAllele > 0.18) return "facultative";
  if (t.oxygenAllele > 0.48) return "aerobic";
  return "facultative";
}

export function strategyOf(t: TraitSketch): MetabolicStrategy {
  const organic = t.scavenge + t.filter + t.graze + t.sip;
  const carbon: CarbonSource[] = [];
  const energy: EnergySource[] = [];
  const donors: ElectronDonor[] = [];
  if (t.photo > 0.28) {
    carbon.push("inorganic");
    energy.push("light");
    donors.push("light");
  }
  if (organic > 0.28) {
    carbon.push("organic");
    energy.push("organic");
    donors.push("organic");
  }
  if (t.scavenge > 0.35 || t.sip > 0.35) {
    carbon.push("detritus");
    energy.push("detritus");
  }
  if (t.hunt > 0.4 || t.graze > 0.45) {
    carbon.push("prey");
    energy.push("prey");
  }
  if (carbon.length === 0) carbon.push("organic");
  if (energy.length === 0) energy.push("organic");
  if (donors.length === 0) donors.push("organic");
  const mode = strategyMode(t);
  const acceptors: ElectronAcceptor[] = [];
  if (mode !== "anaerobic") acceptors.push("oxygen");
  if (t.photo > 0.28) acceptors.push("co2");
  acceptors.push("nitrate", "sulfate");
  return { mode, carbon, energy, donors, acceptors };
}

/**
 * Yield of an acceptor. Nitrate and sulfate stay at zero:
 * those pathways are named, not simulated, until they have their own check.
 * CO₂ is only the photosynthetic acceptor, not a fermentative one.
 */
export function acceptorYield(acceptor: ElectronAcceptor, capable: boolean): number {
  if (!capable) return 0;
  if (acceptor === "oxygen") return 1;
  if (acceptor === "co2") return 0.62;
  return 0;
}

export function transportYield(donor: ElectronDonor, acceptor: ElectronAcceptor, capable: boolean): number {
  if (acceptor === "nitrate" || acceptor === "sulfate") return 0;
  if (donor === "light" && acceptor === "co2") return capable ? acceptorYield("co2", true) : 0;
  if (donor === "organic" && acceptor === "oxygen") return 0.8 * acceptorYield("oxygen", capable);
  return 0;
}

export function limitationsOf(local: LocalMedium, mode: StrategyId, photo: number): LimitationState {
  const carbon = clamp01(relativeMonod(local.doc + (photo > 0.4 ? local.co2 * 0.4 : 0), 0.08, DOC_REF));
  const nitrogen = clamp01(Math.min(1.4, relativeMonod(local.nitrogen, 0.09, N_REF)) / 1.4);
  const phosphorus = clamp01(Math.min(1.4, relativeMonod(local.phosphorus, 0.07, P_REF)) / 1.4);
  const oxygenRaw = clamp01(Math.min(1.4, relativeMonod(local.oxygen, 0.1, O2_REF)) / 1.4);
  const oxygen = mode === "anaerobic" ? 1 : mode === "facultative" ? Math.max(oxygenRaw, 0.45) : oxygenRaw;
  const light = photo > 0.35 ? clamp01(local.light / 0.62) : 1;
  return {
    carbon,
    nitrogen,
    phosphorus,
    oxygen,
    light,
    temperature: 1,
    osmotic: 1,
  };
}

/** Liebig gate. Limitation is not damage: a zero here only stops growth. */
export function liebig(limit: LimitationState): number {
  return Math.min(limit.carbon, limit.nitrogen, limit.phosphorus, limit.oxygen, limit.light);
}

export function remember(previous: number, sample: number, dt: number, tau = 6): number {
  if (!(dt > 0)) return previous;
  const a = 1 - Math.exp(-dt / tau);
  return previous + (sample - previous) * a;
}

/** Starvation memory makes the next pulse slightly easier to catch. Expression, not a mutation. */
export function preparedUptake(memoryNutrient: number, nutrientNow: number): number {
  if (memoryNutrient < 0.18 && nutrientNow > 0.45) return 1.06;
  return 1;
}

export type BudgetSplit = { growth: number; reproduction: number; dormancy: number };

/** Maintenance is already paid by assimilation. What remains is split, in this order. */
export function splitBudget(energy: number, damage: number, persister: boolean): BudgetSplit {
  if (persister) return { growth: 0.05, reproduction: 0, dormancy: 0.2 };
  if (damage > 1 || energy < 8) return { growth: 0, reproduction: 0, dormancy: energy < 8 ? 0.55 : 0.15 };
  if (energy < 20) return { growth: 0.25, reproduction: 0, dormancy: 0.1 };
  return { growth: 1, reproduction: energy >= 24 ? 1 : 0, dormancy: 0 };
}

export function motilityDraw(speed: number, velocity: number): number {
  return Math.max(0, speed) * Math.min(1.2, Math.max(0, velocity) / 50) * 0.18;
}

export function sensingDraw(sense: number, seeking: boolean): number {
  if (!seeking) return 0;
  return Math.max(0, sense) * 0.04;
}

export function resistanceDraw(resistant: boolean): number {
  return resistant ? 0.08 : 0;
}

export function toxinUpkeep(venom: number, producing: boolean): number {
  if (!producing) return 0;
  return Math.max(0, venom) * 0.12;
}

/** Same shed the film already used. Named so the carbon price is not a hidden bonus. */
export function epsShedMass(school: number, armor: number, latch: number, quorum: boolean, reduced: number, dt: number): number {
  if (school < 0.4 && armor < 0.5 && latch < 0.4) return 0;
  const rate = dt * 1.2e-6 * (school * 0.6 + armor * 0.3 + latch * 0.4) * (quorum ? 2.6 : 1);
  return Math.min(Math.max(0, reduced) * 0.04, Math.max(0, rate));
}

export type MaterialRepair = {
  damage: number;
  energyCost: number;
  carbon: number;
  nitrogen: number;
  phosphorus: number;
};

/**
 * Repairs damaged cellular machinery with an explicit C/N/P bill.
 * Energy pays for the work; reserve pays for the material. No C/N/P is created.
 */
export function materialRepairStep(
  damage: number,
  antioxidant: number,
  energy: number,
  carbonReserve: number,
  nitrogenReserve: number,
  phosphorusReserve: number,
  structuralCarbon: number,
  dt: number,
): MaterialRepair {
  const base = { damage: Math.max(0, damage), energyCost: 0, carbon: 0, nitrogen: 0, phosphorus: 0 };
  if (damage <= 0 || energy < 8 || !(dt > 0)) return base;

  const material = reserveReadiness(carbonReserve, nitrogenReserve, phosphorusReserve, structuralCarbon);
  if (material <= 0) return base;

  const repaired = Math.min(damage, dt * (0.04 + antioxidant * 0.08) * material);
  const body = Math.max(structuralCarbon, 1e-12);
  const carbonNeed = repaired * body * 0.018;
  const nitrogenNeed = carbonNeed * RESERVE_N_PER_C;
  const phosphorusNeed = carbonNeed * RESERVE_P_PER_C;
  const stoich = Math.min(
    carbonNeed > 0 ? Math.max(0, carbonReserve) / carbonNeed : 1,
    nitrogenNeed > 0 ? Math.max(0, nitrogenReserve) / nitrogenNeed : 1,
    phosphorusNeed > 0 ? Math.max(0, phosphorusReserve) / phosphorusNeed : 1,
    1,
  );
  const finalRepaired = repaired * Math.max(0, stoich);
  return {
    damage: Math.max(0, damage - finalRepaired),
    energyCost: finalRepaired * 6,
    carbon: carbonNeed * Math.max(0, stoich),
    nitrogen: nitrogenNeed * Math.max(0, stoich),
    phosphorus: phosphorusNeed * Math.max(0, stoich),
  };
}

export function repairStep(damage: number, antioxidant: number, energy: number, dt: number): { damage: number; energyCost: number } {
  if (damage <= 0 || energy < 8 || !(dt > 0)) return { damage: Math.max(0, damage), energyCost: 0 };
  const repaired = Math.min(damage, dt * (0.04 + antioxidant * 0.08));
  return { damage: damage - repaired, energyCost: repaired * 6 };
}

export function oxidativeStep(activity: number, oxygen: number, antioxidant: number, ros: number, dt: number, copper = 0, peroxide = 0): { ros: number; damageAdd: number } {
  let pressure = Math.max(0, activity) * Math.max(0, oxygen) * (1 - clamp01(antioxidant));
  // Phase 11: free copper adds Fenton-like pressure through the same ROS -> damage -> repair machinery (A013)
  if (copper > 0) pressure += copperPressure(copper, oxygen) * (1 - clamp01(antioxidant));
  // Phase 17: H2O2 is reactive oxygen itself (A024)
  if (peroxide > 0) pressure += peroxidePressure(peroxide) * (1 - clamp01(antioxidant));
  const next = Math.min(1.5, Math.max(0, ros + dt * (pressure * 0.08 - antioxidant * 0.05)));
  const damageAdd = dt * Math.max(0, next - 0.55) * 0.08;
  return { ros: next, damageAdd };
}

export type SwitchMove = { pathway: PathwayId; switchLeft: number; cost: number; ferment: number };

/** Switching takes time and energy. A strict aerobe cannot invent an anaerobic path. */
export function advanceSwitch(mode: StrategyId, pathway: PathwayId, switchLeft: number, oxygen: number, dt: number): SwitchMove {
  if (mode === "anaerobic") return { pathway: "alternative", switchLeft: 0, cost: 0, ferment: 0.75 };
  if (mode === "aerobic") return { pathway: "aerobic", switchLeft: 0, cost: 0, ferment: 0 };
  const wantAlt = oxygen < 0.22;
  const wantAir = oxygen > 0.5;
  if (wantAlt && pathway === "aerobic") {
    const left = switchLeft > 0 ? switchLeft - dt : SWITCH_SECONDS;
    if (left <= 0) return { pathway: "alternative", switchLeft: 0, cost: 0.12 * dt, ferment: 0.7 };
    return { pathway: "aerobic", switchLeft: left, cost: 0.12 * dt, ferment: 0 };
  }
  if (wantAir && pathway === "alternative") {
    const left = switchLeft > 0 ? switchLeft - dt : SWITCH_SECONDS;
    if (left <= 0) return { pathway: "aerobic", switchLeft: 0, cost: 0.12 * dt, ferment: 0 };
    return { pathway: "alternative", switchLeft: left, cost: 0.12 * dt, ferment: 0.7 };
  }
  return { pathway, switchLeft: 0, cost: 0, ferment: pathway === "alternative" ? 0.7 : 0 };
}

export type PhysioInput = TraitSketch & {
  persister: boolean;
  energy: number;
  carbonReserve: number;
  nitrogenReserve: number;
  phosphorusReserve: number;
  structuralCarbon: number;
  local: LocalMedium;
  velocity: number;
  seeking: boolean;
  producingToxin: boolean;
  quorum: boolean;
  photoRate: number;
  heteroRate: number;
  phys: CellPhys;
  dt: number;
};

export type PhysioPlan = {
  phys: CellPhys;
  photoScale: number;
  heteroScale: number;
  maintenanceAdd: number;
  ferment: number;
  energyDelta: number;
  repair: MaterialRepair;
  /** Gross oxidative damage added this step, before material repair. */
  damageAdded: number;
};

export function planPhysiology(input: PhysioInput): PhysioPlan {
  const mode = strategyMode(input);
  const limit = limitationsOf(input.local, mode, input.photo);
  const lie = liebig(limit);
  const anti = antioxidantCapacity(input.oxygenAllele, input.armor, input.heatAllele);
  const switched = advanceSwitch(mode, input.phys.pathway, input.phys.switchLeft, input.local.oxygen, input.dt);
  const activity = Math.max(0, input.photoRate + input.heteroRate) / 8;
  const oxidized = input.local.copper || input.local.peroxide ? oxidativeStep(activity, input.local.oxygen, anti, input.phys.ros, input.dt, input.local.copper ?? 0, input.local.peroxide ?? 0) : oxidativeStep(activity, input.local.oxygen, anti, input.phys.ros, input.dt);
  let damage = input.phys.damage + oxidized.damageAdd;
  const repair = materialRepairStep(
    damage,
    anti,
    input.energy,
    input.carbonReserve,
    input.nitrogenReserve,
    input.phosphorusReserve,
    input.structuralCarbon,
    input.dt,
  );
  damage = repair.damage;
  const budget = splitBudget(input.energy, damage, input.persister);
  const memoryO2 = remember(input.phys.memoryO2, input.local.oxygen, input.dt);
  const nutrientNow = Math.min(input.local.nitrogen, input.local.phosphorus, input.local.doc + 0.15);
  const memoryNutrient = remember(input.phys.memoryNutrient, nutrientNow, input.dt);
  const stress = Math.max(0, 1 - lie);
  const memoryStress = remember(input.phys.memoryStress, stress, input.dt, 8);
  const poor = lie < 0.12 && input.carbonReserve > input.structuralCarbon * 1.15;
  const maintenanceAdd = poor ? 0.22 : 0;
  let energyDelta = -switched.cost - repair.energyCost;
  energyDelta -= motilityDraw(input.speed, input.velocity) * input.dt;
  energyDelta -= sensingDraw(input.sense, input.seeking) * input.dt;
  energyDelta -= resistanceDraw(input.resistant) * input.dt;
  energyDelta -= toxinUpkeep(input.venom, input.producingToxin) * input.dt;
  if (poor) energyDelta += 0.16 * input.dt;
  let heteroScale = preparedUptake(input.phys.memoryNutrient, nutrientNow);
  if (input.resistant) heteroScale *= 0.96;
  let photoScale = 1;
  if (input.persister) {
    photoScale *= 0.12;
    heteroScale *= 0.12;
  }
  return {
    phys: {
      pathway: switched.pathway,
      switchLeft: switched.switchLeft,
      ros: oxidized.ros,
      damage,
      memoryO2,
      memoryNutrient,
      memoryStress,
      limitC: limit.carbon,
      limitN: limit.nitrogen,
      limitP: limit.phosphorus,
      limitO2: limit.oxygen,
      limitLight: limit.light,
      growth: budget.growth,
      mode,
    },
    photoScale,
    heteroScale,
    maintenanceAdd: input.persister ? maintenanceAdd * 0.12 : maintenanceAdd,
    ferment: input.persister ? 0 : switched.ferment,
    energyDelta,
    repair,
    damageAdded: Math.max(0, oxidized.damageAdd),
  };
}

export function nicheScore(strategy: MetabolicStrategy, local: LocalMedium): number {
  const light = clamp01(local.light);
  const air = clamp01(local.oxygen);
  const food = clamp01(local.doc);
  let score = 0.15;
  if (strategy.energy.includes("light")) score += light * (0.45 + 0.35 * air);
  if (strategy.mode === "aerobic") score += air * (0.25 + food * 0.3);
  if (strategy.mode === "facultative") score += food * 0.35 + (1 - Math.abs(air - 0.4)) * 0.2;
  if (strategy.mode === "anaerobic") score += (1 - air) * 0.45 + food * 0.2;
  if (strategy.carbon.includes("detritus")) score += Math.max(0, 0.3 - light) * 0.25;
  return score;
}

export type Spread = { mean: number; median: number; variance: number; n: number };

export function distribution(values: number[]): Spread {
  const xs = values.filter((v) => Number.isFinite(v));
  const n = xs.length;
  if (n === 0) return { mean: 0, median: 0, variance: 0, n: 0 };
  let sum = 0;
  for (const v of xs) sum += v;
  const mean = sum / n;
  const sorted = xs.slice().sort((a, b) => a - b);
  const mid = Math.floor(n / 2);
  const median = n % 2 === 0 ? ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2 : (sorted[mid] ?? 0);
  let acc = 0;
  for (const v of xs) {
    const d = v - mean;
    acc += d * d;
  }
  return { mean, median, variance: acc / n, n };
}

const MODE_LABEL: Record<StrategyId, string> = {
  aerobic: "строгий кислород",
  facultative: "и кислород, и запасной путь",
  anaerobic: "без кислорода",
};

export type PhysiologyCard = {
  strategy: string;
  pathway: string;
  limits: string;
  reserves: string;
  damage: string;
  memory: string;
  spread: string;
};

export function describePhysiology(
  phys: CellPhys,
  reserves: { carbon: number; nitrogen: number; phosphorus: number; energy: number },
  spread: { energy: Spread; stress: Spread; growth: Spread } | null,
): PhysiologyCard {
  const worst = Math.min(phys.limitC, phys.limitN, phys.limitP, phys.limitO2, phys.limitLight);
  const names: [string, number][] = [
    ["углерод", phys.limitC],
    ["азот", phys.limitN],
    ["фосфор", phys.limitP],
    ["кислород", phys.limitO2],
    ["свет", phys.limitLight],
  ];
  let tight = names[0] ?? ["углерод", 1];
  for (const row of names) if (row[1] < tight[1]) tight = row;
  const switching = phys.switchLeft > 0.05;
  const pathway =
    phys.pathway === "alternative"
      ? "запасной путь уже включён"
      : switching
        ? "переключается, это не мгновенно"
        : "дышит кислородом";
  const damage =
    phys.damage > 0.15 || phys.ros > 0.2
      ? `повреждение ${phys.damage.toFixed(2)}, окислительное давление ${phys.ros.toFixed(2)}. Это не то же самое, что нехватка ${tight[0]}.`
      : `целостность в порядке. Нехватка ${tight[0]} ограничивает рост и сама по себе клетку не ломает.`;
  const mates = spread && spread.energy.n > 1
    ? `У ${spread.energy.n} клеток рода энергия ${spread.energy.mean.toFixed(0)} (медиана ${spread.energy.median.toFixed(0)}, разброс ${spread.energy.variance.toFixed(1)}), рост ${spread.growth.mean.toFixed(2)}.`
    : "Рядом нет второй клетки того же рода, сравнивать не с чем.";
  return {
    strategy: MODE_LABEL[phys.mode],
    pathway,
    limits: `узкое место — ${tight[0]} (${worst.toFixed(2)}). Подстройка выражения, не мутация.`,
    reserves: `запасы C ${reserves.carbon.toExponential(1)} · N ${reserves.nitrogen.toExponential(1)} · P ${reserves.phosphorus.toExponential(1)} · энергия ${reserves.energy.toFixed(0)}`,
    damage,
    memory: `помнит кислород ${phys.memoryO2.toFixed(2)}, корм ${phys.memoryNutrient.toFixed(2)}, голод ${phys.memoryStress.toFixed(2)}`,
    spread: mates,
  };
}

/** A pulse then a famine. Storage rises, then spending it keeps energy above an empty cell. */
export function pulseLedger(steps: { nutrient: number; dt: number }[]): { stored: number; energy: number; emptyEnergy: number } {
  let stored = 0.2;
  let energy = 20;
  let empty = 20;
  for (const step of steps) {
    const rich = step.nutrient > 0.55;
    if (rich) {
      const gain = step.nutrient * 1.4 * step.dt;
      stored += gain * 0.45;
      energy += gain * 0.55;
      empty += gain * 0.55;
    } else {
      const need = 0.35 * step.dt;
      const draw = Math.min(stored, need);
      stored -= draw;
      energy += draw * 0.8 - need;
      empty -= need;
    }
  }
  return { stored, energy, emptyEnergy: empty };
}
