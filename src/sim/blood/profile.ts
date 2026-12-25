/**
 * Plasma profile (A038). Constants only. The environment list of the UI (ENVIRONMENT_PROFILES) gets its blood card in Phase 22E.
 * phFromCo2(0.3, 0.4) = 7.6 + log10(sqrt(0.4)) = 7.40: the buffer of the plasma is this alkalinity.
 */
export const PLASMA = {
  label: "Плазма крови",
  temperatureC: 37,
  alkalinity: 0.4,
  carbonDioxide: 0.3,
  /** Isotonic level on the model's relative scale of dissolved solids. Below `hypotonic` an erythrocyte swells and bursts. */
  salt: 0.3,
  hypotonic: 0.15,
  glucose: 0.35,
  light: 0,
} as const;

/** Cytokine total above which the storm starts (L009): pool units of carbon. Lives here so every module can read it without a cycle. */
export const STORM_THRESHOLD = 1.2e-4;
