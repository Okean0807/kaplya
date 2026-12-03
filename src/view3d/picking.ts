import { DEAD_BUCKET, type OrgFrame } from "./data.ts";
import type { Vec3 } from "./units.ts";

/**
 * Nearest cell hit by a ray (origin, unit direction; scene units). Each cell is a sphere of
 * max(radius * 1.35, minRadius), where `minRadius` keeps tiny cells tappable on a phone.
 * Returns the frame slot, or -1.
 */
export function pickOrganism(frame: OrgFrame, o: Vec3, d: Vec3, minRadius: number, includeDead = false): number {
  let best = -1;
  let bestT = Infinity;
  for (let i = 0; i < frame.count; i++) {
    if (!includeDead && frame.bucket[i] === DEAD_BUCKET) continue;
    const r = Math.max(frame.radius[i]! * 1.35, minRadius);
    const lx = frame.x[i]! - o.x;
    const ly = frame.y[i]! - o.y;
    const lz = frame.z[i]! - o.z;
    const tca = lx * d.x + ly * d.y + lz * d.z;
    if (tca < 0) continue;
    const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
    if (d2 > r * r) continue;
    const t = tca - Math.sqrt(r * r - d2);
    if (t < bestT) {
      bestT = t;
      best = i;
    }
  }
  return best;
}

/** World-space size of one CSS pixel at distance `dist` for a vertical field of view (rad) and viewport height (px). */
export function pixelWorldSize(dist: number, fovRad: number, viewportHeightPx: number): number {
  return (2 * dist * Math.tan(fovRad / 2)) / Math.max(1, viewportHeightPx);
}
