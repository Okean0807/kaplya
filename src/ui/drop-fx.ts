import { PINK, pinkOf } from "./lake.ts";
import { CX, CY } from "../sim/world/shared.ts";
import type { Organism, World } from "../sim/world.ts";
import { bloodSprites, MAX_BLOOD_SPRITES } from "./blood-fx.ts";
import { RHYTHM_SPRITES, rhythmSprites } from "./blood-rhythm.ts";
import { EnvLook } from "./drop-env.ts";

/**
 * Short pictures over the drop: a cloud where a flask was poured, ripples of rain, a shiver, signs over cells.
 * They belong to the screen, not to the model: nothing here writes to World, no random numbers are used, and
 * time is the clock of the page. The flat and the 3D view draw the same list of sprites.
 */
export type EmoteKind = "divide" | "infected" | "sick" | "sleep" | "hungry";
export type FxShape = "cloud" | "ring" | "hoop" | "bubble" | "crystal" | "swirl" | "ray" | EmoteKind | "air" | "plus" | "bolt" | BloodShape | FlowShape;
/** Dots and equations of «Потоки жизни», see `life-flows.ts`. */
export type FlowShape = "mote" | "tablet" | "shard" | "f-photo" | "f-clean" | "f-recycle" | "f-copper" | "f-slime" | "f-feed";
/** Things of the clinic in the blood, see `blood-fx.ts`. */
export type BloodShape = "antibody" | "fibrin" | "hypha" | "phage" | "spiky" | "worm" | "seedling" | "star" | "grain" | "escape" | "web";
export type Rgb = readonly [number, number, number];

export type Sprite = {
  shape: FxShape;
  x: number;
  y: number;
  /** Diameter, world units. */
  size: number;
  tone: Rgb;
  alpha: number;
  turn: number;
  /** Lies on the edge of the drop at this angle; a view with another outline puts it on its own edge. */
  rim: number | null;
  /** Height in the water for the 3D view, 0 on the glass and 1 at the surface; the flat view has no use for it. */
  lift?: number;
  /** Height above the glass when it belongs to a cell, µm. */
  zUm?: number;
  /** A number that stays with the thing from frame to frame: the flat view takes what differs from one to another from it. */
  seed?: number;
  /** A wave of the pulse of the blood: the flat view paints it as the breath of the plasma instead of a ring. */
  pulse?: true;
  /** A particle of the model: the 3D view puts it where a tap finds it. */
  thing?: true;
  /** Only for the flat view: the 3D view has a body of its own for it. */
  flat?: true;
};

export type SplashLook = "cloud" | "fizz" | "flash" | "seed" | "mutate" | "laser" | "burst" | "mist" | "freeze" | "pop" | "sonic";
/** Shown under a finger for as long as it is down. */
export type StreamLook = "whirl" | "pull" | "push" | "beam";
type Stream = { look: StreamLook; x: number; y: number; reach: number; from: number; seen: number };
const STREAM_FADE_MS = 420;
type Splash = { x: number; y: number; tone: Rgb; look: SplashLook; at: number; big: boolean };
export type Emote = { cell: number; kind: EmoteKind; at: number };

export const SPLASH_MS: Record<SplashLook, number> = { cloud: 2400, fizz: 2100, flash: 700, seed: 900, mutate: 1100, laser: 420, burst: 900, mist: 1900, freeze: 2400, pop: 600, sonic: 900 };
export const EMOTE_MS = 1700;
export const SHAKE_MS = 900;
export const RAIN_MS = 4200;
export const MAX_SPLASHES = 28;
export const MAX_EMOTES = 8;
const MAX_PLAY = 256;
const AIR_BUBBLES = 9;
/** The most sprites that one frame can ask for; the 3D layer keeps buffers of this size. */
export const MAX_SPRITES = MAX_PLAY + MAX_BLOOD_SPRITES + RHYTHM_SPRITES;

const WHITE: Rgb = [255, 255, 255];
/** `k` runs once around the colours in 0..1. */
const rainbow = (k: number): Rgb => {
  const part = (shift: number) => Math.round(150 + 105 * Math.cos((k + shift) * Math.PI * 2));
  return [part(0), part(0.667), part(0.333)];
};
/** Even spread without random numbers. */
const scatter = (i: number, salt: number) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export type Ambience = { warm: number; frost: number; night: number; sun: number; salt: number; rain: boolean; blood: boolean };

