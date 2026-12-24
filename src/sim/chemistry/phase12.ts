/**
 * Phase 12: calibration of the life cycle. Pure constants, no World, no random numbers.
 * Every change here has an entry A015+ in validate/registry.ts (was -> now, why).
 */

/**
 * Mass moved per unit of energy-rate and second (photosynthesis, DOC, fermentation, glucose): the clock of growth.
 * Phase 11 and earlier: 3.2e-6 (photo) and 4e-6 (hetero). A body needs a reserve of 0.34 of its own carbon before it
 * may divide, and a cell lives 20 + 64*life s (about one model day of 48 s). At the old rate that reserve took
 * 90-120 s to build, longer than a life, so nothing divided (SCI-1, SCI-2, SCI-3).
 * x8 gives a first division after 10-20 s and about three generations per life (A015).
 */
export const GROWTH_CLOCK = 8;
export const MASS_PER_ENERGY_PHOTO = 3.2e-6 * GROWTH_CLOCK;
export const MASS_PER_ENERGY_HETERO = 4e-6 * GROWTH_CLOCK;

/**
 * Persisters (A016). Before: intake x0.12 (model.ts) but the baseline upkeep of `assimilate` was paid in full, so a
 * persister starved as fast as an active cell (9/16 against 10/16 survivors under a long dose). Now the upkeep is
 * scaled by metabolismScale("persister") = 0.12 as well, and the cell ages like a dormant one.
 */
export const PERSISTER_AGE_RATE = 0.32;

/**
 * A017 (domain of life). Antibiotics of the modelled kind (bacteriostatic ribosome inhibitors, A012) act on
 * prokaryotes. A cell carries an explicit `domain`, set by its founding preset and inherited only vertically
 * (division, spores). It is not a genome locus, does not mutate and is not moved by horizontal transfer, and it is
 * independent of photosynthesis (cyanobacteria are phototrophic prokaryotes).
 * Eukaryotic cells keep a small residual sensitivity: their cytosolic 80S ribosomes are insensitive, but organelle
 * (70S-like) ribosomes and non-specific toxicity still cost something, ~10% of the prokaryote effect.
 */
/** Phase 21B (A034): archaea share the ribosome type of the eukaryotes in this respect, so the same constant is used. */
export type Domain = "prokaryote" | "eukaryote" | "archaea";
export const ABX_SENS_EUKARYOTE = 0.1;
export function domainSensitivity(domain: Domain): number {
  return domain === "prokaryote" ? 1 : ABX_SENS_EUKARYOTE;
}
