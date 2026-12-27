import type { SimSpeed, World } from "../sim/world.ts";

/**
 * Runs `change`, which puts another drop into `world`, and keeps the pace the person has chosen: speed, calm mode and
 * pause. A saved drop carries the pace of the day it was left, and setting the speed starts the time, so the pause is last.
 */
export function keepingPace(world: World, change: () => void): void {
  const speed: SimSpeed = world.speed;
  const { performanceMode, paused } = world;
  change();
  world.setPerformanceMode(performanceMode);
  world.setSpeed(speed);
  world.paused = paused;
}
