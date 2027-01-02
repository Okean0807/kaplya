import type { Organism } from "../sim/world.ts";
import { lacks } from "../sim/world/surgery.ts";
import { MOVER, paintLive, REST, type LiveKind } from "./live-body.ts";

/**
 * Ready pictures of the living bodies. A crowd is copied from here instead of being painted: the same body with the same
 * volume, held in a few poses, so a full screen of cells looks like a sparse one. Nothing is read from World and nothing
 * is written to a cell.
 */

/** Room of a picture in the radii of the cell: behind it, before it, and to each side. */
export const ROOM: Record<LiveKind, readonly [number, number, number]> = {
  amoeba: [1.7, 1.7, 1.6], macrophage: [2.3, 2.3, 2.2], neutrophil: [1.45, 1.45, 1.4], platelet: [2.2, 2.2, 2.1], mast: [1.4, 1.4, 1.35], plasmocyte: [1.55, 1.4, 1.35], lymph: [1.3, 1.3, 1.3],
  ciliate: [1.7, 1.7, 1.25], grazer: [1.6, 1.6, 1.2], filterer: [1.6, 1.6, 1.2], whale: [1.85, 1.6, 1.4],
  swimmer: [2.75, 1.35, 1.05], hunter: [3.2, 1.55, 1.1], harpoon: [3.2, 2.6, 1], jelly: [1.95, 1.2, 1.15],
  rod: [2.75, 1.15, 0.85], glider: [2.3, 1.75, 1.8], armadillo: [2.6, 1.5, 1.15], alga: [1.25, 2.2, 1.7], ball: [1.2, 1.2, 1.2], archaeon: [2.3, 1.25, 1.2],
  diatom: [1.7, 1.7, 1], cleaner: [1.65, 1.65, 1.15], budding: [1.25, 1.75, 1.15], square: [1.45, 1.45, 1.45], spirillum: [1.95, 1.95, 0.75], leech: [1.35, 1.35, 1.2], chain: [1.85, 1.85, 0.85],
};
const UNIT = 12;
/** Radii in device pixels. A picture is never blown up by much. */
const SIZES = [8, 12, 18, 27, 40, 60] as const;
export const SPRITE_MAX_PX = 64;
const HUE_STEP = 12;
/** Pixels of all pictures together: 40 MB. */
const MOST_PIXELS = 10e6;
/** New pictures of one frame; until its own is ready a cell takes the nearest one. */
const NEW_PER_FRAME = 2;
const FORGET_MS = 1500;

const ROUND = new Set<LiveKind>(["amoeba", "macrophage", "neutrophil", "platelet", "mast", "plasmocyte", "lymph", "ball"]);
/** A round body is shown upright: its light always comes from above and there is no head to turn. */
export const upright = (kind: LiveKind) => ROUND.has(kind);
/** The others are lit anew for every eighth of a turn; a thin thread has no light side. */
const turnsOf = (kind: LiveKind) => (ROUND.has(kind) || kind === "spirillum" || kind === "leech" ? 1 : 8);

/** Poses in one round of movement, and how much beat the round takes. Arms go there and back. */
function roundOf(kind: LiveKind): readonly [number, number] {
  const mover = MOVER[kind];
  if (mover === "arms") return [12, 18.5];
  if (kind === "lymph") return [6, Math.PI * 10];
  if (kind === "leech") return [8, (Math.PI * 2) / 0.6];
  if (kind === "jelly") return [8, Math.PI * 4];
  if (kind === "alga") return [8, (Math.PI * 2) / 0.8];
  if (kind === "rod" || kind === "archaeon" || kind === "armadillo") return [8, (Math.PI * 2) / 1.15];
  if (mover === "glide" || mover === "none") return [4, Math.PI * 8];
  return [6, Math.PI * 2];
}

/** Number of the pose for a beat. */
export function poseOf(kind: LiveKind, beat: number): number {
  const [n, long] = roundOf(kind);
  const u = beat / long;
  if (MOVER[kind] !== "arms") return ((Math.floor(u * n) % n) + n) % n;
  const there = Math.abs((((u % 2) + 2) % 2) - 1);
  return Math.min(n - 1, Math.floor((1 - there) * n));
}
export const beatOf = (kind: LiveKind, pose: number) => ((pose + 0.5) * roundOf(kind)[1]) / roundOf(kind)[0];

