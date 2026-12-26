import type { Organism, World } from "../sim/world.ts";
import type { CellPlan } from "../view3d/xray/plan.ts";
import { planKey, planOf } from "../view3d/xray/plan.ts";
import { bloodVisual, visualOf, withoutParts, type Visual } from "../view3d/xray/visual.ts";
import type { QualityLevel } from "../view3d/quality.ts";
import { keepsBody } from "./bodies.ts";
import { readBloodLook, type BloodLook } from "./blood-look.ts";
import { readCellDetails } from "./inspect.ts";
import { kindOf, type CellKind } from "./xray-kind.ts";
import { readBody, type BodyState } from "./xray-rest.ts";
import { readXrayState } from "./xray-state.ts";

/**
 * Close-up of the flat view: a cell that is large on the screen is drawn from the same model as its section, with its
 * own organelles and its own state. The crowd of the overview never comes here. The drop is only read.
 */
export type CloseBody = {
  /** Half of the side of the picture, in radii of the cell. */
  reach: number;
  /** Edge of the body: x, y pairs in radii of the cell. */
  contour: number[] | null;
  update(v: Visual, body: BodyState, blood: BloodLook | null, dt: number, real: number, still: boolean): void;
  /** False when the graphics chip has gone away. */
  shoot(into: HTMLCanvasElement, px: number, angle: number): boolean;
  dispose(): void;
};
export type ClosePainter = { build(plan: CellPlan): CloseBody; dispose(): void };

/** A cell on the screen; `r` is its radius in CSS pixels. */
export type Near = { o: Organism; r: number };
export type CloseShot = { canvas: HTMLCanvasElement; reach: number; angle: number; alpha: number; contour: number[] | null };

/** Radius where the organelles can be told apart; a cell that is already open closes a little later, so nothing flickers. */
export const OPEN_PX = 34;
export const CLOSE_PX = 28;
export const MOST_CELLS = 6;
const BUILD_EVERY_MS = 120;
const READ_EVERY_MS = 400;
const FADE_MS = 220;
const MOST_SIDE = 1800;
/** Pictures take at most this share of the time of the page. */
const SHARE = 0.4;
/** The eye does not ask for more; a page that is late gets fewer pictures. */
const REST_MS = 28;
const LATE_MS = 24;
/** A picture that costs a whole frame (no fast graphics chip) is renewed rarely: the cell still glides and turns in each frame. */
const COSTLY_MS = 16;
const COSTLY_SHARE = 0.1;
const LONGEST_REST_MS = 1500;
/** A picture that is blurred or shows an old state does not wait longer than this. */
const SOON_MS = 350;
/** Sharpness is renewed when the cell has grown on the screen by this much. */
const GROWN = 1.12;

type Entry = {
  o: Organism;
  kind: CellKind | null;
  key: string;
  plan: CellPlan | null;
  body: CloseBody | null;
  state: { v: Visual; body: BodyState; blood: BloodLook | null } | null;
  readAt: number;
  canvas: HTMLCanvasElement | null;
  px: number;
  angle: number;
  /** When it was drawn first and last. */
  bornAt: number;
  shotAt: number;
  /** State in the last picture of a standing cell. */
  shown: string;
  /** Something in the picture is older than the cell. */
  stale: boolean;
  r: number;
};

/** The cells to open now: the chosen one first, then the largest. */
export function pickNear(list: readonly Near[], open: (id: number) => boolean, chosen: number | null): Near[] {
  return list
    .filter((n) => n.r >= (open(n.o.id) ? CLOSE_PX : OPEN_PX) && !keepsBody(n.o))
    .sort((a, b) => Number(b.o.id === chosen) - Number(a.o.id === chosen) || Number(open(b.o.id)) - Number(open(a.o.id)) || b.r - a.r)
    .slice(0, MOST_CELLS);
}

export class Closeup {
  /** Reduced motion, or a drop that stands: a picture is drawn only when something in it has changed. */
  reduced = false;
  level: QualityLevel = "medium";
  private painter: ClosePainter | null = null;
  /** none: not asked for yet; off: this browser cannot draw it, the old bodies stay. */
  private ready: "none" | "loading" | "on" | "off" = "none";
  private readonly cells = new Map<number, Entry>();
  private builtAt = -Infinity;
  private freeAt = -Infinity;
  private soonAt = -Infinity;
  private pending = false;
  /** Milliseconds between frames, softened. */
  private pace = 16;
  private seenAt = 0;
  private readonly load: () => Promise<ClosePainter | null>;
  private readonly sheet: () => HTMLCanvasElement;

  constructor(load: () => Promise<ClosePainter | null>, sheet: () => HTMLCanvasElement) {
    this.load = load;
    this.sheet = sheet;
  }

  /** Something is still being built, drawn or faded in. */
  busy(): boolean {
    return this.pending;
  }

