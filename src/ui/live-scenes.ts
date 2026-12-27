import type { Organism, World } from "../sim/world.ts";
import { ACT_MS, type Act, type Bond } from "./cell-acts.ts";
import type { Spot } from "./acts-paint.ts";
import { liveKindOf, paintLive, paintVacuole, REST, type LiveKind, type Pose } from "./live-body.ts";

/**
 * What the large cells of the flat view are doing right now: how they swim, whom they swallow, what they catch from the
 * water. One mood per cell on the screen, moved softly from frame to frame. Everything is read from the drop and from
 * `cellActs`; nothing here writes to World and no random numbers are used.
 */
export type Mood = Pose & { kind: LiveKind; /** Extra turn of a parasite toward its host. */ turn: number };
/** A crumb on its way into a mouth. */
export type Gulp = { cell: number; x: number; y: number; hue: number; at: number };
export type LiveCell = { o: Organism; x: number; y: number; r: number };

/** Zoom at which the bodies begin to come alive, and at which they are fully alive. */
export const LIVE_FROM = 1.35;
export const LIVE_FULL = 1.7;
/** With more cells than this on the screen the whole picture keeps its simple bodies. */
export const MOST_LIVE = 220;
export const GULP_MS = 1500;
/** Part of the time of a swallow after which the prey is inside. */
export const SWALLOWED = 0.36;
const MAX_GULPS = 24;
const LOOK_MS = 90;
const QUICK = 60;

type Crumb = { x: number; y: number; life: number };
type Aim = { x: number; y: number; r: number; open: number };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => clamp01(v) ** 2 * (3 - 2 * clamp01(v));
const turnOf = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * How alive the picture is, 0..1: one number for all cells on the screen, so that a living cell never swims beside a
 * flat one. `seen`: cells on the screen, not in the drop; `before`: the last answer, so that a crowd at the border does
 * not switch back and forth.
 */
export function liveShare(zoom: number, seen: number, before = 0): number {
  if (seen > (before > 0 ? MOST_LIVE : MOST_LIVE * 0.85)) return 0;
  return clamp01((zoom - LIVE_FROM) / (LIVE_FULL - LIVE_FROM));
}

export class LiveScenes {
  readonly moods = new Map<number, Mood>();
  gulps: Gulp[] = [];
  private seen = new Map<Crumb, { cell: number; x: number; y: number; hue: number }>();
  private lookedAt = Number.NEGATIVE_INFINITY;

  clear() {
    this.moods.clear();
    this.gulps = [];
    this.seen.clear();
    this.lookedAt = Number.NEGATIVE_INFINITY;
  }

  busy(now: number): boolean {
    return this.gulps.some((g) => now - g.at < GULP_MS);
  }

  /** One frame. `cells`: the living ones on the screen; `dt`: seconds of the page, 0 while the drop stands. */
  frame(w: World, cells: readonly LiveCell[], at: (id: number) => Spot | null, acts: readonly Act[], bonds: readonly Bond[], ripe: ReadonlyMap<number, number>, dt: number, now: number) {
    this.gulps = this.gulps.filter((g) => now - g.at < GULP_MS && now >= g.at);
    if (cells.length === 0) {
      this.moods.clear();
      this.seen.clear();
      return;
    }
    if (now - this.lookedAt >= LOOK_MS || now < this.lookedAt) {
      this.lookedAt = now;
      this.crumbs(w, cells, now);
    }
    const aims = new Map<number, Aim>();
    const aim = (id: number, a: Aim) => {
      if ((aims.get(id)?.open ?? 0) < a.open) aims.set(id, a);
    };
    const full = new Map<number, number>();
    const hosts = new Map<number, Spot>();
    for (const b of bonds) {
      const to = b.kind === "drain" || b.kind === "eat" || b.kind === "reach" ? at(b.b) : null;
      if (!to) continue;
      if (b.kind === "drain") hosts.set(b.a, to);
      else aim(b.a, { ...to, open: b.kind === "eat" ? 0.95 : 0.5 });
    }
    for (const e of acts) {
      if (e.kind !== "swallow") continue;
      const t = (now - e.at) / ACT_MS.swallow;
      if (t < 0 || t >= 1) continue;
      const g = ghostOf(e, at(e.a), t);
      if (g && t < SWALLOWED) aim(e.a, { x: g.x, y: g.y, r: Math.max(g.r, e.r * 0.45), open: 1 - 0.75 * smooth(t / SWALLOWED) });
      full.set(e.a, Math.max(full.get(e.a) ?? 0, smooth(t * 5) * smooth((1 - t) * 1.6) * (0.82 + 0.18 * Math.sin(now * 0.008))));
    }
    for (const g of this.gulps) if (now - g.at < 380) aim(g.cell, { x: g.x, y: g.y, r: 2.4, open: 0.55 });

    const live = new Set<number>();
    for (const c of cells) {
      const o = c.o;
      const kind = liveKindOf(o);
      if (!kind) continue;
      live.add(o.id);
      const speed = o.dormant ? 0 : clamp01(Math.hypot(o.vx, o.vy) / QUICK);
      const way = speed > 0.03 ? turnOf(Math.atan2(o.vy, o.vx) - o.angle) : 0;
      let m = this.moods.get(o.id);
      const fresh = !m;
      if (!m) this.moods.set(o.id, (m = { ...REST, kind, beat: o.id * 1.3, swim: speed, way, turn: 0 }));
      m.kind = kind;
      const soft = (rate: number) => (fresh ? 1 : 1 - Math.exp(-rate * dt));
      m.beat += dt * (o.dormant ? 0 : 2.4 + 9.5 * m.swim);
      m.swim += (speed - m.swim) * soft(4);
      m.way = turnOf(m.way + turnOf(way - m.way) * soft(3));
      const a = aims.get(o.id);
      if (a) {
        const d = Math.hypot(a.x - c.x, a.y - c.y);
        const to = d < 1e-3 ? 0 : turnOf(Math.atan2(a.y - c.y, a.x - c.x) - o.angle);
        const k = m.gape < 0.05 ? 1 : soft(9);
        m.mouth = turnOf(m.mouth + turnOf(to - m.mouth) * k);
        m.reach += (d / c.r - m.reach) * k;
        m.prey += (a.r / c.r - m.prey) * k;
      }
      m.gape += ((a?.open ?? 0) - m.gape) * soft(a ? 7 : 4);
      m.waist += (smooth(ripe.get(o.id) ?? 0) - m.waist) * soft(3);
      m.full += ((full.get(o.id) ?? 0) - m.full) * soft(8);
      const host = hosts.get(o.id);
      m.turn = turnOf(m.turn + turnOf((host ? Math.atan2(host.y - c.y, host.x - c.x) - o.angle - 0.35 : 0) - m.turn) * soft(6));
    }
    for (const id of this.moods.keys()) if (!live.has(id)) this.moods.delete(id);
  }

