import type { Moment, MomentKind } from "./moments.ts";

export const SOUND_KEY = "kaplya-sound";

export type Tone = { from: number; to: number; seconds: number; gain: number; wave: OscillatorType };

/** Soft signals. Peak gains are far below speech level. */
export const TONES: Record<MomentKind, Tone> = {
  division: { from: 520, to: 780, seconds: 0.16, gain: 0.05, wave: "sine" },
  lysis: { from: 320, to: 90, seconds: 0.35, gain: 0.09, wave: "triangle" },
  phSpike: { from: 440, to: 622, seconds: 0.6, gain: 0.07, wave: "sine" },
  drying: { from: 260, to: 130, seconds: 1.1, gain: 0.07, wave: "sine" },
  bloom: { from: 392, to: 588, seconds: 0.9, gain: 0.06, wave: "sine" },
};

/** Real milliseconds between two signals of one kind, so that ×100 speed does not turn into noise. */
export const TONE_GAP_MS: Record<MomentKind, number> = { division: 450, lysis: 900, phSpike: 4000, drying: 8000, bloom: 8000 };

/** Pure: which signals may sound now. `last` is updated for those. */
export function tonesDue(moments: readonly Moment[], last: Map<MomentKind, number>, nowMs: number): MomentKind[] {
  const out: MomentKind[] = [];
  for (const m of moments) {
    if (nowMs - (last.get(m.kind) ?? Number.NEGATIVE_INFINITY) < TONE_GAP_MS[m.kind]) continue;
    last.set(m.kind, nowMs);
    out.push(m.kind);
  }
  return out;
}

/** Sound is off until the person turns it on. */
export function loadSoundOn(storage: Pick<Storage, "getItem">): boolean {
  try {
    return storage.getItem(SOUND_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveSoundOn(storage: Pick<Storage, "setItem">, on: boolean) {
  try {
    storage.setItem(SOUND_KEY, on ? "1" : "0");
  } catch {
    /* private mode */
  }
}

/** Looped brown noise from a fixed shift register: water hum without samples or random numbers. */
export function waterNoise(length: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(length);
  let reg = 0xace1;
  let y = 0;
  for (let i = 0; i < length; i++) {
    const bit = (reg ^ (reg >> 2) ^ (reg >> 3) ^ (reg >> 5)) & 1;
    reg = (reg >> 1) | (bit << 15);
    y = y * 0.985 + ((reg / 65535) * 2 - 1) * 0.06;
    out[i] = y;
  }
  // close the loop without a click
  const fade = Math.min(2000, length >> 2);
  for (let i = 0; i < fade; i++) out[length - fade + i] = out[length - fade + i]! * (1 - i / fade) + out[0]! * (i / fade);
  return out;
}

export class DropSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private last = new Map<MomentKind, number>();
  on = false;

  /** Must be called from a user gesture the first time: browsers keep audio suspended until then. */
  setOn(on: boolean) {
    this.on = on;
    if (on && !this.ctx) this.build();
    const { ctx, master } = this;
    if (!ctx || !master) return;
    if (on) void ctx.resume();
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.12);
    if (!on) window.setTimeout(() => !this.on && void ctx.suspend(), 600);
  }

  play(moments: readonly Moment[]) {
    const { ctx, master } = this;
    if (!this.on || !ctx || !master || ctx.state !== "running") return;
    for (const kind of tonesDue(moments, this.last, performance.now())) {
      const t = TONES[kind];
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = t.wave;
      osc.frequency.setValueAtTime(t.from, now);
      osc.frequency.exponentialRampToValueAtTime(t.to, now + t.seconds);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(t.gain, now + t.seconds * 0.15);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + t.seconds);
      osc.connect(gain).connect(master);
      osc.start(now);
      osc.stop(now + t.seconds + 0.05);
    }
  }

  dispose() {
    this.on = false;
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
  }

  private build() {
    if (typeof AudioContext === "undefined") return;
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
    buffer.copyToChannel(waterNoise(buffer.length), 0);
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const low = ctx.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 380;
    const bed = ctx.createGain();
    bed.gain.value = 0.12;
    noise.connect(low).connect(bed).connect(master);
    // slow swell of the hum
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const depth = ctx.createGain();
    depth.gain.value = 0.04;
    lfo.connect(depth).connect(bed.gain);
    noise.start();
    lfo.start();
    this.ctx = ctx;
    this.master = master;
  }
}
