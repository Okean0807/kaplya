import { liveKindOf, type LiveKind, type Looks } from "./live-body.ts";

/**
 * How far the paint of a body really goes, in the radii of the cell. The radius of the model is a ball for touching; a
 * drawn body is longer than it, with whips behind, arms around and a skin of its own. The edge of the drop has to leave
 * room for all of that, so these are measured from the paint and `drop-edge.test.ts` measures them again.
 */
export type Reach = {
  /** Ball around the middle. */
  core: number;
  /** Farthest point behind the head and before it. */
  back: number;
  front: number;
  /** Half of the thickness of the body at these two ends. */
  tip: number;
};

const ball = (core: number): Reach => ({ core, back: core, front: core, tip: core });
const long = (core: number, back: number, front: number, tip: number): Reach => ({ core, back, front, tip });

export const REACH: Record<LiveKind, Reach> = {
  amoeba: ball(1.72), macrophage: ball(2.5), neutrophil: ball(1.62), platelet: ball(2.2), mast: ball(1.5), plasmocyte: ball(1.55), lymph: ball(1.35), ball: ball(1.25), leech: ball(1.42),
  ciliate: long(1.2, 1.85, 1.75, 0.75), grazer: long(1.12, 1.75, 1.8, 0.65), filterer: long(1.1, 1.55, 1.4, 0.65), whale: long(1.3, 1.8, 1.6, 0.9),
  swimmer: long(0.95, 2.9, 1.45, 0.8), hunter: long(1.05, 3.25, 1.7, 0.6), harpoon: long(0.8, 3.25, 2.45, 0.55), jelly: long(1.2, 2, 1.25, 0.65),
  rod: long(0.85, 2.95, 1.25, 0.72), glider: long(1.6, 2.15, 1.75, 0.95), armadillo: long(1.18, 2.6, 1.55, 0.45), alga: long(1.25, 1.25, 1.8, 1.55), archaeon: long(1.25, 2.35, 1.3, 0.45),
  diatom: long(1, 1.7, 1.7, 0.7), cleaner: long(1.1, 1.6, 1.6, 0.75), budding: long(1.2, 1.35, 1.75, 0.8), spirillum: long(0.8, 2.05, 2.05, 0.6), chain: long(0.8, 1.88, 1.88, 0.68), square: ball(1.5),
};
const RED: Reach = ball(1.32);
/** The bold sign of a rod in the pond has a sucker before it; a bacterium of the blood has none. */
const SIPPER: Reach = { ...REACH.rod, front: 2.02 };

export function reachOf(o: Looks): Reach {
  const kind = liveKindOf(o);
  if (kind === null) return RED;
  return kind === "rod" && o.form !== "bacterium" ? SIPPER : REACH[kind];
}

/** A resting cell sleeps in a ring. */
const RING = 1.5;

/**
 * How far from the middle of the drop a body may stand. `rim(r)`: the same for a small ball of radius `r`, in the units
 * of `size`, the drawn radius of the cell. `turn`: the head against the way outwards. `split`: a division under way, 0..1.
 */
export function roomOf(reach: Reach, size: number, turn: number, rim: (r: number) => number, rest = false, split = 0): number {
  const core = Math.max(reach.core, rest ? RING : 0) * (1 + 0.25 * split);
  let room = rim(core * size);
  const c = Math.cos(turn);
  const s = Math.sin(turn);
  for (let side = 1; side >= -1; side -= 2) {
    const end = side > 0 ? reach.front : reach.back;
    const tip = Math.min(reach.tip, end) * (1 + 0.15 * split);
    const far = (end * (1 + 0.45 * split) - tip) * size;
    if (far <= 0) continue;
    const edge = Math.max(0, rim(tip * size));
    room = Math.min(room, Math.sqrt(Math.max(0, edge * edge - (far * s) ** 2)) - far * c * side);
  }
  return Math.max(0, room);
}

/** Radius of a ball that holds the whole body. */
export const farthest = (reach: Reach, rest = false, split = 0): number => Math.max(reach.core * (1 + 0.25 * split), rest ? RING : 0, Math.max(reach.back, reach.front) * (1 + 0.45 * split));