  /** The model empties a crumb at the moment when it is eaten; one that fades by itself runs down slowly. */
  private crumbs(w: World, cells: readonly LiveCell[], now: number) {
    for (const [m, was] of this.seen) {
      if (m.life !== 0) continue;
      if (this.gulps.length < MAX_GULPS) this.gulps.push({ cell: was.cell, x: was.x, y: was.y, hue: was.hue, at: now });
    }
    this.seen.clear();
    if (w.blood) return;
    const watch = (list: readonly Crumb[], hue: number) => {
      for (const m of list) {
        if (m.life <= 0) continue;
        let best = Infinity;
        let cell = -1;
        for (const c of cells) {
          const dx = m.x - c.o.x;
          const dy = m.y - c.o.y;
          const reach = c.o.radius + 26;
          const d = dx * dx + dy * dy;
          if (d < reach * reach && d < best) {
            best = d;
            cell = c.o.id;
          }
        }
        if (cell >= 0) this.seen.set(m, { cell, x: m.x, y: m.y, hue });
      }
    };
    watch(w.plankton, 186);
    watch(w.nectar, 330);
    watch(w.detritus, 24);
    watch(w.motes, 48);
  }
}

/** Prey in a mouth: part of its distance and of its size that is left. */
const HELD_NEAR = 0.8;
export const HELD_SIZE = 0.86;

/** The prey on its way in: place and size in the drop. */
export function ghostOf(e: Act, eater: Spot | null, t: number): Spot | null {
  if (!eater) return null;
  const k = smooth(t / SWALLOWED);
  // it goes on from the place and the size that `heldAt` gave it
  const left = HELD_NEAR * (1 - 0.9 * k);
  return { x: eater.x + (e.x - e.ax) * left, y: eater.y + (e.y - e.ay) * left, r: e.r * HELD_SIZE * (1 - 0.6 * k) };
}

/** Prey in a mouth is drawn a little closer and squeezed: the pull is seen before it is over. */
export function heldAt(prey: Spot, eater: Spot): Spot {
  return { x: eater.x + (prey.x - eater.x) * HELD_NEAR, y: eater.y + (prey.y - eater.y) * HELD_NEAR, r: prey.r * HELD_SIZE };
}

