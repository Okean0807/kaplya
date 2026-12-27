/**
 * A057: a bacterium of the plasma swims by itself instead of being carried by the flow only. The two scenarios that live
 * long with bacteria moved: disease "aee9885b" -> "4b40c5f9", adaptive "96983e4d" -> "6089cc5b". The plasma fingerprint,
 * the leukaemia one (no bacteria), the pond and the verdict did not move. The sandbox (A058) moves none of them.
 */

/**
 * Phase 23 (A056): the soft contact of cells is one rule for the pond and the plasma, so all four hashes below moved.
 * Before: "1995203d", "815f8281", "bfc68045", "aa8c23ab". The verdict did not move.
 */

/**
 * Phase 22A: fingerprint of the plasma world, apart from the water one.
 * Seed 7, plasma profile, 10 erythrocytes + 2 macrophages + 2 neutrophils + 4 bacteria, 120 steps of 0.1 s.
 * Before the 22A corrections that came with 22B (plasma buffer pH 7.4, clean plasma, lactate proton, hypotonic lysis,
 * cytokine back to DOC and ammonium): "7aead374".
 * A change of the blood model moves THIS hash and nothing else: SCIENCE_FINGERPRINT and VERDICT_BASELINE stay.
 */
export const BLOOD_FINGERPRINT = "d6520443";
export const BLOOD_FINGERPRINT_SEED = 7;
export const BLOOD_FINGERPRINT_STEPS = 120;
export const BLOOD_FINGERPRINT_DT = 0.1;

/**
 * Phase 22B: fingerprint of the sepsis + malaria scenario (`diseaseScenario`), 1200 steps of 0.1 s.
 */
export const BLOOD_DISEASE_FINGERPRINT = "4b40c5f9";
export const BLOOD_DISEASE_STEPS = 1200;

/**
 * Phase 22C: fingerprint of the adaptive scenario (`adaptiveScenario`): lymphocytes, 120 bacteria, helperVirus and macrophageVirus, 600 steps.
 * In 22C the two hashes above did not move: the phagocytes are primed by helpers, and those scenarios have none.
 * In 22D all three moved: a blood cell no longer goes through the pond's dormancy step (its random draws are gone),
 * plasma no longer nitrifies, and the two virus kinds were renamed. Before 22D: "d85488f2", "e3513cf2", "4548a139".
 */
export const BLOOD_ADAPTIVE_FINGERPRINT = "6089cc5b";
export const BLOOD_ADAPTIVE_STEPS = 600;

/**
 * Phase 22D: fingerprint of the leukaemia scenario (`leukemiaScenario`): blasts with stem blasts, a weak dose and CAR-T.
 */
export const BLOOD_LEUKEMIA_FINGERPRINT = "8377c9b6";
export const BLOOD_LEUKEMIA_STEPS = 900;
