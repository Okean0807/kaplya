import * as THREE from "three";
import { PART_IDS, type PartId } from "../../ui/xray-parts.ts";

/** Simple shape around a part: a line of points with a radius. Taps are checked against these and not against triangles. */
export type Zone = {
  part: PartId;
  /** Which piece of the part, when it has several. */
  piece?: number;
  /** For a thing that comes and goes with the state of the cell: is it on the drawing now? */
  shown?: () => boolean;
  points: readonly THREE.Vector3[];
  r: number;
  closed?: boolean;
  /** Also reachable from below, where the shell hides everything else. */
  outer?: boolean;
  /** Not made larger for a finger: many small copies would take the taps of their neighbours. */
  exact?: boolean;
  /** Counts only on the section plane. */
  flat?: boolean;
  /** Size used to choose between shapes; smaller than `r` for a solid part that covers its neighbours. */
  rank?: number;
};

const ray = new THREE.Ray();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const spot = new THREE.Vector3();

/** What a tap has found: a part, and which piece of it. */
export type PartHit = { part: PartId; piece: number | null };

/** Part under a ray (cell coordinates), or null. The smallest of the shapes that are hit wins: a nucleolus lies in a nucleus. */
export function pickZone(zones: readonly Zone[], origin: THREE.Vector3, dir: THREE.Vector3, slack: number): PartId | null {
  return hitZone(zones, origin, dir, slack)?.part ?? null;
}

export function hitZone(zones: readonly Zone[], origin: THREE.Vector3, dir: THREE.Vector3, slack: number): PartHit | null {
  ray.set(origin, dir);
  const onPlane = ray.intersectPlane(plane, spot);
  let best: Zone | null = null;
  let bestR = Infinity;
  let bestD = Infinity;
  for (const z of zones) {
    if (origin.y < 0 && !z.outer) continue;
    if ((z.flat && !onPlane) || z.shown?.() === false) continue;
    const r = z.exact ? z.r : Math.max(z.r, slack);
    const rank = z.rank ?? r;
    const d = distance(z);
    if (d > r || rank > bestR + 1e-9 || (Math.abs(rank - bestR) <= 1e-9 && d >= bestD)) continue;
    best = z;
    bestR = rank;
    bestD = d;
  }
  return best && { part: best.part, piece: best.piece ?? null };
}

const foot = new THREE.Vector3();
const line = new THREE.Line3();
function distance(z: Zone): number {
  const n = z.points.length;
  let best = Infinity;
  for (let i = 0; i < (z.closed ? n : Math.max(1, n - 1)); i++) {
    const a = z.points[i]!;
    const b = z.points[(i + 1) % n]!;
    const d2 = z.flat ? line.set(a, b).closestPointToPoint(spot, true, foot).distanceToSquared(spot) : ray.distanceSqToSegment(a, b);
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/** Parts that have a zone, in the order of the list. */
export function partsIn(zones: readonly Zone[]): PartId[] {
  const have = new Set(zones.map((z) => z.part));
  return PART_IDS.filter((p) => have.has(p));
}
