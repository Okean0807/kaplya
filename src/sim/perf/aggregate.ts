export type PopulationRepresentation = "individual" | "aggregate";

/**
 * Architectural switch only. The pond does not turn this on:
 * lumping cells into a pool would be a different model.
 */
export function representationFor(count: number, enabled: boolean): PopulationRepresentation {
  if (!enabled) return "individual";
  return count > 5000 ? "aggregate" : "individual";
}
