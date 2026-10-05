import { REAL_PACE } from "../world.ts";
import type { PerformanceMode } from "./modes.ts";

/** Fixed simulation quantum. It is not the display frame rate. */
export const SIM_QUANTUM = 1 / 30;

export type ClockWorld = {
  paused: boolean;
  experimentHold: boolean;
  speed: number;
  step: (dt: number) => void;
};

export type ClockTick = { acc: number; steps: number };

/**
 * Turn wall-clock time into simulation steps.
 * `full` keeps the historical remainder step, so an existing pond does not change.
 * `balanced` and `fast` keep leftover time and only step the fixed quantum.
 */
export function advancePond(world: ClockWorld, frameSeconds: number, acc: number, mode: PerformanceMode): ClockTick {
  if (world.paused || world.experimentHold) return { acc, steps: 0 };
  let steps = 0;
  acc += frameSeconds * world.speed * REAL_PACE;
  let guard = 0;
  const cap = mode === "fast" ? 8 : 12;
  while (acc >= SIM_QUANTUM && guard < cap) {
    world.step(SIM_QUANTUM);
    acc -= SIM_QUANTUM;
    steps++;
    guard++;
  }
  if (mode !== "full") return { acc, steps };
  if (acc > SIM_QUANTUM) {
    const h = Math.min(acc, 0.2);
    world.step(h);
    acc -= h;
    steps++;
  } else if (acc > 0.0008) {
    world.step(acc);
    acc = 0;
    steps++;
  }
  return { acc, steps };
}