/** Under the microscope the sky is not shown. */
export const NO_WEATHER: Ambience = { warm: 0, frost: 0, night: 0, sun: 0, salt: 0, rain: false, blood: false };

const share = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)));

/** What the state of the drop should look like. Plasma keeps 37 °C and no light by design, so it has no weather but a fever (A058). */
export function ambienceOf(w: Pick<World, "temp" | "lightPower" | "salt" | "weather"> & { blood: { clinic?: { fever: number } } | null }): Ambience {
  if (w.blood) return { warm: share(w.blood.clinic?.fever ?? 0, 0.15, 1) * 0.85, frost: 0, night: 0, sun: 0, salt: 0, rain: false, blood: true };
  return {
    warm: share(w.temp, 1.12, 1.42),
    // in the weather of frost the water is still mild, but the cells already hide from it
    frost: Math.max(share(-w.temp, -0.85, -0.58), w.weather === "frost" || w.weather === "snow" ? 0.6 : 0),
    night: share(-w.lightPower, -0.62, -0.25),
    sun: share(w.lightPower, 1.04, 1.2),
    salt: share(w.salt, 0.3, 0.62),
    rain: w.weather === "rain",
    blood: false,
  };
}

export const MARK_TONE: Rgb = [255, 214, 92];
/** Sprites of one mark, and the most marks at once; the 3D layer keeps room for them. */
export const MARK_SPRITES = 3;
export const MAX_MARKS = 8;
/** Descendants of the favourites: one thin ring each. */
export const KIN_TONE: Rgb = [255, 238, 176];
export const MAX_KIN = 24;

export class DropFx {
  /** Signs over cells are only for the playful screen. */
  emotes: Emote[] = [];
  reduced = false;
  /** The drop stands: glints and rain stand with it, so that no frame has to be painted for them. */
  still = false;
  /** Acid, poison and oxygen of the drop, see `drop-env.ts`. */
  readonly env = new EnvLook();
  /** Favourites of the person: a soft gold ring and a star. Set by the app, never by the drop. */
  marks: ReadonlySet<number> = new Set();
  kin: ReadonlySet<number> = new Set();
  /** How much larger than life the flat view draws the bodies now. */
  bodyScale: () => number = () => 1;
  private markedAt = Number.NEGATIVE_INFINITY;
  private stoodAt = 0;
  private splashes: Splash[] = [];
  private stream: Stream | null = null;
  private shakeAt = Number.NEGATIVE_INFINITY;
  private rainAt = Number.NEGATIVE_INFINITY;
  private eased: Ambience = { warm: 0, frost: 0, night: 0, sun: 0, salt: 0, rain: false, blood: false };
  private easedAt = -1;

  splash(look: SplashLook, tone: Rgb, x: number, y: number, now: number, big: boolean) {
    if (this.splashes.length >= MAX_SPLASHES) this.splashes.shift();
    this.splashes.push({ x, y, tone, look, at: now, big });
  }

  /** Called on every frame while the finger is down; without calls the picture fades by itself. */
  flow(look: StreamLook, x: number, y: number, reach: number, now: number) {
    const s = this.stream;
    if (s && s.look === look && now - s.seen < STREAM_FADE_MS) {
      s.x = x;
      s.y = y;
      s.seen = now;
    } else this.stream = { look, x, y, reach, from: now, seen: now };
  }

  shake(now: number) {
    this.shakeAt = now;
  }

  rain(now: number) {
    this.rainAt = now;
  }

  emote(cell: number, kind: EmoteKind, now: number) {
    if (this.emotes.some((e) => e.cell === cell && now - e.at < EMOTE_MS)) return;
    if (this.emotes.length >= MAX_EMOTES) this.emotes.shift();
    this.emotes.push({ cell, kind, at: now });
  }

  /** A new set of favourites; a drop that stands is painted once more for it. */
  mark(ids: ReadonlySet<number>, now: number, kin: ReadonlySet<number> = new Set()) {
    const same = (a: ReadonlySet<number>, b: ReadonlySet<number>) => a.size === b.size && [...a].every((id) => b.has(id));
    if (same(ids, this.marks) && same(kin, this.kin)) return;
    this.marks = ids;
    this.kin = kin;
    this.markedAt = now;
  }

