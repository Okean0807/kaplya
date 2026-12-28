import type { SimSpeed, World } from "../sim/world.ts";

/**
 * Runs `change`, which puts another drop into `world`, and keeps the pace the person has chosen: speed, calm mode and
 * pause. A saved drop carries the pace of the day it was left, and setting the speed starts the time, so the pause is last.
 */
export function keepingPace<T>(world: World, change: () => T): T {
  const speed: SimSpeed = world.speed;
  const { performanceMode, paused } = world;
  const answer = change();
  world.setPerformanceMode(performanceMode);
  world.setSpeed(speed);
  world.paused = paused;
  return answer;
}

/** The pause of a person. A step under way is brought to its end first, so that nothing moves after the drop has stopped. */
export function togglePauseWhole(world: World): void {
  world.finishStep();
  world.togglePause();
}