type Pic = HTMLCanvasElement | undefined;
type Set8 = { pics: Pic[]; any: number; used: number; pixels: number };
export type SpriteCell = Pick<Organism, "id" | "radius" | "hue" | "dormant" | "form" | "lost">;

export class CellSprites {
  private sets = new Map<string, Set8>();
  private left = 0;
  private now = 0;
  private dpr = 0;
  pixels = 0;
  /** Pictures painted since the start. */
  made = 0;
  private readonly sheet: (w: number, h: number) => HTMLCanvasElement;

  constructor(sheet: (w: number, h: number) => HTMLCanvasElement = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h })) {
    this.sheet = sheet;
  }

  clear() {
    this.sets.clear();
    this.pixels = 0;
  }

  /** Once a frame. `dpr`: device pixels in one CSS pixel, which decides how thin a line may be. */
  begin(now: number, dpr: number) {
    if (dpr !== this.dpr) this.clear();
    this.dpr = dpr;
    this.now = now;
    this.left = NEW_PER_FRAME;
    if (this.pixels < MOST_PIXELS * 0.75) return;
    for (const [key, s] of this.sets) {
      if (now - s.used < FORGET_MS) continue;
      this.pixels -= s.pixels;
      this.sets.delete(key);
    }
  }

  /** Copies the body to the origin. `angle`: its turn on the screen, which the canvas does not have yet; `r`: radius in device pixels. */
  draw(g: CanvasRenderingContext2D, kind: LiveKind, o: SpriteCell, beat: number, angle: number, r: number) {
    const size = SIZES.find((s) => s >= r * 0.93) ?? SIZES[SIZES.length - 1]!;
    const hue = (Math.round(o.hue / HUE_STEP) * HUE_STEP + 360) % 360;
    const still = o.dormant || (o.lost !== undefined && lacks(o, "motor"));
    const bare = o.lost !== undefined && lacks(o, "core");
    const key = `${kind}|${o.form ?? ""}|${hue}|${size}|${still ? 1 : 0}${bare ? 1 : 0}`;
    const turns = turnsOf(kind);
    const poses = roundOf(kind)[0];
    let set = this.sets.get(key);
    if (!set) this.sets.set(key, (set = { pics: new Array<Pic>(turns * poses), any: -1, used: 0, pixels: 0 }));
    set.used = this.now;
    // cells of one kind do not move in step
    const pose = poseOf(kind, beat + o.id * 2.7);
    const turn = turns === 1 ? 0 : ((Math.round((angle / (Math.PI * 2)) * turns) % turns) + turns) % turns;
    const [back, front, side] = ROOM[kind];
    let pic = set.pics[turn * poses + pose];
    if (!pic && (set.any < 0 || (this.left > 0 && this.pixels < MOST_PIXELS))) {
      this.left--;
      this.made++;
      const k = size / UNIT;
      pic = this.sheet(Math.ceil((back + front) * size), Math.ceil(side * 2 * size));
      const c = pic.getContext("2d")!;
      c.setTransform(k, 0, 0, k, back * size, side * size);
      const body = { id: 0, radius: UNIT, hue, dormant: still, form: o.form, lost: bare ? o.lost : undefined };
      paintLive(c, kind, body, { ...REST, beat: beatOf(kind, pose), swim: still ? 0 : ROUND.has(kind) ? 0.15 : 0.7 }, this.dpr / k, (turn / turns) * Math.PI * 2, false);
      set.pics[turn * poses + pose] = pic;
      set.any = turn * poses + pose;
      set.pixels += pic.width * pic.height;
      this.pixels += pic.width * pic.height;
    }
    for (let i = 1; !pic && i < poses; i++) pic = set.pics[turn * poses + ((pose + i) % poses)];
    pic ??= set.pics[set.any]!;
    const u = o.radius;
    if (!ROUND.has(kind)) g.rotate(angle);
    g.drawImage(pic, -back * u, -side * u, (back + front) * u, side * 2 * u);
    if (!ROUND.has(kind)) g.rotate(-angle);
  }
}

/** One for the page. */
export const cellSprites = new CellSprites();

/** Cells that are painted line by line at most; all others on the screen are copied from their pictures. */
export const MOST_PAINTED = 56;
/** Of a crowd only these are painted: the cells that swallow or divide right now. */
export const MOST_BUSY = 18;
/** Is the screen a crowd? A number near the border does not switch back and forth. */
export const isCrowd = (seen: number, before: boolean) => seen > (before ? MOST_PAINTED * 0.8 : MOST_PAINTED);
