import type { SummaryStats } from "./model.ts";

export function mean(xs: number[]): number {
  if (xs.length === 0) return 0;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

export function variance(xs: number[]): number {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  let s = 0;
  for (const x of xs) {
    const d = x - m;
    s += d * d;
  }
  return s / (xs.length - 1);
}

export function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const a = xs.slice().sort((p, q) => p - q);
  const mid = Math.floor(a.length / 2);
  if (a.length % 2 === 1) return a[mid] ?? 0;
  return ((a[mid - 1] ?? 0) + (a[mid] ?? 0)) / 2;
}

export function summarize(xs: number[]): SummaryStats {
  const v = variance(xs);
  let lo = xs[0] ?? 0;
  let hi = xs[0] ?? 0;
  for (const x of xs) {
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  return { mean: mean(xs), median: median(xs), variance: v, stdev: Math.sqrt(v), min: lo, max: hi, n: xs.length };
}

/** Normal interval around the mean. Small n is reported, not dressed up. */
export function confidenceInterval(xs: number[], z = 1.96): { low: number; high: number; mean: number } {
  const m = mean(xs);
  const se = xs.length > 1 ? Math.sqrt(variance(xs) / xs.length) : 0;
  return { low: m - z * se, high: m + z * se, mean: m };
}

/** Cohen's d. Zero when either group is empty or both are constant and equal. */
export function effectSize(control: number[], treatment: number[]): number {
  if (control.length === 0 || treatment.length === 0) return 0;
  const a = variance(control);
  const b = variance(treatment);
  const df = control.length + treatment.length - 2;
  const pooled = df > 0 ? Math.sqrt((a * (control.length - 1) + b * (treatment.length - 1)) / df) : 0;
  if (pooled < 1e-12) return mean(treatment) === mean(control) ? 0 : mean(treatment) > mean(control) ? Infinity : -Infinity;
  return (mean(treatment) - mean(control)) / pooled;
}

export function histogram(xs: number[], bins = 8): { edge: number; count: number }[] {
  if (xs.length === 0) return [];
  let lo = xs[0] ?? 0;
  let hi = xs[0] ?? 0;
  for (const x of xs) {
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  if (hi - lo < 1e-12) return [{ edge: lo, count: xs.length }];
  const width = (hi - lo) / bins;
  const counts = new Array<number>(bins).fill(0);
  for (const x of xs) {
    const i = Math.min(bins - 1, Math.floor((x - lo) / width));
    counts[i] = (counts[i] ?? 0) + 1;
  }
  return counts.map((count, i) => ({ edge: lo + i * width, count }));
}

/** Downsample by stride. The last point is kept. */
export function downsample<T>(points: T[], max: number): T[] {
  if (points.length <= max || max < 2) return points.slice();
  const stride = Math.ceil((points.length - 1) / (max - 1));
  const out: T[] = [];
  for (let i = 0; i < points.length; i += stride) out.push(points[i]!);
  const last = points[points.length - 1]!;
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}
