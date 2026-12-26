import { ACT_MS, type Act, type Bond } from "./cell-acts.ts";

type Ctx = CanvasRenderingContext2D;
export type Spot = { x: number; y: number; r: number };
/** Where a cell is shown now, or null when it is gone. */
export type Locate = (id: number) => Spot | null;

const hsl = (h: number, s: number, l: number, a: number) => `hsl(${((h % 360) + 360) % 360} ${s}% ${l}% / ${a})`;
const out = (t: number) => 1 - (1 - t) ** 3;

/** A soft arm from one cell to another: wide at the root, with two short fingers around the target. */
function arm(g: Ctx, from: Spot, to: Spot, reach: number, fill: string) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const far = Math.max(from.r * 0.6, d - to.r * 0.55) * reach;
  const w = from.r * 0.62;
  const hug = Math.min(to.r * 1.05, from.r * 1.2);
  g.save();
  g.translate(from.x, from.y);
  g.rotate(Math.atan2(dy, dx));
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(0, -w);
  g.quadraticCurveTo(far * 0.55, -w * 0.5, far + to.r * 0.45, -hug);
  g.quadraticCurveTo(far * 0.92, -hug * 0.45, far, 0);
  g.quadraticCurveTo(far * 0.92, hug * 0.45, far + to.r * 0.45, hug);
  g.quadraticCurveTo(far * 0.55, w * 0.5, 0, w);
  g.closePath();
  g.fill();
  g.restore();
}

/** A sagging thread with dots that run along it from `from` to `to`. */
function thread(g: Ctx, from: Spot, to: Spot, clock: number, hue: number, px: number, both: boolean) {
  const mx = (from.x + to.x) / 2 - (to.y - from.y) * 0.12;
  const my = (from.y + to.y) / 2 + (to.x - from.x) * 0.12;
  const beat = 0.6 + 0.4 * Math.sin(clock * 0.006);
  g.beginPath();
  g.moveTo(from.x, from.y);
  g.quadraticCurveTo(mx, my, to.x, to.y);
  g.strokeStyle = hsl(hue, 85, 72, 0.28);
  g.lineWidth = px * (3.4 + beat * 1.6);
  g.stroke();
  g.strokeStyle = hsl(hue, 90, 86, 0.9);
  g.lineWidth = px * 1.3;
  g.stroke();
  // a short thread has room for one or two dots
  const dots = Math.min(3, Math.max(1, Math.floor(Math.hypot(to.x - from.x, to.y - from.y) / (px * 12))));
  for (let i = 0; i < dots; i++) {
    let t = (clock * 0.0009 + i / dots) % 1;
    if (both && i % 2 === 1) t = 1 - t;
    const u = 1 - t;
    g.fillStyle = i % 2 === 1 && both ? "rgba(190, 255, 214, 0.98)" : "rgba(255, 246, 190, 0.98)";
    g.beginPath();
    g.arc(u * u * from.x + 2 * u * t * mx + t * t * to.x, u * u * from.y + 2 * u * t * my + t * t * to.y, px * 1.9, 0, Math.PI * 2);
    g.fill();
  }
}

/** How alive a cell is painted, 0..1: a cell that opens its own mouth needs no arm and no flash. */
export type Alive = (id: number) => number;
const never: Alive = () => 0;

/** Arms and the waist of a division lie under the bodies. `px`: one screen pixel in world units; `clock` stands still for reduced motion. */
export function paintUnder(g: Ctx, acts: readonly Act[], bonds: readonly Bond[], at: Locate, now: number, clock: number, alive: Alive = never) {
  for (const b of bonds) {
    if (b.kind !== "reach" && b.kind !== "eat") continue;
    const flat = 1 - alive(b.a);
    if (flat <= 0) continue;
    const from = at(b.a);
    const to = at(b.b);
    if (from && to) arm(g, from, to, 0.82 + 0.18 * Math.sin(clock * 0.005 + b.a), hsl(b.hue, 76, 70, 0.92 * flat));
  }
  for (const e of acts) {
    const t = (now - e.at) / ACT_MS[e.kind];
    if (t < 0 || t >= 1) continue;
    const a = at(e.a);
    if (e.kind === "birth") {
      const b = at(e.b);
      if (!a || !b || t > 0.6) continue;
      // the waist between the two halves gets thinner and breaks
      g.strokeStyle = hsl(e.hue, 72, 60, 0.85 * (1 - t / 0.6));
      g.lineCap = "round";
      g.lineWidth = Math.min(a.r, b.r) * 1.15 * (1 - t / 0.6) ** 0.7;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    } else if (e.kind === "bite" && a && alive(e.a) < 1) {
      const prey = at(e.b) ?? { x: e.x, y: e.y, r: e.r * (1 - t) };
      arm(g, a, prey, Math.sin(Math.PI * Math.min(1, t * 1.15)), hsl(e.hue, 60, 74, 0.7 * (1 - alive(e.a))));
    }
  }
}