/** What lies over the bodies: prey going in, food bubbles, crumbs, and the pumping of parasites. */
export function paintScenes(g: CanvasRenderingContext2D, scenes: LiveScenes, acts: readonly Act[], bonds: readonly Bond[], at: (id: number) => Spot | null, share: (id: number) => number, now: number, clock: number, px: number) {
  for (const e of acts) {
    if (e.kind !== "swallow") continue;
    const alive = share(e.a);
    const eater = at(e.a);
    const t = (now - e.at) / ACT_MS.swallow;
    if (alive <= 0 || !eater || t < 0 || t >= 1) continue;
    const s = ghostOf(e, eater, t)!;
    g.save();
    g.globalAlpha *= alive;
    if (t < SWALLOWED && e.who) {
      const kind = liveKindOf(e.who);
      g.save();
      g.globalAlpha *= 0.92 * (1 - smooth(t / SWALLOWED) * 0.75);
      g.translate(s.x, s.y);
      g.rotate(e.who.angle + Math.sin(now * 0.03) * 0.12 * (1 - t / SWALLOWED));
      if (kind) paintLive(g, kind, { ...e.who, radius: s.r, dormant: false }, { ...REST, beat: now * 0.014, swim: 0.8 }, px, e.who.angle);
      else {
        g.beginPath();
        g.arc(0, 0, s.r, 0, Math.PI * 2);
        g.fillStyle = `hsla(${e.hue}, 70%, 58%, 0.8)`;
        g.fill();
      }
      g.restore();
    }
    // the food bubble closes around the prey, turns and empties
    const k = clamp01((t - SWALLOWED * 0.6) / (1 - SWALLOWED * 0.6));
    if (k > 0) paintVacuole(g, s.x, s.y, Math.min(e.r * 0.62, eater.r * 0.42) * smooth(k * 6) * (1 - 0.35 * k), e.hue, k, px);
    g.restore();
  }
  for (const c of scenes.gulps) {
    const alive = share(c.cell);
    const eater = at(c.cell);
    if (alive <= 0 || !eater) continue;
    const t = (now - c.at) / GULP_MS;
    const k = smooth(t / 0.4);
    // a crumb is sucked in along a bent way, with a trail behind it
    const x = c.x + (eater.x - c.x) * 0.72 * k;
    const y = c.y + (eater.y - c.y) * 0.72 * k;
    g.save();
    g.globalAlpha *= alive;
    if (t < 0.4) {
      for (let i = 3; i >= 0; i--) {
        const u = smooth(t / 0.4 - i * 0.12);
        g.beginPath();
        g.arc(c.x + (eater.x - c.x) * 0.72 * u, c.y + (eater.y - c.y) * 0.72 * u, Math.max(px * 1.6, 2.4 - i * 0.45), 0, Math.PI * 2);
        g.fillStyle = `hsla(${c.hue}, 90%, 76%, ${i === 0 ? 1 : 0.42 - i * 0.1})`;
        g.fill();
      }
      const d = Math.hypot(eater.x - x, eater.y - y) || 1;
      const turn = Math.atan2(eater.y - y, eater.x - x);
      g.lineWidth = px * 1.4;
      g.strokeStyle = `rgba(220, 250, 255, ${0.55 * (1 - k)})`;
      g.beginPath();
      for (const side of [-1, 1]) {
        g.moveTo(x - Math.cos(turn - side * 0.5) * d * 0.4, y - Math.sin(turn - side * 0.5) * d * 0.4);
        g.quadraticCurveTo(x + Math.sin(turn) * side * 3, y - Math.cos(turn) * side * 3, x + Math.cos(turn) * d * 0.25, y + Math.sin(turn) * d * 0.25);
      }
      g.stroke();
    } else paintVacuole(g, x, y, Math.min(4, eater.r * 0.24), c.hue, clamp01((t - 0.4) / 0.6), px);
    g.restore();
  }
  for (const b of bonds) {
    if (b.kind !== "drain") continue;
    const alive = share(b.a);
    const guest = at(b.a);
    const host = at(b.b);
    if (alive > 0 && guest && host) paintPump(g, guest, host, b.hue, clock, px, alive);
  }
}

/** The proboscis of a parasite in the skin of its host: gulps run along it, the skin is drawn in around it. */
function paintPump(g: CanvasRenderingContext2D, guest: Spot, host: Spot, hue: number, clock: number, px: number, alpha: number) {
  const dx = host.x - guest.x;
  const dy = host.y - guest.y;
  const d = Math.hypot(dx, dy) || 1;
  const long = Math.max(guest.r * 1.25, d - host.r * 0.45) - guest.r * 0.55;
  const w = guest.r * 0.17;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(guest.x, guest.y);
  g.rotate(Math.atan2(dy, dx));
  g.translate(guest.r * 0.55, 0);
  const n = 16;
  const wide = (u: number) => w * (0.8 + 0.7 * Math.max(0, Math.sin((u + clock * 0.0008) * Math.PI * 2)) ** 2);
  g.beginPath();
  for (let i = 0; i <= n; i++) g.lineTo((i / n) * long, -wide(i / n));
  for (let i = n; i >= 0; i--) g.lineTo((i / n) * long, wide(i / n));
  g.closePath();
  g.fillStyle = `hsla(${hue}, 78%, 66%, 0.92)`;
  g.fill();
  g.lineWidth = Math.max(px * 1.2, w * 0.22);
  g.strokeStyle = `hsla(${hue}, 80%, 90%, 0.95)`;
  g.stroke();
  // the stolen sap itself
  g.beginPath();
  const u = (((0.25 - clock * 0.0008) % 1) + 1) % 1;
  g.arc(u * long, 0, w * 0.85, 0, Math.PI * 2);
  g.fillStyle = "rgba(255, 240, 150, 0.95)";
  g.fill();
  g.beginPath();
  g.ellipse(long, 0, w * 1.1, w * (2.4 + 0.5 * Math.sin(clock * 0.01)), 0, 0, Math.PI * 2);
  g.lineWidth = Math.max(px * 1.6, w * 0.4);
  g.strokeStyle = "rgba(255, 226, 214, 0.85)";
  g.stroke();
  g.restore();
}

/** One for the page, like `cellActs`. */
export const liveScenes = new LiveScenes();
