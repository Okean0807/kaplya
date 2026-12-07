/**
 * Phase 11: glucose, an antibiotic and copper. Pure kinetics, no World, no random numbers.
 *
 * "Lazy" substances: the fields do not exist until the first pipette dose (see lazy.ts). Every function the
 * step calls for them is behind a check that the field exists, so a world that never received one executes
 * exactly the same floating-point operations as before.
 *
 * All concentrations are the model's relative units (not molar); see the assumptions A011-A014.
 */

/** Glucose against the mixed DOC pool (A011). DOC: half-saturation 0.08 at reference 0.24 (K/ref = 0.33). */
export const GLUCOSE_REF = 0.24;
/** Half-saturation of glucose uptake, 4x lower than DOC (0.02 vs 0.08): a preferred, high-affinity substrate. */
export const GLUCOSE_HALF = 0.02;
/** Maximum specific uptake (x2.5: µmax on glucose vs a mixed natural DOC pool) relative to DOC at equal saturation. */
export const GLUCOSE_VMAX_RATIO = 2.5;

/** Bacteriostatic drug (A012). */
export const ABX_IC50 = 0.05;
export const ABX_HILL = 1.5;
/** Half-life of the drug in the drop, model seconds (A012). First-order decay. */
export const ABX_HALF_LIFE_S = 90;
/** Futile-cycle cost per second at full inhibition, in the same units as `maintenance`. */
export const ABX_COST = 1.1;
/** Relative sensitivity of cells that do not grow (A012): they hardly take up or feel the drug. */
export const ABX_SENS_PERSISTER = 0.03;
export const ABX_SENS_DORMANT = 0.02;
export const ABX_SENS_REVIVING = 0.5;
/** Drug-triggered persister switching (per second at concentration >= IC50). */
export const ABX_PERSIST_RATE = 0.02;
/** Share of the drug a cell takes up per second (binding; the mass moves to the "bound" book). */
export const ABX_BIND_RATE = 0.004;
/** Smallest growth multiplier: a bacteriostatic drug slows division, it does not make it impossible to model. */
export const ABX_MIN_GROWTH = 0.02;

/** Copper (A013, A014). */
/** Langmuir capacity of EPS for Cu, copper units per EPS unit. */
export const CU_EPS_CAPACITY = 4;
/** Half-saturation of sorption on EPS. */
export const CU_EPS_KD = 0.02;
/** Sorption rate toward equilibrium, 1/s. */
export const CU_EPS_RATE = 0.4;
/** Irreversible sorption on detritus: fraction of free Cu removed per second per unit of detritus carbon. */
export const CU_DETRITUS_RATE = 0.6;
/** Share of the local free Cu a cell takes up per second. */
export const CU_CELL_UPTAKE = 0.01;
/** Reactive-oxygen pressure per unit free Cu (Fenton-like), through the existing oxidative machinery. */
export const CU_ROS_GAIN = 14;

/** Diffusion, um^2/s. Glucose 6.7e-10 m^2/s, Cu2+ 7.1e-10 m^2/s (CRC Handbook, dilute aqueous, 25 C);
 * a 300-500 Da antibiotic ~5e-10 m^2/s (small-molecule range, Stokes-Einstein). */
export const D_GLUCOSE = 670;
export const D_ANTIBIOTIC = 500;
export const D_COPPER = 710;

/** Growth multiplier 1 / (1 + (A/IC50)^h), floored. */
export function antibioticGrowth(concentration: number, sensitivity = 1, ic50 = ABX_IC50, hill = ABX_HILL): number {
  const a = Math.max(0, concentration) * Math.max(0, sensitivity);
  const m = 1 / (1 + Math.pow(a / Math.max(1e-12, ic50), hill));
  return Math.max(ABX_MIN_GROWTH, m);
}

/** Share of the drug that decays in dt (first order). */
export function decayFraction(dt: number, halfLifeS = ABX_HALF_LIFE_S): number {
  return 1 - Math.exp((-Math.LN2 * Math.max(0, dt)) / Math.max(1e-6, halfLifeS));
}

export function drugSensitivity(physio: string, dormant: boolean): number {
  if (dormant) return ABX_SENS_DORMANT;
  if (physio === "persister") return ABX_SENS_PERSISTER;
  if (physio === "reviving") return ABX_SENS_REVIVING;
  return 1;
}

/** Equilibrium amount of Cu held by EPS in one cell of the grid. */
export function copperOnEps(eps: number, free: number): number {
  return (CU_EPS_CAPACITY * Math.max(0, eps) * Math.max(0, free)) / (Math.max(0, free) + CU_EPS_KD);
}

/** Extra reactive-oxygen pressure from free copper; O2 makes the Fenton-like cycle run. */
export function copperPressure(free: number, oxygen: number): number {
  return CU_ROS_GAIN * Math.max(0, free) * (0.35 + 0.65 * Math.min(1, Math.max(0, oxygen)));
}
