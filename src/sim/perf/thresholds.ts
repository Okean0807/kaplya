/** Slowdown against a recorded baseline. Not a hidden constant inside a check. */
export const PERF_LIMITS = {
  passPercent: 10,
  warnPercent: 25,
} as const;

export type PerfGrade = "PASS" | "WARNING" | "FAIL";

/** Percent slower than the baseline. Negative means faster. */
export function slowdownPercent(currentMs: number, baselineMs: number): number {
  if (!(baselineMs > 0)) return 0;
  return ((currentMs - baselineMs) / baselineMs) * 100;
}

export function gradeSlowdown(currentMs: number, baselineMs: number, limits = PERF_LIMITS): PerfGrade {
  const pct = slowdownPercent(currentMs, baselineMs);
  if (pct < limits.passPercent) return "PASS";
  if (pct <= limits.warnPercent) return "WARNING";
  return "FAIL";
}
