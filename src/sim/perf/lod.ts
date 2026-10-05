import type { PerformanceMode } from "./modes.ts";

export type VisualLod = "individual" | "simple" | "density";

/**
 * How to draw the pond. This never writes simulation state.
 * Full mode always draws every organism, whatever the count.
 */
export function visualLod(count: number, mode: PerformanceMode): VisualLod {
  if (mode === "full") return "individual";
  if (count > 2500) return "density";
  if (mode === "fast" || count > 400) return "simple";
  return "individual";
}

export function paintThisFrame(mode: PerformanceMode, frame: number): boolean {
  if (mode === "full" || mode === "balanced") return true;
  return frame % 2 === 0;
}
