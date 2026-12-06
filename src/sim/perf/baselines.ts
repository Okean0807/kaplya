/**
 * Scientific fingerprint of the Phase 12 life-cycle model (A015 GROWTH_CLOCK = 8, A016 persisters, A017 domain).
 * Previous Phase 10/11 fingerprint: "d82280fe".
 * Seed 7, laboratory, protocol lock, 8 steps of 0.15 s.
 * Performance-only changes must not drift this hash.
 */
export const SCIENCE_FINGERPRINT = "b24060e2";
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
