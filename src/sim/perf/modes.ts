export type PerformanceMode = "full" | "balanced" | "fast";

export const PERFORMANCE_MODES: PerformanceMode[] = ["full", "balanced", "fast"];

/** Laboratory never leaves the reproducible schedule. */
export function lockedMode(simMode: "sandbox" | "laboratory", requested: PerformanceMode): PerformanceMode {
  if (simMode === "laboratory") return "full";
  return requested;
}

/**
 * Subsystem rates as fractions of a simulation step, not of the frame rate.
 * 1 means "every step", which is what the pond actually runs.
 * A value other than 1 would skip work and is a different model.
 */
export const FULL_SCHEDULE = {
  movement: 1,
  chemistry: 1,
  metabolism: 1,
  population: 1,
  evolution: 1,
} as const;

export function scheduleChangesResults(schedule: { chemistry: number; metabolism: number }): boolean {
  return schedule.chemistry !== 1 || schedule.metabolism !== 1;
}
