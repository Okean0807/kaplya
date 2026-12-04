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
 * A017 (domain of life, assumption). The genome has no domain locus and Phase 12 adds none.
 * The model's only oxygenic phototrophs are the eukaryotic algae; every other preset is a heterotrophic
 * prokaryote-like cell. So the antibiotic (a 70S-ribosome inhibitor, A012) acts on a cell with
 * sensitivity falling smoothly with the `photo` trait: ~1 below 0.3, EUKARYOTE_SENS above 0.6.
 * Honest limit: a hypothetical phototrophic bacterium would be misclassified; Phase 13 may add an explicit trait.
 */
export const EUKARYOTE_SENS = 0.12;
export function domainSensitivity(photo: number): number {
  const t = Math.min(1, Math.max(0, (photo - 0.3) / 0.3));
  const s = t * t * (3 - 2 * t);
  return 1 - (1 - EUKARYOTE_SENS) * s;
}
