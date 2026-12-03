/**
 * Frozen after the first green audit.
 * A verdict change has to edit this file on purpose. Do not refresh it just to stay green.
 */
export const VERDICT_BASELINE: string = "0694e5b4";

/** Laboratory step was ~14 ms. Warn past 1.5× a padded 24 ms. Fail only on a collapse. */
export const STEP_MS_WARN = 36;
export const STEP_MS_FAIL = 250;
