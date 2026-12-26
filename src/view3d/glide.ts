/**
 * Soft display of sudden moves. The model parts touching cells in one step, sometimes by many radii; the picture
 * must not jump with it. Usual swimming is shown exactly where the model has it, only the excess of a sudden move is
 * taken up here and given back in about 0.3 s. Nothing is written to the model.
 */

/** Speed of the return, 1/s; the way back starts and ends without a jerk. */
const RETURN = 13;
/** A move is sudden when it is this many times longer than the usual one of the cell... */
const EXCESS = 2.5;
/** ...and longer than this share of its radius. */
const FLOOR = 0.03;

type Body = { x: number; y: number; z: number; dx: number; dy: number; dz: number; vx: number; vy: number; vz: number; speed: number; seen: number };
export type Shown = { x: number; y: number; z: number };

export class Glide {
  private readonly bodies = new Map<number, Body>();
  private frame = 0;
  private modelTime = -Infinity;
  private dt = 1 / 60;

  reset() {
    this.bodies.clear();
  }

  /** The body is moved by the hand of the person: the next place is taken as it is. */
  forget(id: number) {
    this.bodies.delete(id);
  }

  /** Call once a frame before `show`. A model time that goes back means another drop: nothing glides into it. */
  begin(modelTime: number, dt: number) {
    if (modelTime < this.modelTime) this.bodies.clear();
    this.modelTime = modelTime;
    this.dt = Math.min(0.1, Math.max(0.001, dt));
    this.frame++;
    if (this.frame % 240 === 0) for (const [id, b] of this.bodies) if (b.seen < this.frame - 2) this.bodies.delete(id);
  }

  /** Where to draw the body `id`, which the model has at x, y, z. The answer goes to `out`. */
  show(id: number, x: number, y: number, z: number, radius: number, out: Shown): Shown {
    let b = this.bodies.get(id);
    if (!b || b.seen < this.frame - 2) {
      b = { x, y, z, dx: 0, dy: 0, dz: 0, vx: 0, vy: 0, vz: 0, speed: 0, seen: this.frame };
      this.bodies.set(id, b);
    } else if (b.seen !== this.frame) {
      const dt = this.dt;
      const mx = x - b.x;
      const my = y - b.y;
      const mz = z - b.z;
      const move = Math.sqrt(mx * mx + my * my + mz * mz);
      const usual = b.speed * dt * EXCESS + radius * FLOOR;
      if (move > usual) {
        const sudden = 1 - usual / move;
        b.dx -= mx * sudden;
        b.dy -= my * sudden;
        b.dz -= mz * sudden;
      }
      b.speed += (Math.min(move, usual) / dt - b.speed) * (1 - Math.exp(-6 * dt));
      const e = Math.exp(-RETURN * dt);
      const px = (b.vx + RETURN * b.dx) * dt;
      const py = (b.vy + RETURN * b.dy) * dt;
      const pz = (b.vz + RETURN * b.dz) * dt;
      b.vx = (b.vx - RETURN * px) * e;
      b.vy = (b.vy - RETURN * py) * e;
      b.vz = (b.vz - RETURN * pz) * e;
      b.dx = (b.dx + px) * e;
      b.dy = (b.dy + py) * e;
      b.dz = (b.dz + pz) * e;
      b.x = x;
      b.y = y;
      b.z = z;
      b.seen = this.frame;
    }
    out.x = x + b.dx;
    out.y = y + b.dy;
    out.z = z + b.dz;
    return out;
  }
}
