/**
 * Phase 24: a drop that heals itself. Pure kinetics, no World and no random numbers. Every number is assigned, not measured (A059-A062).
 */

/** Below this oxygen (units of the field) phototrophs start to work harder in the light (A060). */
export const LOW_OXYGEN = 0.5;
/** Extra carbon and oxygen turnover of photosynthesis at zero oxygen: 1 + 1.5 = 2.5 times the usual one. */
export const LOW_OXYGEN_GAIN = 1.5;

/**
 * Less oxygen leaves the CO2-fixing enzyme fewer wrong turns (the Warburg effect). The multiplier is calibrated for the game and
 * stronger than the usual effect in nature. Exactly 1 at normal oxygen, so a healthy drop is computed as before.
 */
export function lowOxygenBoost(oxygen: number): number {
  return oxygen >= LOW_OXYGEN ? 1 : 1 + LOW_OXYGEN_GAIN * (1 - Math.max(0, oxygen) / LOW_OXYGEN);
}

/** Share of the drug that the enzyme of one working cleaner destroys per second in its own grid cell (A061). */
export const DEGRADE_RATE = 0.8;
/** The enzyme leaves the cell and works around it: this many grid cells to every side, weaker with the distance. */
export const ENZYME_REACH = 2;
/** A cleaner feels only this share of the drug around it: its own enzyme shields it. */
export const CLEANER_SENSITIVITY = 0.1;
/** Share of the usual income of a cleaner: the enzyme is always made, also in clean water. */
export const CLEANER_INCOME = 0.9;

/** `d2`: squared distance from the cell in grid cells. */
export function degradeShare(dt: number, d2 = 0): number {
  return d2 > ENZYME_REACH ** 2 ? 0 : 1 - Math.exp(-DEGRADE_RATE * Math.exp(-d2 / 2) * Math.max(0, dt));
}

/** Half-life of 90 s (A012) already holds for ordinary daylight; only brighter light adds to it (A062). */
export const DAYLIGHT = 1;
/** Extra decay per second, per unit of light above daylight, at the surface. */
export const PHOTOLYSIS_RATE = 0.04;
/** The light of the layers fades by this exponent from the surface to the bottom. */
export const PHOTOLYSIS_DEPTH = 1;
/** Share of the drug at the surface that a UV pulse destroys, per unit of dose: 1 - exp(-rate * dose). */
export const UV_PHOTOLYSIS = 0.35;

/** Light that is left in layer `k` of `nz` (0 is the bottom). */
export const layerLight = (k: number, nz: number): number => Math.exp((-PHOTOLYSIS_DEPTH * (nz - 1 - k)) / Math.max(1, nz - 1));
