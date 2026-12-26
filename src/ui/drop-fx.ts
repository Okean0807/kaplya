import { CX, CY } from "../sim/world/shared.ts";
import type { World } from "../sim/world.ts";

/**
 * Short pictures over the drop: a cloud where a flask was poured, ripples of rain, a shiver, signs over cells.
 * They belong to the screen, not to the model: nothing here writes to World, no random numbers are used, and
 * time is the clock of the page. The flat and the 3D view draw the same list of sprites.
 */
export type EmoteKind = "divide" | "infected" | "sick" | "sleep" | "hungry";
export type FxShape = "cloud" | "ring" | "bubble" | "crystal" | "swirl" | "ray" | EmoteKind;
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
};

export type SplashLook = "cloud" | "fizz" | "flash" | "seed";
type Splash = { x: number; y: number; tone: Rgb; look: SplashLook; at: number; big: boolean };
export type Emote = { cell: number; kind: EmoteKind; at: number };

export const SPLASH_MS: Record<SplashLook, number> = { cloud: 2400, fizz: 2100, flash: 700, seed: 900 };
export const EMOTE_MS = 1700;
export const SHAKE_MS = 900;
export const RAIN_MS = 4200;
export const MAX_SPLASHES = 28;
export const MAX_EMOTES = 8;
/** The most sprites that one frame can ask for; the 3D layer keeps buffers of this size. */
export const MAX_SPRITES = 256;

const WHITE: Rgb = [255, 255, 255];
/** Even spread without random numbers. */
const scatter = (i: number, salt: number) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export type Ambience = { warm: number; frost: number; night: number; sun: number; salt: number; rain: boolean; blood: boolean };

const share = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)));

/** What the state of the drop should look like. Plasma keeps 37 °C and no light by design, so it has no weather. */
export function ambienceOf(w: Pick<World, "temp" | "lightPower" | "salt" | "weather"> & { blood: object | null }): Ambience {
  if (w.blood) return { warm: 0, frost: 0, night: 0, sun: 0, salt: 0, rain: false, blood: true };
  return {
    warm: share(w.temp, 1.12, 1.42),
    frost: share(-w.temp, -0.85, -0.58),
    night: share(-w.lightPower, -0.62, -0.25),
    sun: share(w.lightPower, 1.04, 1.2),
    salt: share(w.salt, 0.3, 0.55),
    rain: w.weather === "rain",
    blood: false,
  };
}

export class DropFx {
  /** Signs over cells are only for the playful screen. */
  emotes: Emote[] = [];
  reduced = false;
  /** The drop stands: glints and rain stand with it, so that no frame has to be painted for them. */
  still = false;
  private stoodAt = 0;
  private splashes: Splash[] = [];
  private shakeAt = Number.NEGATIVE_INFINITY;
  private rainAt = Number.NEGATIVE_INFINITY;
  private eased: Ambience = { warm: 0, frost: 0, night: 0, sun: 0, salt: 0, rain: false, blood: false };
  private easedAt = -1;

  splash(look: SplashLook, tone: Rgb, x: number, y: number, now: number, big: boolean) {
    if (this.splashes.length >= MAX_SPLASHES) this.splashes.shift();
    this.splashes.push({ x, y, tone, look, at: now, big });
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

  clear() {
    this.splashes = [];
    this.emotes = [];
    this.shakeAt = this.rainAt = Number.NEGATIVE_INFINITY;
    this.easedAt = -1;
  }

  /** True while something that a person or the drop has just started is moving on the screen. */
  busy(now: number): boolean {
    return this.splashes.some((s) => now - s.at < SPLASH_MS[s.look]) || this.emotes.some((e) => now - e.at < EMOTE_MS) || now - this.shakeAt < SHAKE_MS * 1.6 || now - this.rainAt < RAIN_MS;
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

  /** Everything except the emotes. `radius` is the outline of the drop in world units. */
  sprites(amb: Ambience, now: number, radius: number): Sprite[] {
    const out: Sprite[] = [];
    if (!this.still) this.stoodAt = now;
    const calm = this.stoodAt;
    this.splashes = this.splashes.filter((s) => now - s.at < SPLASH_MS[s.look]);
    for (const s of this.splashes) this.splashSprites(s, now, out);
    if (!this.reduced && (amb.rain || now - this.rainAt < RAIN_MS)) this.ripples(now - this.rainAt < RAIN_MS ? now : calm, radius, out);
    if (now - this.shakeAt < SHAKE_MS * 1.6 && !this.reduced) this.swirls(now, radius, out);
    const rime = Math.max(amb.salt, amb.frost);
    if (rime > 0.02) {
      const cold = amb.frost > amb.salt;
      const count = 46;
      for (let i = 0; i < count; i++) {
        const rim = ((i + scatter(i, 1) * 0.8) / count) * Math.PI * 2;
        const glint = this.reduced ? 0.8 : 0.7 + 0.3 * Math.sin(calm * 0.002 + i * 1.7);
        const inward = 0.975 - scatter(i, 2) * 0.045;
        out.push({
          shape: "crystal",
          x: CX + Math.cos(rim) * radius * inward,
          y: CY + Math.sin(rim) * radius * inward,
          size: (cold ? 24 : 17) + scatter(i, 3) * 18,
          tone: cold ? [190, 232, 255] : [255, 252, 240],
          alpha: Math.min(1, rime * 1.3) * glint * 0.95,
          turn: scatter(i, 4) * Math.PI,
          rim,
        });
      }
    }
    return out.length > MAX_SPRITES ? out.slice(out.length - MAX_SPRITES) : out;
  }

  private splashSprites(s: Splash, now: number, out: Sprite[]) {
    const t = Math.max(0, (now - s.at) / SPLASH_MS[s.look]);
    const grow = this.reduced ? 0.8 : 1 - (1 - t) ** 3;
    const fade = Math.min(1, t / 0.06) * (1 - t) ** 1.1;
    const size = s.big ? 1 : 0.6;
    const at = (shape: FxShape, dx: number, dy: number, d: number, tone: Rgb, alpha: number, turn = 0) => out.push({ shape, x: s.x + dx, y: s.y + dy, size: d * size, tone, alpha, turn, rim: null });
    if (s.look === "flash") {
      at("ray", 0, 0, 110 + 130 * grow, s.tone, fade, t);
      return;
    }
    if (s.look === "seed") {
      at("ring", 0, 0, 24 + 90 * grow, s.tone, fade);
      return;
    }
    const turn = scatter(s.at % 997, 5) * Math.PI * 2;
    at("cloud", 0, 0, 90 + 190 * grow, s.tone, fade, turn);
    if (!s.big) return;
    at("ring", 0, 0, 40 + 210 * grow, s.tone, fade * 0.6);
    if (s.look === "cloud") {
      for (let i = 0; i < 3; i++) {
        const a = turn + i * 2.1;
        at("cloud", Math.cos(a) * 44 * grow, Math.sin(a) * 44 * grow, 40 + 70 * grow, s.tone, fade * 0.7, a);
      }
      return;
    }
    for (let i = 0; i < 9; i++) {
      const a = turn + i * 2.4;
      const life = (t * 1.6 + scatter(i, 6)) % 1;
      const far = (14 + 62 * scatter(i, 7)) * (0.5 + life * 0.6);
      at("bubble", Math.cos(a) * far, Math.sin(a) * far - (this.reduced ? 0 : life * 26), 9 + 13 * scatter(i, 8), WHITE, Math.sin(life * Math.PI) * (1 - t) * 0.95);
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