  /** Gold around the favourites for the flat view; the 3D view has its own places of the cells, see `drop-fx-layer.ts`. */
  private markSprites(world: World, place: (o: Organism) => { x: number; y: number }, now: number, out: Sprite[]) {
    const breath = this.reduced ? 0 : Math.sin(now * 0.0025);
    for (const id of this.kin) {
      const o = world.find(id);
      if (o && !o.dead) out.push({ ...place(o), shape: "hoop", size: Math.max(o.radius * this.bodyScale() * 2.9, 24), tone: KIN_TONE, alpha: 0.95, turn: 0, rim: null, flat: true });
    }
    for (const id of this.marks) {
      const o = world.find(id);
      if (!o || o.dead) continue;
      const { x, y } = place(o);
      const r = o.radius * this.bodyScale();
      const flat = { x, y, tone: MARK_TONE, turn: 0, rim: null, flat: true as const };
      out.push({ ...flat, shape: "cloud", size: r * (4.4 + 0.15 * breath), alpha: 0.42 });
      out.push({ ...flat, shape: "ring", size: r * (3.3 + 0.1 * breath), alpha: 0.95 });
      out.push({ ...flat, shape: "star", y: y - r * 1.5, size: Math.max(r * 0.9, 9), alpha: 1 });
    }
  }

  clear() {
    this.splashes = [];
    this.stream = null;
    this.emotes = [];
    this.shakeAt = this.rainAt = Number.NEGATIVE_INFINITY;
    this.easedAt = -1;
  }

  /** True while something that a person or the drop has just started is moving on the screen. */
  busy(now: number): boolean {
    return (this.stream !== null && now - this.stream.seen < STREAM_FADE_MS) || this.splashes.some((s) => now - s.at < SPLASH_MS[s.look]) || this.emotes.some((e) => now - e.at < EMOTE_MS) || now - this.shakeAt < SHAKE_MS * 1.6 || now - this.rainAt < RAIN_MS || now - this.markedAt < 300;
  }

  /** Follows the model softly, so that a switch does not blink. */
  ambience(w: Parameters<typeof ambienceOf>[0], now: number): Ambience {
    const goal = ambienceOf(w);
    const k = this.easedAt < 0 || this.reduced || goal.blood !== this.eased.blood ? 1 : 1 - Math.exp(-Math.min(200, Math.max(0, now - this.easedAt)) / 350);
    this.easedAt = now;
    const e = this.eased;
    const to = (a: number, b: number) => (Math.abs(b - a) < 0.004 ? b : a + (b - a) * k);
    this.eased = { warm: to(e.warm, goal.warm), frost: to(e.frost, goal.frost), night: to(e.night, goal.night), sun: to(e.sun, goal.sun), salt: to(e.salt, goal.salt), rain: goal.rain, blood: goal.blood };
    return this.eased;
  }

  /** Squash of the whole drop after a shake: width and height factors. */
  wobble(now: number): { sx: number; sy: number } | null {
    const t = (now - this.shakeAt) / SHAKE_MS;
    if (this.reduced || t < 0 || t >= 1) return null;
    const a = Math.sin(t * Math.PI * 6) * 0.055 * (1 - t) ** 2;
    return { sx: 1 + a, sy: 1 - a };
  }

  /** Emotes alive now, with their opacity and the way up they have gone, 0..1. */
  shownEmotes(now: number): { cell: number; kind: EmoteKind; alpha: number; rise: number; pop: number }[] {
    this.emotes = this.emotes.filter((e) => now - e.at < EMOTE_MS && now >= e.at);
    return this.emotes.map((e) => {
      const t = (now - e.at) / EMOTE_MS;
      const pop = this.reduced ? 1 : t < 0.18 ? 1 + 0.35 * Math.sin((t / 0.18) * Math.PI) : 1;
      return { cell: e.cell, kind: e.kind, alpha: Math.min(1, t / 0.08, (1 - t) / 0.3), rise: this.reduced ? 0.5 : t, pop };
    });
  }

  /** A shaft of light that stands in the water under a beam or a mutation; only the 3D view has a place for it. */
  shaft(now: number): { x: number; y: number; wide: number; tone: Rgb; alpha: number } | null {
    const s = this.stream;
    if (s?.look === "beam") {
      const alpha = Math.min(1, (now - s.from) / 160 + 0.25) * Math.max(0, 1 - (now - s.seen) / STREAM_FADE_MS);
      return alpha > 0 ? { x: s.x, y: s.y, wide: s.reach * 0.75, tone: rainbow(this.reduced ? 0 : ((now - s.from) / 1000) * 0.7), alpha } : null;
    }
    for (const e of this.splashes) {
      const t = (now - e.at) / SPLASH_MS[e.look];
      if (e.look === "mutate" && t >= 0 && t < 1) return { x: e.x, y: e.y, wide: e.big ? 34 : 20, tone: rainbow(t * 1.6), alpha: (1 - t) * Math.min(1, t * 12) };
    }
    return null;
  }

