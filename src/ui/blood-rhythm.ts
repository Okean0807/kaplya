/**
 * The rhythm of the blood stream: a picture only. Two soft waves run from the middle of the drop; they move no cell
 * and nothing of the model reads them. Fever makes them come faster.
 */
import type { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";
import type { Rgb, Sprite } from "./drop-fx.ts";

export type RhythmId = "rest" | "adrenaline" | "stasis";
export const RHYTHMS: readonly { id: RhythmId; name: string; beats: number; alpha: number; tone: Rgb }[] = [
  { id: "rest", name: "Покой", beats: 0.55, alpha: 0.3, tone: [255, 190, 190] },
  { id: "adrenaline", name: "Адреналин", beats: 1.5, alpha: 0.45, tone: [255, 130, 110] },
  { id: "stasis", name: "Застой", beats: 0.2, alpha: 0.2, tone: [160, 186, 255] },
];

/** The most sprites of the rhythm in one frame. */
export const RHYTHM_SPRITES = 2;

/** Waves per second; fever up to one half faster. */
/** Said where the pictures are explained: in the test strip and, in «Наука», in the panel of the drop. */
export const PICTURE_NOTE = "Потеря метки на поверхности — настоящая часть модели. А пунктир вокруг таких клеток, волны пульса, сети нейтрофилов и гроздья антител — только рисунок: на расчёт они не влияют.";

export const beatsPerSecond = (id: RhythmId, fever: number) => RHYTHMS.find((r) => r.id === id)!.beats * (1 + 0.5 * Math.min(1, Math.max(0, fever)));

export const rhythm = { id: "rest" as RhythmId };

let phase = 0;
let seen = -1;

/** What the flat view breathes by: where the round of the rhythm is now, and the colour of the chosen one. */
export function pulseNow() {
  const r = RHYTHMS.find((x) => x.id === rhythm.id)!;
  return { phase, tone: r.tone, strength: r.alpha };
}

/** `now` stands while the drop stands. `still`: reduced motion, one quiet ring in place of the waves. */
export function rhythmSprites(w: World, now: number, still: boolean, radius: number, out: Sprite[]) {
  if (!w.blood) return;
  const r = RHYTHMS.find((x) => x.id === rhythm.id)!;
  const ring = (at: number, alpha: number) => out.push({ shape: "ring", x: CX, y: CY, size: radius * 2.1 * at, tone: r.tone, alpha, turn: 0, rim: null, lift: 0.3, pulse: true });
  if (still) {
    ring(0.7, r.alpha * 0.4);
    return;
  }
  // the phase is carried on, so that a change of the fever does not make the waves jump
  if (seen >= 0) phase = (phase + (Math.min(200, Math.max(0, now - seen)) / 1000) * beatsPerSecond(r.id, w.blood.clinic?.fever ?? 0)) % 1;
  seen = now;
  for (let i = 0; i < RHYTHM_SPRITES; i++) {
    const at = (phase + i / RHYTHM_SPRITES) % 1;
    ring(0.15 + 0.8 * at, r.alpha * Math.sin(at * Math.PI));
  }
}
