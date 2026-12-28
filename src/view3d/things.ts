import type { World } from "../sim/world.ts";
import { listSpecks, sortHits, type Hit, type Target } from "../ui/hit-list.ts";
import { listThings, THING_GROUPS, type Thing } from "../ui/xray-target.ts";
import { isDeadAt, placeParticle, type OrgFrame } from "./data.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { capOf, umToScene, type Vec3 } from "./units.ts";

/** Size of the drawing in the drop: a virus is far smaller than a cell, so the drawing has no common scale with it. */
export const THING_RADIUS = 0.12;

/** Scene position of a thing, the same as that of its dot among the particles. */
export function placeThing(world: World, t: Thing, out: Vec3): Vec3 {
  return placeParticle(capOf(world.droplet), t.kind === "carrier" || t.kind === "particle" ? "phage" : t.kind, t.item.x, t.item.y, out, t.kind === "spore" ? t.item.z : undefined);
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

/** Everything near a ray, measured on the screen; the cells are taken where the picture shows them. */
export function hitsAlong(world: World, frame: OrgFrame, o: Vec3, d: Vec3, px: number): Hit[] {
  const all: Hit[] = [];
  const p: Vec3 = { x: 0, y: 0, z: 0 };
  const cap = capOf(world.droplet);
  const add = (target: Target, x: number, y: number, z: number, r: number) => {
    const lx = x - o.x;
    const ly = y - o.y;
    const lz = z - o.z;
    const t = lx * d.x + ly * d.y + lz * d.z;
    if (t > 0) all.push({ target, off: Math.sqrt(Math.max(0, lx * lx + ly * ly + lz * lz - t * t)) / (t * px), r: r / (t * px) });
  };
  for (let i = 0; i < frame.count; i++) {
    if (!isDeadAt(frame, i)) add({ type: "cell", id: frame.id[i]! }, frame.x[i]!, frame.y[i]!, frame.z[i]!, frame.radius[i]!);
  }
  for (const g of THING_GROUPS) {
    for (const thing of listThings(world, g)) {
      placeThing(world, thing, p);
      add({ type: "thing", thing }, p.x, p.y, p.z, 0);
    }
  }
  for (const speck of listSpecks(world)) {
    const { item, kind } = speck;
    const cloud = kind === "toxin" || kind === "puff";
    placeParticle(cap, cloud ? "mineral" : kind, item.x, item.y, p);
    add({ type: "speck", speck }, p.x, p.y, p.z, cloud && "r" in item ? umToScene(item.r * UM_PER_WORLD) : 0);
  }
  return sortHits(all);
}
