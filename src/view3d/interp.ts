/** Frame-to-frame interpolation of poses. The model steps at its own rate; the view blends the last two states. */

export type Pose = { x: number; y: number; z: number; angle: number };

function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

export class PoseBuffer {
  private prev = new Map<number, Pose>();
  private cur = new Map<number, Pose>();
  private pool: Pose[] = [];
  /** Simulation time of the state in `cur`. */
  simTime = Number.NaN;
  private pushedAt = 0;
  private interval = 1 / 30;

  /** Wall-clock seconds between the last two pushes (smoothed), clamped to a sane range. */
  get stepInterval() {
    return this.interval;
  }

  begin(simTime: number, wallSeconds: number): boolean {
    if (simTime === this.simTime) return false;
    if (Number.isFinite(this.simTime)) {
      const dt = wallSeconds - this.pushedAt;
      if (dt > 0) this.interval += (Math.min(0.25, Math.max(1 / 240, dt)) - this.interval) * 0.3;
    }
    this.simTime = simTime;
    this.pushedAt = wallSeconds;
    for (const p of this.prev.values()) this.pool.push(p);
    const swap = this.prev;
    this.prev = this.cur;
    this.cur = swap;
    this.cur.clear();
    return true;
  }

  set(id: number, x: number, y: number, z: number, angle: number) {
    const p = this.pool.pop() ?? { x: 0, y: 0, z: 0, angle: 0 };
    p.x = x;
    p.y = y;
    p.z = z;
    p.angle = angle;
    this.cur.set(id, p);
  }

  /** Blend of previous and current pose. A cell without a previous pose (just born) is shown where it is. */
  sample(id: number, wallSeconds: number, out: Pose): boolean {
    const c = this.cur.get(id);
    if (!c) return false;
    const p = this.prev.get(id);
    if (!p) {
      out.x = c.x;
      out.y = c.y;
      out.z = c.z;
      out.angle = c.angle;
      return true;
    }
    const t = Math.min(1, Math.max(0, (wallSeconds - this.pushedAt) / this.interval));
    out.x = p.x + (c.x - p.x) * t;
    out.y = p.y + (c.y - p.y) * t;
    out.z = p.z + (c.z - p.z) * t;
    out.angle = lerpAngle(p.angle, c.angle, t);
    return true;
  }
}
