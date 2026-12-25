/**
 * Phase 22A: fingerprint of the plasma world, apart from the water one.
 * Seed 7, plasma profile, 10 erythrocytes + 2 macrophages + 2 neutrophils + 4 bacteria, 120 steps of 0.1 s.
 * Before the 22A corrections that came with 22B (plasma buffer pH 7.4, clean plasma, lactate proton, hypotonic lysis,
 * cytokine back to DOC and ammonium): "7aead374".
 * A change of the blood model moves THIS hash and nothing else: SCIENCE_FINGERPRINT and VERDICT_BASELINE stay.
 */
export const BLOOD_FINGERPRINT = "d85488f2";
export const BLOOD_FINGERPRINT_SEED = 7;
export const BLOOD_FINGERPRINT_STEPS = 120;
export const BLOOD_FINGERPRINT_DT = 0.1;

/**
 * Phase 22B: fingerprint of the sepsis + malaria scenario (`diseaseScenario`), 1200 steps of 0.1 s.
 */
export const BLOOD_DISEASE_FINGERPRINT = "e3513cf2";
export const BLOOD_DISEASE_STEPS = 1200;

/**
 * Phase 22C: fingerprint of the adaptive scenario (`adaptiveScenario`): lymphocytes, 120 bacteria, helperVirus and macrophageVirus, 600 steps.
 * The two hashes above did not move in 22C: the phagocytes are primed by helpers, and those scenarios have none.
 */
export const BLOOD_ADAPTIVE_FINGERPRINT = "4548a139";
export const BLOOD_ADAPTIVE_STEPS = 600;
