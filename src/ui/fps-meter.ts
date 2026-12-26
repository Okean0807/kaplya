/** Work of the page in one frame, and the share of the asked speed that it gives. The graphics chip is not in it. */
export type Work = { step: number; draw: number; given: number };

/** Frames that both views have shown, for the small counter. Page time only. */
export class FpsMeter {
  private shown = 0;
  private since = -1;
  private still = false;
  fps: number | null = null;

  /** Call once a rendered frame. `still`: the drop stands, so there is nothing to count. */
  frame(now: number, still: boolean) {
    if (still !== this.still || this.since < 0 || now - this.since > 4000) {
      this.still = still;
      this.since = now;
      this.shown = 0;
      if (still) this.fps = null;
      return;
    }
    this.shown++;
  }

  private stepSum = 0;
  private steps = 0;
  private drawSum = 0;
  private draws = 0;
  private given = 1;

  /** Milliseconds that the model and the picture took of one frame; 0 when they did nothing. */
  work(stepMs: number, drawMs: number, given: number) {
    if (stepMs > 0) {
      this.stepSum += stepMs;
      this.steps++;
    }
    if (drawMs > 0) {
      this.drawSum += drawMs;
      this.draws++;
    }
    this.given = given;
  }

  /** Averages since the last call: of the frames with a step, and of the painted frames. */
  readWork(): Work {
    const work = { step: this.steps > 0 ? this.stepSum / this.steps : 0, draw: this.draws > 0 ? this.drawSum / this.draws : 0, given: this.given };
    this.stepSum = this.steps = this.drawSum = this.draws = 0;
    return work;
  }

  /** Average since the last reading, softened; null on a pause. */
  read(now: number): number | null {
    if (this.still) return null;
    const ms = now - this.since;
    if (this.since < 0 || ms < 250) return this.fps;
    const raw = (this.shown * 1000) / ms;
    this.since = now;
    this.shown = 0;
    this.fps = this.fps === null || Math.abs(raw - this.fps) > 15 ? raw : this.fps + (raw - this.fps) * 0.5;
    return this.fps;
  }
}

export const fpsMeter = new FpsMeter();

/** «312 · 60 FPS»; «пауза» in place of the frames while the drop stands. */
export const meterText = (cells: number, fps: number | null, still: boolean): string => `${cells} · ${still ? "пауза" : fps === null ? "…" : `${Math.round(fps)} FPS`}`;

const ms = (v: number) => (v < 9.95 ? v.toFixed(1) : v.toFixed(0)).replace(".", ",");

/** «мод: 9,4 мс · ренд: 3,1 мс»; with the real speed when the device cannot give the whole asked one. */
export const workText = (work: Work, speed: number): string =>
  `мод: ${ms(work.step)} мс · ренд: ${ms(work.draw)} мс${work.given < 0.85 ? ` · время ×${ms(Math.max(0.1, work.given * speed))}` : ""}`;

function spin(n: number): number {
  let a = 1;
  for (let i = 0; i < n; i++) a = (Math.imul(a, 48271) + i) | 0;
  return a;
}

/** A turn of an optimised loop takes about a nanosecond, without the optimiser of the browser more than ten. */
const SLOW_NS = 5;
const TURNS = 100_000;
let slowCode: boolean | null = null;
/**
 * Does the browser run JavaScript without its optimiser? Some phones switch it off for safety; a step of the model then
 * takes about eight times longer. Looked at once, about 20 ms at worst.
 */
export function codeIsSlow(timer: () => number = () => performance.now()): boolean {
  if (slowCode !== null) return slowCode;
  let best = Infinity;
  for (let k = 0; k < 8; k++) {
    const t = timer();
    spin(TURNS);
    best = Math.min(best, timer() - t);
  }
  return (slowCode = (best * 1e6) / TURNS > SLOW_NS);
}

const METER_KEY = "kaplya-meter";
const DETAIL_KEY = "kaplya-meter-detail";
/** The detailed counter is off until it is asked for. */
export function loadMeterDetail(): boolean {
  try {
    return window.localStorage.getItem(DETAIL_KEY) === "1";
  } catch {
    return false;
  }
}
export function saveMeterDetail(on: boolean) {
  try {
    window.localStorage.setItem(DETAIL_KEY, on ? "1" : "0");
  } catch {
    /* private mode: the choice lasts until the page is closed */
  }
}

export function loadMeter(): boolean {
  try {
    return window.localStorage.getItem(METER_KEY) !== "0";
  } catch {
    return true;
  }
}
export function saveMeter(on: boolean) {
  try {
    window.localStorage.setItem(METER_KEY, on ? "1" : "0");
  } catch {
    /* private mode: the choice lasts until the page is closed */
  }
}