export function paintOver(g: Ctx, acts: readonly Act[], bonds: readonly Bond[], at: Locate, now: number, clock: number, px: number, alive: Alive = never) {
  for (const b of bonds) {
    if (b.kind === "reach" || b.kind === "eat" || (b.kind === "drain" && alive(b.a) > 0.5)) continue;
    const from = b.ends?.[0] ?? at(b.a);
    const to = b.ends?.[1] ?? at(b.b);
    if (!from || !to) continue;
    if (b.kind === "drain") thread(g, to, from, clock, 340, px, false);
    else if (b.kind === "share") thread(g, to, from, clock, 88, px, true);
    else {
      // a killer holds its target: short waves at the contact
      const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const turn = Math.atan2(to.y - from.y, to.x - from.x);
      const cx = from.x + ((to.x - from.x) / d) * from.r;
      const cy = from.y + ((to.y - from.y) / d) * from.r;
      for (let i = 0; i < 2; i++) {
        const t = (clock * 0.0016 + i / 2) % 1;
        g.strokeStyle = `rgba(255, 238, 130, ${(1 - t) * 0.95})`;
        g.lineWidth = px * 2;
        g.beginPath();
        g.arc(cx, cy, from.r * (0.35 + t * 1.1), turn - 0.9, turn + 0.9);
        g.stroke();
      }
    }
  }
  for (const e of acts) {
    const t = (now - e.at) / ACT_MS[e.kind];
    if (t < 0 || t >= 1) continue;
    const r = Math.max(e.r, px * 7);
    if (e.kind === "birth") {
      const a = at(e.a);
      const b = at(e.b);
      const x = a && b ? (a.x + b.x) / 2 : e.x;
      const y = a && b ? (a.y + b.y) / 2 : e.y;
      const ring = r * (1.2 + 2.1 * out(t));
      const flat = 1 - Math.max(alive(e.a), alive(e.b));
      for (const [w, alpha] of [[7, 0.2], [2.4, 0.9]] as const) {
        g.strokeStyle = hsl(e.hue + 20, 95, 84, alpha * (1 - t) * flat);
        g.lineWidth = px * w * (1 - t * 0.6);
        g.beginPath();
        g.arc(x, y, ring, 0, Math.PI * 2);
        g.stroke();
      }
    } else if (e.kind === "bite") {
      const a = at(e.a);
      const prey = at(e.b) ?? { x: e.x, y: e.y, r };
      const to = a ?? prey;
      // a flash at the bite, then crumbs are drawn into the eater
      if (t < 0.4 && alive(e.a) < 1) {
        g.fillStyle = `rgba(255, 250, 220, ${0.7 * (1 - t / 0.4) * (1 - alive(e.a))})`;
        g.beginPath();
        g.arc(prey.x, prey.y, r * (0.6 + t * 1.4), 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = hsl(e.hue, 88, 76, 0.95 * (1 - t));
      for (let i = 0; i < 5; i++) {
        const turn = i * 2.4 + e.at * 0.01;
        const k = Math.min(1, t * 1.25) ** 1.5;
        const sx = prey.x + Math.cos(turn) * r * (1 + 0.3 * (i % 2));
        const sy = prey.y + Math.sin(turn) * r * (1 + 0.3 * (i % 2));
        g.beginPath();
        g.arc(sx + (to.x - sx) * k, sy + (to.y - sy) * k, px * (2.6 - 1.2 * k), 0, Math.PI * 2);
        g.fill();
      }
    } else if (e.kind === "hit") {
      const turn = Math.atan2(e.y - e.ay, e.x - e.ax);
      g.strokeStyle = `rgba(255, 240, 140, ${1 - t})`;
      g.lineWidth = px * 2.6;
      g.beginPath();
      for (let i = -2; i <= 2; i++) {
        const a = turn + i * 0.45;
        const far = r * (0.7 + 1.5 * out(t));
        g.moveTo(e.x + Math.cos(a) * far * 0.55, e.y + Math.sin(a) * far * 0.55);
        g.lineTo(e.x + Math.cos(a) * far, e.y + Math.sin(a) * far);
      }
      g.stroke();
    } else if (e.kind === "burst") {
      // the bubble swells and pops, the crumbs fly apart
      if (t < 0.35) {
        const k = t / 0.35;
        g.fillStyle = hsl(e.hue, 85, 78, 0.4 * (1 - k * 0.5));
        g.strokeStyle = "rgba(255, 255, 255, 0.95)";
        g.lineWidth = px * 1.8;
        g.beginPath();
        g.arc(e.x, e.y, r * (1 + 0.7 * out(k)), 0, Math.PI * 2);
        g.fill();
        g.stroke();
      } else {
        const k = (t - 0.35) / 0.65;
        for (let i = 0; i < 9; i++) {
          const a = i * 0.698 + e.a;
          const far = r * (1.6 + (1.3 + 0.7 * (i % 3)) * out(k));
          g.fillStyle = i % 3 === 0 ? `rgba(255, 150, 190, ${1 - k})` : hsl(e.hue, 85, 78, 1 - k);
          g.beginPath();
          g.arc(e.x + Math.cos(a) * far, e.y + Math.sin(a) * far, px * (3 - 1.6 * k), 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  }
}
