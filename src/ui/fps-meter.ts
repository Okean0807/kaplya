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

const METER_KEY = "kaplya-meter";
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
