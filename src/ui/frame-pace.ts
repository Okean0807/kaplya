/**
 * Rhythm of the flat picture. Fast screens ask for 90–144 frames a second; the drop needs 60. In a crowd the model is
 * stepped on every second or third frame with the time of all of them, and the picture moves the cells on between the
 * steps. The laws and the length of time are the same, only the step is longer (never above the usual quantum).
 */
export const FRAME_MS = 1000 / 60;
/** A frame that comes a little early is taken, so that a 60 Hz screen never skips one. */
const EARLY_MS = 4;
/** With nothing happening the picture is still painted this often, in case something was missed. */
export const IDLE_MS = 500;
/** How long the picture goes on after the last change: the cells glide to their places. */
export const SETTLE_MS = 450;

export class FramePace {
  private due = Number.NEGATIVE_INFINITY;

  /** Is it time for the next frame? */
  ready(now: number): boolean {
    if (now < this.due - EARLY_MS) return false;
    // after a pause of the page the rhythm starts anew instead of catching up
    this.due = now - this.due > FRAME_MS * 3 ? now + FRAME_MS : this.due + FRAME_MS;
    return true;
  }
}

/** Frames of one model step. A crowd that grows and shrinks around a border does not switch back and forth. */
export function crowdStride(count: number, before: number): number {
  const at = (border: number, stride: number) => count > (before >= stride ? border * 0.9 : border);
  return at(300, 3) ? 3 : at(150, 2) ? 2 : 1;
}

/** Decides whether a still drop needs a new frame. `key` holds everything that the picture shows. */
export class StillWatch {
  private key = "";
  private changedAt = Number.NEGATIVE_INFINITY;
  private paintedAt = Number.NEGATIVE_INFINITY;

  needs(key: string, now: number, busy: boolean): boolean {
    if (busy || key !== this.key) this.changedAt = now;
    this.key = key;
    const paint = now - this.changedAt < SETTLE_MS || now - this.paintedAt >= IDLE_MS;
    if (paint) this.paintedAt = now;
    return paint;
  }
}