  /** Everything except the emotes. `radius` is the outline of the drop in world units. */
  /** `world` adds what the clinic has put into the blood; `seen` leaves out the threads that are off the screen. */
  sprites(amb: Ambience, now: number, radius: number, world?: World, place?: (o: Organism) => { x: number; y: number }, seen?: (x: number, y: number) => boolean): Sprite[] {
    const out: Sprite[] = [];
    if (!this.still) this.stoodAt = now;
    const calm = this.stoodAt;
    this.splashes = this.splashes.filter((s) => now - s.at < SPLASH_MS[s.look]);
    const pink = world ? pinkOf(world) : 0;
    if (pink > 0.01) out.push({ shape: "cloud", x: CX, y: CY, size: radius * 2.4, tone: PINK, alpha: pink, turn: 0, rim: null });
    for (const s of this.splashes) this.splashSprites(s, now, out);
    if (this.stream) this.streamSprites(this.stream, now, out);
    if (!this.reduced && (amb.rain || now - this.rainAt < RAIN_MS)) this.ripples(now - this.rainAt < RAIN_MS ? now : calm, radius, out);
    if (now - this.shakeAt < SHAKE_MS * 1.6 && !this.reduced) this.swirls(now, radius, out);
    if (this.env.air > 0.02 && !this.reduced) this.airSprites(calm, radius, out);
    const rime = Math.max(amb.salt, amb.frost);
    if (rime > 0.02) {
      const cold = amb.frost > amb.salt;
      const count = 46;
      for (let i = 0; i < count; i++) {
        const rim = ((i + scatter(i, 1) * 0.8) / count) * Math.PI * 2;
        const glint = this.reduced ? 0.8 : 0.7 + 0.3 * Math.sin(calm * 0.002 + i * 1.7);
        // salt grows crystal by crystal, frost comes all along the edge
        const grown = cold ? 1 : Math.min(1, Math.max(0, (rime * 1.15 - scatter(i, 20)) * 6));
        if (grown <= 0) continue;
        const inward = 0.975 - scatter(i, 2) * (cold ? 0.045 : 0.03 + 0.07 * rime);
        out.push({
          shape: "crystal",
          x: CX + Math.cos(rim) * radius * inward,
          y: CY + Math.sin(rim) * radius * inward,
          size: ((cold ? 24 : 15 + 7 * rime) + scatter(i, 3) * 18) * (0.5 + 0.5 * grown),
          tone: cold ? [190, 232, 255] : [255, 252, 240],
          alpha: (cold ? Math.min(1, rime * 1.3) : grown) * glint * 0.95,
          turn: scatter(i, 4) * Math.PI,
          rim,
        });
      }
    }
    if (world && place && this.marks.size + this.kin.size > 0) this.markSprites(world, place, calm, out);
    const play = out.length > MAX_PLAY ? out.slice(out.length - MAX_PLAY) : out;
    if (!world?.blood) return play;
    // the clinic lies under the splashes of the finger
    const all: Sprite[] = [];
    rhythmSprites(world, calm, this.reduced, radius, all);
    bloodSprites(world, calm, all, place, this.reduced, seen);
    return all.concat(play);
  }

