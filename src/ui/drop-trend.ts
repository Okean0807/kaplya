/**
 * Where the scales of the drop are going: an arrow for each of them. The speed is per second of the model, so ×1, ×5 and ×20 show
 * the same arrow for the same change. Reads the clock and the identity of the drop only; nothing is written to the world.
 */
import type { World } from "../sim/world.ts";
import type { Factor, FactorId } from "./drop-env.ts";

export type Trend = {
  /** Down, still, up, by the name of the scale: «Кислотность» goes up when the pH goes down. */
  dir: -1 | 0 | 1;
  fast: boolean;
  /** Towards the green zone or safely inside it; away from it; away and fast. */
  tone: "calm" | "warn" | "alarm";
};
export type Trends = Partial<Record<FactorId, Trend>>;

export const STILL: Trend = { dir: 0, fast: false, tone: "calm" };

/** Seconds of the model that one slope is taken over, and the least of them that says anything. */
const WINDOW = 4;
const ENOUGH = 0.6;
/** Between two looks the clock of the same drop never goes this far: another save was opened. */
const JUMP = 15;
/** Shares of the scale per second of the model. An arrow goes out later than it lights up, so it does not blink. */
const SLOW = { on: 0.004, off: 0.0025 } as const;
const FAST = { on: 0.02, off: 0.014 } as const;
/** So many looks in a row at a clock that stands: the drop is held, though nobody pressed the pause. */
const HELD_LOOKS = 3;

type Sample = { t: number; v: number };

/** Slope of the straight line through the samples. */
function slopeOf(xs: readonly Sample[]): number {
  let mt = 0;
  let mv = 0;
  for (const s of xs) {
    mt += s.t / xs.length;
    mv += s.v / xs.length;
  }
  let a = 0;
  let b = 0;
  for (const s of xs) {
    a += (s.t - mt) * (s.v - mv);
    b += (s.t - mt) ** 2;
  }
  return b > 0 ? a / b : 0;
}

function toneOf(f: Factor, dir: number, fast: boolean): Trend["tone"] {
  if (dir === 0) return "calm";
  if (f.side !== 0) return dir !== f.side ? "calm" : fast ? "alarm" : "warn";
  // inside the green zone only a quick run to an edge that has trouble behind it is worth a colour
  const edge = dir > 0 ? f.band[1] < 1 : f.band[0] > 0;
  return fast && edge ? "warn" : "calm";
}

/** What `feed` asks of a world. */
export type Clock = Pick<World, "time" | "paused" | "chemicals" | "blood">;

export class TrendBook {
  private readonly past = new Map<FactorId, Sample[]>();
  private readonly shown = new Map<FactorId, { dir: -1 | 0 | 1; fast: boolean }>();
  /** Every way to another drop makes new chemistry (`World.genesis`), also in the same World. */
  private drop: object | null = null;
  private plasma: object | null = null;
  private time = 0;
  private still = 0;

  reset() {
    this.past.clear();
    this.shown.clear();
    this.still = 0;
  }

  feed(w: Clock, factors: readonly Factor[]): Trends {
    if (this.drop !== w.chemicals || this.plasma !== w.blood || w.time < this.time || w.time - this.time > JUMP) this.reset();
    this.still = this.past.size > 0 && w.time === this.time ? this.still + 1 : 0;
    this.drop = w.chemicals;
    this.plasma = w.blood;
    this.time = w.time;
    const calm = w.paused || this.still >= HELD_LOOKS;
    const out: Trends = {};
    for (const f of factors) {
      const now = this.read(f, w.time);
      out[f.id] = calm || now.dir === 0 ? STILL : { dir: f.id === "ph" ? (now.dir > 0 ? -1 : 1) : now.dir, fast: now.fast, tone: toneOf(f, now.dir, now.fast) };
    }
    return out;
  }

  private read(f: Factor, t: number): { dir: -1 | 0 | 1; fast: boolean } {
    let xs = this.past.get(f.id);
    if (!xs) this.past.set(f.id, (xs = []));
    const last = xs[xs.length - 1];
    if (last?.t === t) last.v = f.level;
    else xs.push({ t, v: f.level });
    while (xs.length > 2 && xs[1]!.t <= t - WINDOW) xs.shift();
    const before = this.shown.get(f.id) ?? STILL;
    if (xs.length < 3 || t - xs[0]!.t < ENOUGH) return STILL;
    const v = slopeOf(xs);
    const dir = v > 0 ? 1 : -1;
    const same = before.dir === dir;
    const speed = Math.abs(v);
    const next = speed < (same ? SLOW.off : SLOW.on) ? { dir: 0 as const, fast: false } : { dir: dir as -1 | 1, fast: speed >= (same && before.fast ? FAST.off : FAST.on) };
    this.shown.set(f.id, next);
    return next;
  }
}

export const trendMark = (t: Trend): string => (t.dir === 0 ? "·" : (t.dir > 0 ? "↑" : "↓").repeat(t.fast ? 2 : 1));
export function trendWord(t: Trend): string {
  if (t.dir === 0) return "без перемен";
  if (t.dir > 0) return t.fast ? "быстро растёт" : "медленно растёт";
  return t.fast ? "быстро падает" : "медленно падает";
}
/** Changes only when the person would see another arrow. */
export const trendKey = (trends: Trends): string => Object.values(trends).map((t) => `${trendMark(t)}${t.tone}`).join("|");
