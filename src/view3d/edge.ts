import { type World } from "../sim/world.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { farthest, roomOf, type Reach } from "../ui/body-reach.ts";
import { MODEL_GAP, pressIn } from "../ui/drop-edge.ts";
import { cellShape } from "./cell-shapes.ts";
import { MOVE, MOVE_OF } from "./cell-material.ts";
import { FLAG_FAVORED, FLAG_LINEAGE, FLAG_MATE, FLAG_SELECTED, ORG_BUCKETS, type OrgBucket, type OrgFrame } from "./data.ts";
import { capOf, SCENE_PER_UM, type Cap } from "./units.ts";

/** What the shader adds to a resting body when it moves: along it and to the sides, in its radii. */
const SWAY: Record<number, readonly [number, number]> = {
  [MOVE.still]: [0.03, 0.03], [MOVE.tail]: [0.1, 0.28], [MOVE.cilia]: [0.22, 0.08], [MOVE.arms]: [0.1, 0.1], [MOVE.screw]: [0.06, 0.08], [MOVE.sway]: [0.06, 0.15], [MOVE.bell]: [0.1, 0.4],
};
/** Plasm that flows into arms makes a body longer by this share. */
const FLOW: Partial<Record<OrgBucket, number>> = { amoeba: 0.86, scavenge: 0.47, macrophage: 0.65, neutrophil: 0.43 };
/** Kinds with a long whip in the «Жгутики» layer. */
export const LASHED = ORG_BUCKETS.map((b) => (MOVE_OF[b] === MOVE.tail && b !== "whale") || b === "photo" || b === "armadillo" || b === "graze");
/** That whip behind the body. */
export const WHIP: Reach = { core: 0, back: 3.3, front: 0, tip: 0.55 };

const known = new Map<number, Reach>();
/** Room of a body of the round view, read from its own geometry and from the way it moves. */
export function reach3D(bucket: number): Reach {
  let r = known.get(bucket);
  if (r) return r;
  const name = ORG_BUCKETS[bucket]!;
  const [along, aside] = SWAY[MOVE_OF[name]]!;
  const grow = 1 + (FLOW[name] ?? 0);
  let [back, front, side, all] = [0, 0, 0, 0];
  for (const detail of ["far", "near"] as const) {
    const shape = cellShape(name, detail);
    for (const key of ["position", "aDart"]) {
      const at = shape.getAttribute(key);
      for (let i = 0; at && i < at.count; i++) {
        const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
        back = Math.max(back, -x);
        front = Math.max(front, x);
        side = Math.max(side, Math.hypot(y, z));
        all = Math.max(all, Math.hypot(x, z));
      }
    }
    shape.dispose();
  }
  back = back * grow + along;
  front = front * grow + along;
  side = side * grow + aside;
  // a body that is nearly as wide as long is a ball
  if (grow > 1 || side > Math.max(back, front) * 0.82) {
    const core = Math.max(all * grow + aside, side);
    r = { core, back: core, front: core, tip: core };
  } else r = { core: side, back, front, tip: side };
  known.set(bucket, r);
  return r;
}

/** How a cell is stretched right now: by a lunge and by a division, 1 for a resting one. */
export type Stretch = (id: number) => number;

/** Keeps every drawn cell inside the cap: `frame` holds the places that are shown, after all softening. */
export function keepInCap(world: World, frame: OrgFrame, cellScale: number, whips = false, stretch: Stretch = () => 1): void {
  const cap = capOf(world.droplet);
  for (let i = 0; i < frame.count; i++) {
    const x = frame.x[i]! / SCENE_PER_UM;
    const z = frame.z[i]! / SCENE_PER_UM;
    const r = frame.radius[i]! / SCENE_PER_UM;
    if (r <= 0) continue;
    const d = Math.hypot(x, z);
    const away = Math.atan2(z, x);
    const ringed = (frame.flags[i]! & (FLAG_SELECTED | FLAG_FAVORED | FLAG_MATE | FLAG_LINEAGE)) !== 0;
    const split = Math.max(0, stretch(frame.id[i]!) - 1) / 0.45;
    const own = reach3D(frame.bucket[i]!);
    let y = Math.max(r, frame.y[i]! / SCENE_PER_UM);
    const whip = whips && LASHED[frame.bucket[i]!]! && frame.motile[i]! > 0.05;
    // in the middle of the drop every body has room whatever way it looks, and nothing is moved there
    if (d <= 0.5 * roundAt(cap, y, Math.max(farthest(own, ringed, split), whip ? WHIP.back : 0) * r)) {
      frame.y[i] = y * SCENE_PER_UM;
      continue;
    }
    // the head looks along (cos yaw, -sin yaw)
    const turn = -frame.yaw[i]! - away;
    /** Farthest middle for a body whose middle is `y` over the glass. */
    const roomAt = (y: number) => {
      const rim = (ball: number) => roundAt(cap, y, ball);
      const room = roomOf(own, r, turn, rim, ringed, split);
      return whip ? Math.min(room, roomOf(WHIP, r, turn, rim)) : room;
    };
    const rim = world.membraneRadius(away) - MODEL_GAP;
    const to = pressIn(d, rim * UM_PER_WORLD - r / cellScale, roomAt(r));
    if (to !== d) {
      const k = to / d;
      frame.x[i] = frame.x[i]! * k;
      frame.z[i] = frame.z[i]! * k;
    }
    if (y > r && roomAt(y) < to) {
      // the surface comes down toward the edge: the highest place that still has room is looked for
      let low = r;
      for (let n = 0; n < 10; n++) {
        const mid = (low + y) / 2;
        if (roomAt(mid) >= to) low = mid;
        else y = mid;
      }
      y = low;
    }
    frame.y[i] = y * SCENE_PER_UM;
  }
}

/** Farthest middle of a ball that floats `y` over the glass and stays under the surface, µm. */
export function roundAt(cap: Cap, y: number, ball: number): number {
  const reach = cap.R - ball;
  return reach <= 0 ? 0 : Math.sqrt(Math.max(0, reach * reach - (y - cap.c) ** 2));
}
