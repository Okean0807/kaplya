import type { Organism } from "./shared.ts";

/**
 * Phase 23 (A056): soft contact of two cells at a low Reynolds number. No bounce and no jump: the bodies are pressed
 * out of each other against the drag of the water, then both swim aside and slow down in the water as usual.
 * - The overlap fades as exp(-PART_RATE * t), whatever the length of the step; all contacts together never shift a
 *   cell faster than PART_SPEED.
 * - One touch parts the cells over the same path as before this phase (9 overlaps for each), but the path is swum:
 *   the speed is path * RELAX, at most GLIDE_SPEED, and a cell that already leaves is not pushed again.
 * - The smaller body has less drag (Stokes: drag ~ radius) and gives way more; the drag-weighted centre of a pair stays.
 */

/** Rate at which an overlap fades, 1/s. */
export const PART_RATE = 20;
/** The fastest shift of a cell by all its contacts, model units per second (a cell radius is about 7-14 units). */
export const PART_SPEED = 60;
/** Path of parting of a pair after one touch, in overlaps: 9 for each cell. */
export const GLIDE_PATH = 18;
/** Rate at which a cell loses a foreign speed in the water, 1/s (`accel` in organisms.ts, about the same in blood.ts). */
export const RELAX = 3.1;
/** The fastest parting of a pair, units per second: two cells at an usual swimming speed of 60. */
export const GLIDE_SPEED = 120;

type Shift = { x: number; y: number; deepest: number };

export class SoftContact {
  private readonly shifts = new Map<Organism, Shift>();

  begin() {
    this.shifts.clear();
  }

  private add(o: Organism, x: number, y: number, overlap: number) {
    const s = this.shifts.get(o);
    if (!s) this.shifts.set(o, { x, y, deepest: overlap });
    else {
      s.x += x;
      s.y += y;
      if (overlap > s.deepest) s.deepest = overlap;
    }
  }

  /** `a` and `b` stand closer than `minDist`; dx, dy lead from `a` to `b`. */
  press(a: Organism, b: Organism, dx: number, dy: number, minDist: number, dt: number) {
    const dist = Math.hypot(dx, dy);
    let nx = dx / dist;
    let ny = dy / dist;
    if (dist < 1e-6) {
      // one point for both: any direction is as good, the same pair always takes the same one
      const ang = (a.id * 7 + b.id * 13) % 6.283;
      nx = Math.cos(ang);
      ny = Math.sin(ang);
    }
    const drag = a.radius + b.radius;
    const forA = b.radius / drag;
    const forB = a.radius / drag;
    const overlap = minDist - dist;
    const part = overlap * (1 - Math.exp(-PART_RATE * dt));
    this.add(a, -nx * part * forA, -ny * part * forA, overlap);
    this.add(b, nx * part * forB, ny * part * forB, overlap);
    const parting = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    const wanted = Math.min(GLIDE_SPEED, GLIDE_PATH * overlap * RELAX);
    if (parting >= wanted) return;
    const turn = wanted - parting;
    a.vx -= nx * turn * forA;
    a.vy -= ny * turn * forA;
    b.vx += nx * turn * forB;
    b.vy += ny * turn * forB;
  }

  /** Move every touched cell once: not faster than PART_SPEED and never further than its deepest overlap. */
  settle(dt: number) {
    for (const [o, s] of this.shifts) {
      const far = Math.hypot(s.x, s.y);
      if (far === 0) continue;
      const k = Math.min(1, (PART_SPEED * dt) / far, s.deepest / far);
      o.x += s.x * k;
      o.y += s.y * k;
    }
    this.shifts.clear();
  }
}