  /** One frame: at most one cell is built or drawn anew. `dpr`: device pixels in a CSS pixel. */
  frame(world: World, list: readonly Near[], dpr: number, now: number, paused: boolean) {
    const want = this.ready === "off" ? [] : pickNear(list, (id) => this.cells.has(id), world.selectedId);
    for (const [id, e] of this.cells) if (!want.some((n) => n.o === e.o)) this.drop(id, e);
    this.pace += (Math.min(200, now - this.seenAt) - this.pace) * 0.1;
    this.seenAt = now;
    this.pending = want.length > 0 && this.ready !== "on";
    if (want.length === 0) return;
    if (this.ready !== "on") return this.start();
    for (const n of want) {
      const known = this.cells.get(n.o.id);
      if (known) known.r = n.r;
      else this.cells.set(n.o.id, { o: n.o, kind: null, key: "", plan: null, body: null, state: null, readAt: -Infinity, canvas: null, px: 0, angle: 0, bornAt: Infinity, shotAt: -Infinity, shown: "", stale: true, r: n.r });
    }
    const still = this.reduced || paused;
    let next: Entry | null = null;
    for (const n of want) {
      const e = this.cells.get(n.o.id)!;
      if (now - e.readAt >= READ_EVERY_MS) this.read(world, e, now, still);
      const need = this.side(e, dpr);
      if (e.px === 0 || need > e.px * GROWN || need < e.px * 0.5 || Math.abs(turn(e.o.angle - e.angle)) > 0.35) e.stale = true;
      if (e.stale || now - e.bornAt < FADE_MS) this.pending = true;
      if (still && !e.stale) continue;
      // the one that waits longest; the chosen cell waits half as long
      const waits = (x: Entry) => (now - x.shotAt) * (x.o.id === world.selectedId ? 2 : 1) + (x.stale ? 1e4 : 0);
      if (!next || waits(e) > waits(next)) next = e;
    }
    if (!next || now < (next.stale ? this.soonAt : this.freeAt) || !next.state) return;
    if (!next.body && now - this.builtAt < BUILD_EVERY_MS) return;
    this.draw(next, dpr, now, still, paused);
  }

  shot(id: number, now: number): CloseShot | null {
    const e = this.cells.get(id);
    if (!e?.canvas || !e.body || e.px === 0) return null;
    return { canvas: e.canvas, reach: e.body.reach, angle: e.angle, alpha: this.reduced ? 1 : Math.min(1, (now - e.bornAt) / FADE_MS), contour: e.body.contour };
  }

  close() {
    for (const [id, e] of this.cells) this.drop(id, e);
    this.painter?.dispose();
    this.painter = null;
    if (this.ready !== "off") this.ready = "none";
    this.pending = false;
  }

  private start() {
    if (this.ready !== "none") return;
    this.ready = "loading";
    this.load().then(
      (p) => {
        // the view was closed while the painter was on its way
        if (this.ready !== "loading") return p?.dispose();
        this.painter = p;
        this.ready = p ? "on" : "off";
      },
      () => (this.ready = "off"),
    );
  }

  private side(e: Entry, dpr: number): number {
    return Math.min(MOST_SIDE, Math.ceil((e.r * dpr * (e.body?.reach ?? 1.2) * 2) / 32) * 32);
  }

  private read(world: World, e: Entry, now: number, still: boolean) {
    e.readAt = now;
    const d = readCellDetails(world, e.o.id);
    const s = d ? readXrayState(world, d) : null;
    if (!d || !s) return;
    const blood = readBloodLook(world, d.id);
    e.kind ??= kindOf(d);
    // the neighbours and the common slime are in the drop itself
    const plan = { ...planOf(d, this.level, e.kind, blood), biofilm: false };
    const key = planKey(plan);
    const v = visualOf(s);
    const state = { v: withoutParts(blood ? bloodVisual(v, blood) : v, plan.lost ?? []), body: readBody(e.o, d.position.neighbors42), blood };
    if (key !== e.key) {
      e.body?.dispose();
      e.body = null;
      e.key = key;
      e.plan = plan;
      e.stale = true;
    } else if (still && JSON.stringify(state) !== e.shown) e.stale = true; // a moving cell is drawn anew anyway
    e.state = state;
  }

  private draw(e: Entry, dpr: number, now: number, still: boolean, paused: boolean) {
    const began = performance.now();
    if (!e.body) {
      this.builtAt = now;
      e.body = this.painter!.build(e.plan!);
    }
    const real = Math.min(0.25, Math.max(0, (now - e.shotAt) / 1000));
    e.body.update(e.state!.v, e.state!.body, e.state!.blood, paused ? 0 : real, real, still);
    e.canvas ??= this.sheet();
    e.px = this.side(e, dpr);
    e.angle = e.o.angle;
    if (!e.body.shoot(e.canvas, e.px, e.angle)) {
      this.close();
      return;
    }
    if (e.bornAt === Infinity) e.bornAt = now;
    e.shotAt = now;
    if (still) e.shown = JSON.stringify(e.state);
    e.stale = false;
    const cost = performance.now() - began;
    const rest = Math.max(REST_MS, cost / (cost > COSTLY_MS ? COSTLY_SHARE : SHARE), this.pace > LATE_MS ? this.pace * 4 : 0);
    this.freeAt = now + Math.min(LONGEST_REST_MS, rest);
    this.soonAt = now + Math.min(SOON_MS, rest);
  }

  private drop(id: number, e: Entry) {
    e.body?.dispose();
    this.cells.delete(id);
  }
}

const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export const closeup = new Closeup(
  () => import("../view3d/closeup.ts").then((m) => m.openClosePainter()),
  () => document.createElement("canvas"),
);
