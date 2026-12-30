/**
 * Honest food chain (A082-A084): a bite takes the body of the prey after its reserve and the eater keeps 60 %, scarce algae are
 * harder to find, the first algae are of mixed ages, hungry grazers sleep as cysts, stinging clouds are ten times weaker.
 * The laboratory drop starts with the same cells, so its first steps differ. Before: "197a2ed2" (Phase 25).
 * Phase 25 (A063): no force of a cell's own points down or up the screen (algae no longer swim up it), and spores sink along z.
 * Before: "9766cee7" (Phase 23).
 * Phase 23 (A056): touching cells part softly instead of a throw over 9 overlaps in one step. Before: "4aad15a1" (Phase 21A).
 * Phase 21A (A032): a bacteriophage and the host genes it carries are limited to bacteria. Before: "35b4b337" (Phase 16, A021).
 * Scientific fingerprint of the Phase 15 Track B model (A020 parasite/sip C/N/P transfer,
 * isolate-after-replacePopulations, World.sow bindSimRng, DROP_RADIUS_MAX = sqrt(20), GRID_NZ = 4).
 * Previous Phase 13 fingerprint: "7dd09c49"; Phase 12: "b24060e2"; Phase 10/11: "d82280fe".
 * Seed 7, laboratory, protocol lock, 8 steps of 0.15 s.
 * Performance-only changes must not drift this hash.
 */
export const SCIENCE_FINGERPRINT = "df69395d";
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