  private splashSprites(s: Splash, now: number, out: Sprite[]) {
    const t = Math.max(0, (now - s.at) / SPLASH_MS[s.look]);
    const grow = this.reduced ? 0.8 : 1 - (1 - t) ** 3;
    const fade = Math.min(1, t / 0.06) * (1 - t) ** 1.1;
    const size = s.big ? 1 : 0.6;
    const at = (shape: FxShape, dx: number, dy: number, d: number, tone: Rgb, alpha: number, turn = 0, lift?: number) => out.push({ shape, x: s.x + dx, y: s.y + dy, size: d * size, tone, alpha, turn, rim: null, lift });
    if (s.look === "flash") {
      at("ray", 0, 0, 110 + 130 * grow, s.tone, fade, t);
      return;
    }
    if (s.look === "seed") {
      at("ring", 0, 0, 24 + 90 * grow, s.tone, fade);
      return;
    }
    if (s.look === "mutate") {
      // the colours of a rainbow run one after another
      for (let i = 0; i < 3; i++) at("ray", 0, 0, (46 + 66 * grow) * (1 - i * 0.2), rainbow(t * 1.6 + i / 3), fade * 0.8, t * 3 + i);
      at("ring", 0, 0, 30 + 70 * grow, rainbow(t + 0.5), fade);
      return;
    }
    if (s.look === "laser" || s.look === "burst") {
      const k = this.reduced ? 0.5 : t;
      at("bolt", 0, 0, 150 * (1 - 0.5 * k), s.look === "laser" ? [255, 92, 92] : [255, 214, 120], (1 - t) ** 0.7, -0.6);
      at("ray", 0, 0, 60 + 50 * grow, WHITE, (1 - t) ** 1.6);
      at("ring", 0, 0, 20 + (s.look === "laser" ? 60 : 110) * grow, s.tone, fade);
      if (s.look === "burst")
        for (let i = 0; i < 8; i++) {
          const a = i * 2.4;
          const far = (18 + 46 * scatter(i, 11)) * grow;
          at("bubble", Math.cos(a) * far, Math.sin(a) * far, 8 + 9 * scatter(i, 12), s.tone, (1 - t) * 0.95);
        }
      return;
    }
    if (s.look === "sonic") {
      // waves of sound run out one after another
      for (let i = 0; i < 4; i++) {
        const k = this.reduced ? 0.25 + i * 0.22 : (t * 1.5 + i * 0.25) % 1;
        at("ring", 0, 0, 24 + 150 * k, i % 2 === 0 ? WHITE : s.tone, (1 - t) * (1 - k) * 1.1);
      }
      return;
    }
    if (s.look === "pop") {
      at("ring", 0, 0, 92 + 50 * grow, WHITE, fade);
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7;
        at("bubble", Math.cos(a) * (40 + 26 * grow), Math.sin(a) * (40 + 26 * grow), 12 * (1 - t) + 4, WHITE, 1 - t);
      }
      return;
    }
    const turn = scatter(s.at % 997, 5) * Math.PI * 2;
    if (s.look === "mist" || s.look === "freeze") {
      at("cloud", 0, 0, 120 + 70 * grow, s.tone, fade, turn);
      for (let i = 0; i < 6; i++) {
        const a = turn + i * 2.4;
        const far = 16 + 50 * scatter(i, 13);
        const rise = s.look === "mist" && !this.reduced ? -30 * t : 0;
        at(s.look === "mist" ? "plus" : "crystal", Math.cos(a) * far, Math.sin(a) * far + rise, 15 + 12 * scatter(i, 14), s.look === "mist" ? [226, 255, 214] : [226, 246, 255], Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.95, s.look === "mist" ? 0 : a);
      }
      return;
    }
    // poured from above, the cloud sinks and spreads
    at("cloud", 0, 0, 90 + 190 * grow, s.tone, fade, turn, 1 - 0.65 * grow);
    if (!s.big) return;
    at("ring", 0, 0, 40 + 210 * grow, s.tone, fade * 0.6);
    if (s.look === "cloud") {
      for (let i = 0; i < 3; i++) {
        const a = turn + i * 2.1;
        at("cloud", Math.cos(a) * 44 * grow, Math.sin(a) * 44 * grow, 40 + 70 * grow, s.tone, fade * 0.7, a, 1 - 0.3 * i * grow);
      }
      return;
    }
    for (let i = 0; i < 9; i++) {
      const a = turn + i * 2.4;
      const life = (t * 1.6 + scatter(i, 6)) % 1;
      const far = (14 + 62 * scatter(i, 7)) * (0.5 + life * 0.6);
      at("bubble", Math.cos(a) * far, Math.sin(a) * far - (this.reduced ? 0 : life * 26), 9 + 13 * scatter(i, 8), WHITE, Math.sin(life * Math.PI) * (1 - t) * 0.95, 0, 0.08 + 0.92 * life);
    }
  }

  private streamSprites(s: Stream, now: number, out: Sprite[]) {
    const left = (now - s.seen) / STREAM_FADE_MS;
    if (left >= 1) {
      this.stream = null;
      return;
    }
    const alpha = Math.min(1, (now - s.from) / 160 + 0.25) * (1 - left);
    const time = this.reduced ? 0 : (now - s.from) / 1000;
    const put = (shape: FxShape, dx: number, dy: number, size: number, tone: Rgb, a: number, turn = 0, lift?: number) => out.push({ shape, x: s.x + dx, y: s.y + dy, size, tone, alpha: a * alpha, turn, rim: null, lift });
    if (s.look === "whirl") {
      put("cloud", 0, 0, s.reach * 2.1, [120, 214, 255], 0.55);
      for (let i = 0; i < 5; i++) put("swirl", 0, 0, s.reach * 2 * (0.24 + i * 0.185), i % 2 === 0 ? [214, 246, 255] : [126, 220, 255], 0.95 - i * 0.1, time * (7.5 - i * 1.1) + i * 1.3, 0.1 + i * 0.22);
      // drops of air are drawn into the middle
      for (let i = 0; i < 12; i++) {
        const life = (time * 0.55 + scatter(i, 15)) % 1;
        const far = s.reach * 0.92 * (1 - life);
        const a = scatter(i, 16) * Math.PI * 2 + time * 2.2 + life * 5;
        put("bubble", Math.cos(a) * far, Math.sin(a) * far, 7 + 8 * scatter(i, 17), WHITE, Math.sin(life * Math.PI) * 0.9, 0, 1 - 0.9 * life);
      }
      return;
    }
    if (s.look === "beam") {
      put("cloud", 0, 0, s.reach * 3.4, rainbow(time * 0.7), 0.6);
      for (let i = 0; i < 3; i++) put("ray", 0, 0, s.reach * (2.7 - i * 0.55), rainbow(time * 0.9 + i / 3), 0.6, time * (1.2 - i * 0.9));
      put("ring", 0, 0, s.reach * 2.1, rainbow(time * 0.7 + 0.5), 0.95);
      return;
    }
    const tone: Rgb = s.look === "pull" ? [255, 226, 122] : [255, 142, 199];
    for (let i = 0; i < 4; i++) {
      const life = (time * 1.1 + i / 4) % 1;
      const wide = s.look === "pull" ? 1 - life : life;
      put("ring", 0, 0, s.reach * 2 * (0.08 + 0.9 * wide), tone, Math.sin(life * Math.PI) * 0.9);
    }
    put("cloud", 0, 0, s.reach * (s.look === "pull" ? 0.7 : 1.1), tone, 0.35);
  }

  /** A few bubbles rise now and then in a water rich in oxygen. */
  private airSprites(now: number, radius: number, out: Sprite[]) {
    const count = Math.ceil(this.env.air * AIR_BUBBLES);
    for (let i = 0; i < count; i++) {
      const every = 9000 + 5000 * scatter(i, 21);
      const run = now / every + scatter(i, 22);
      const n = Math.floor(run) % 4093;
      // each one is in sight for less than half of its time
      const t = (run - Math.floor(run)) / 0.45;
      if (t >= 1) continue;
      const a = scatter(n, 23 + i) * Math.PI * 2;
      const r = Math.sqrt(scatter(n, 41 + i)) * radius * 0.72;
      out.push({ shape: "bubble", x: CX + Math.cos(a) * r + Math.sin(t * 9 + i) * 3, y: CY + Math.sin(a) * r - 46 * t, size: 9 + 9 * scatter(n, 60 + i), tone: WHITE, alpha: Math.sin(t * Math.PI) * 0.6 * Math.min(1, this.env.air * 3), turn: 0, rim: null, lift: 0.06 + 0.9 * t });
    }
  }

  private ripples(now: number, radius: number, out: Sprite[]) {
    const every = 340;
    for (let i = 0; i < 6; i++) {
      const n = Math.floor(now / every) - i;
      const t = (now - n * every) / (every * 6);
      const a = scatter(n % 4093, 9) * Math.PI * 2;
      const r = Math.sqrt(scatter(n % 4093, 10)) * radius * 0.82;
      const x = CX + Math.cos(a) * r;
      const y = CY + Math.sin(a) * r;
      for (const lag of [0, 0.22]) {
        const k = t - lag;
        if (k > 0) out.push({ shape: "ring", x, y, size: 14 + 150 * k, tone: [205, 238, 255], alpha: (1 - t) * 0.75, turn: 0, rim: null });
      }
    }
  }

  private swirls(now: number, radius: number, out: Sprite[]) {
    const t = (now - this.shakeAt) / (SHAKE_MS * 1.6);
    for (let i = 0; i < 5; i++) {
      const d = 0.35 + i * 0.32;
      out.push({ shape: "swirl", x: CX, y: CY, size: radius * d, tone: [214, 246, 255], alpha: Math.sin(Math.min(1, t * 1.1) * Math.PI) * 0.5, turn: i * 1.9 + t * (7 - i * 0.7), rim: null });
    }
  }
}

/** One for the page: both views and the interface use it. */
export const dropFx = new DropFx();
