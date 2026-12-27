import { type World } from "../sim/world.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { MODEL_GAP, pressIn } from "../ui/drop-edge.ts";
import type { OrgFrame } from "./data.ts";
import { capOf, SCENE_PER_UM, type Cap } from "./units.ts";

/** Farthest middle of a ball of radius `r` that lies on the glass and stays under the surface, µm. */
export function roomInCap(cap: Cap, r: number): number {
  const reach = cap.R - r;
  const low = r - cap.c;
  // a high drop is widest above the glass, but there its foot is the narrow place
  return reach <= 0 ? 0 : Math.sqrt(Math.max(0, reach * reach - low * low));
}

/** Keeps every drawn cell inside the cap: `frame` holds the places that are shown, after all softening. */
export function keepInCap(world: World, frame: OrgFrame, cellScale: number): void {
  const cap = capOf(world.droplet);
  for (let i = 0; i < frame.count; i++) {
    const x = frame.x[i]! / SCENE_PER_UM;
    const z = frame.z[i]! / SCENE_PER_UM;
    const r = frame.radius[i]! / SCENE_PER_UM;
    const d = Math.hypot(x, z);
    const rim = world.membraneRadius(Math.atan2(z, x)) - MODEL_GAP;
    const to = pressIn(d, rim * UM_PER_WORLD - r / cellScale, roomInCap(cap, r * 1.15));
    if (to !== d) {
      const k = to / d;
      frame.x[i] = frame.x[i]! * k;
      frame.z[i] = frame.z[i]! * k;
    }
    const top = cap.c + Math.sqrt(Math.max(0, (cap.R - r) ** 2 - to * to));
    frame.y[i] = Math.max(r, Math.min(frame.y[i]! / SCENE_PER_UM, top)) * SCENE_PER_UM;
  }
}
