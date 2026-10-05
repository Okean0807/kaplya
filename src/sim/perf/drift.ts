export type DriftPoint = { hours: number; carbon: number; water: number; finite: boolean };

export type DriftVerdict = "PASS" | "WARNING" | "FAIL";

/** Narrative hours. One simulated day (48 s) is 24 h. */
export const DRIFT_HOURS = [1, 6, 24, 24 * 7, 24 * 30];

export function simSecondsForHours(hours: number): number {
  return (hours / 24) * 48;
}

/**
 * A growing book is a warning. A non-finite state is a failure.
 * The tolerance is the laboratory carbon gap, not a new law.
 */
export function classifyDrift(points: DriftPoint[], carbonTolerance = 5e-3): DriftVerdict {
  if (points.length === 0) return "WARNING";
  if (points.some((point) => !point.finite)) return "FAIL";
  const first = Math.abs(points[0]?.carbon ?? 0);
  const last = Math.abs(points[points.length - 1]?.carbon ?? 0);
  const water = Math.max(...points.map((point) => Math.abs(point.water)));
  if (last > carbonTolerance * 4 && last > first * 2) return "WARNING";
  if (water > 1e-2 && water > Math.abs(points[0]?.water ?? 0) * 4) return "WARNING";
  return "PASS";
}
