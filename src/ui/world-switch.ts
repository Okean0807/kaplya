import type { SimSpeed, World } from "../sim/world.ts";
import type { WorldKind } from "./easy.ts";
import { environmentProfileOf, type EnvironmentProfileId } from "./environment-profiles.ts";

/** Which of the three drops this is: the save itself says it, so nothing else has to be remembered. */
export const kindOf = (w: Pick<World, "blood" | "brine">): WorldKind => (w.blood ? "blood" : w.brine !== null ? "lake" : "water");

/** The drop that a profile makes, and the profile that a new drop of each kind starts with. */
export const kindOfProfile = (id: EnvironmentProfileId): WorldKind => {
  const p = environmentProfileOf(id);
  return p.blood ? "blood" : p.lake ? "lake" : "water";
};
export const HOME_PROFILE: Record<WorldKind, EnvironmentProfileId> = { water: "glass-slide", blood: "plasma", lake: "salt-lake" };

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
