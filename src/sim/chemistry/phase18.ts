/**
 * Phase 18: heritable catalase (A027). Pure kinetics: no World, no random numbers, no grid.
 *
 * The allele is on the 0..1 scale of the antioxidant capacity (A007). A cell whose allele equals its own capacity
 * behaves exactly as in Phase 17 (A024): same shield, same catalase, no extra cost.
 */

/** Standing variation of the allele in a population that never met H₂O₂ (standard deviation). */
export const CATALASE_STANDING_SD = 0.12;
/** Internal H₂O₂ is the outer one / (1 + gain · allele): up to about ten times lower. */
export const CATALASE_SHIELD_GAIN = 9;
/** Upkeep of the enzyme per unit of allele above the ancestral level, energy/s; a part is paid without H₂O₂ too. */
export const CATALASE_COST = 0.5;
export const CATALASE_BASAL = 0.2;
/** H₂O₂ at which induction of the enzyme is half of its maximum, units (≈ 18 µM). */
export const CATALASE_INDUCTION_K = 0.05;

/** H₂O₂ inside the cell relative to a cell with the ancestral allele. */
export function catalaseShield(allele: number, ancestral: number): number {
  return (1 + CATALASE_SHIELD_GAIN * ancestral) / (1 + CATALASE_SHIELD_GAIN * allele);
}

export function catalaseUpkeep(allele: number, ancestral: number, peroxide: number): number {
  const p = Math.max(0, peroxide);
  const induced = p / (p + CATALASE_INDUCTION_K);
  return CATALASE_COST * (allele - ancestral) * (CATALASE_BASAL + (1 - CATALASE_BASAL) * induced);
}
