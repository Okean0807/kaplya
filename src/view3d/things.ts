import type { World } from "../sim/world.ts";
import { listThings, THING_GROUPS, type Thing } from "../ui/xray-target.ts";
import { placeParticle } from "./data.ts";
import { capOf, type Vec3 } from "./units.ts";

/** Size of the drawing in the drop: a virus is far smaller than a cell, so the drawing has no common scale with it. */
export const THING_RADIUS = 0.12;

/** Scene position of a thing, the same as that of its dot among the particles. */
export function placeThing(world: World, t: Thing, out: Vec3): Vec3 {
  return placeParticle(capOf(world.droplet), t.kind === "carrier" ? "phage" : t.kind, t.item.x, t.item.y, out);
}

/** Thing closest to a ray, with its distance in pixels; `px` is the size of a pixel at distance 1. */
export function pickThing(world: World, o: Vec3, d: Vec3, px: number, reachPx: number): { thing: Thing; off: number } | null {
  let best: { thing: Thing; off: number } | null = null;
  const p: Vec3 = { x: 0, y: 0, z: 0 };
  for (const g of THING_GROUPS) {
    for (const thing of listThings(world, g)) {
      placeThing(world, thing, p);
      const x = p.x - o.x;
      const y = p.y - o.y;
      const z = p.z - o.z;
      const t = x * d.x + y * d.y + z * d.z;
      if (t <= 0) continue;
      const off = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)) / (t * px);
      if (off <= reachPx && (!best || off < best.off)) best = { thing, off };
    }
  }
  return best;
}
