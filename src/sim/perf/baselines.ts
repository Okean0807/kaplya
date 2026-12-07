/**
 * Scientific fingerprint of the Phase 13 life-cycle & kinetics model (A018 structural maturation, A019 single-Monod DOC + 1.8x/2.5x calibration).
 * Previous Phase 12 fingerprint: "b24060e2"; Phase 10/11 fingerprint: "d82280fe".
 * Seed 7, laboratory, protocol lock, 8 steps of 0.15 s.
 * Performance-only changes must not drift this hash.
 */
export const SCIENCE_FINGERPRINT = "7dd09c49";
export const FINGERPRINT_SEED = 7;
export const FINGERPRINT_STEPS = 8;
export const FINGERPRINT_DT = 0.15;

/**
 * Step cost of a fresh pond on the machine that recorded Phase 9.
 * Live checks use the grader plus slack, so a busy clock is a warning path,
 * not a silent rewrite of this number.
 */
export const STEP_BASELINE_MS = 8;

export function benchEnvironment() {
  const platform = typeof process !== "undefined" ? process.platform : "browser";
  const runtime = typeof process !== "undefined" ? process.version : "browser";
  return { platform, runtime, fingerprint: SCIENCE_FINGERPRINT };
}
