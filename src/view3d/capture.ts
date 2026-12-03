/**
 * Photo and clip capture. The WebGL canvas is drawn onto an ordinary 2D canvas right after each render
 * (so the picture does not depend on preserveDrawingBuffer), with the microscope colour filter applied.
 */
export const CLIP_MIN_S = 5;
export const CLIP_MAX_S = 15;

export function clampClipSeconds(s: number): number {
  return Math.min(CLIP_MAX_S, Math.max(CLIP_MIN_S, s));
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function clipMimeType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]) if (MediaRecorder.isTypeSupported(t)) return t;
  return null;
}

export class Capture {
  private buf: HTMLCanvasElement | null = null;
  private wantPhoto = false;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private stopAt = 0;
  private startedAt = 0;
  private stamp = "";
  /** Seconds recorded so far, or 0 when not recording. */
  elapsed = 0;
  recording = false;

  private readonly source: HTMLCanvasElement;

  constructor(source: HTMLCanvasElement) {
    this.source = source;
  }

  photo() {
    this.wantPhoto = true;
  }

  startClip(seconds: number, now: number): boolean {
    const type = clipMimeType();
    if (!type || this.recording) return false;
    this.ensure();
    const stream = this.buf!.captureStream(30);
    this.chunks = [];
    this.rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 4_000_000 });
    this.rec.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.rec.onstop = () => {
      if (this.chunks.length) download(new Blob(this.chunks, { type: "video/webm" }), `kaplya-${this.stamp}.webm`);
      this.chunks = [];
    };
    this.stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    this.rec.start(250);
    this.startedAt = now;
    this.stopAt = now + clampClipSeconds(seconds);
    this.recording = true;
    return true;
  }

  stopClip() {
    if (this.rec && this.rec.state !== "inactive") this.rec.stop();
    this.rec = null;
    this.recording = false;
    this.elapsed = 0;
  }

  private ensure() {
    if (!this.buf) this.buf = document.createElement("canvas");
    if (this.buf.width !== this.source.width || this.buf.height !== this.source.height) {
      this.buf.width = this.source.width;
      this.buf.height = this.source.height;
    }
  }

  /** Call right after the scene has been rendered. `filter` is the CSS filter in effect on the canvas. */
  afterRender(now: number, filter: string) {
    if (!this.wantPhoto && !this.recording) return;
    this.ensure();
    const ctx = this.buf!.getContext("2d")!;
    ctx.filter = filter === "none" ? "none" : filter;
    ctx.drawImage(this.source, 0, 0);
    if (this.wantPhoto) {
      this.wantPhoto = false;
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      this.buf!.toBlob((b) => {
        if (b) download(b, `kaplya-${stamp}.png`);
      }, "image/png");
    }
    if (this.recording) {
      this.elapsed = now - this.startedAt;
      if (now >= this.stopAt) this.stopClip();
    }
  }

  dispose() {
    this.stopClip();
    this.buf = null;
  }
}
