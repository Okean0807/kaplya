import type { Moment, MomentKind } from "./moments.ts";

export const SOUND_KEY = "kaplya-sound";

export type Tone = { from: number; to: number; seconds: number; gain: number; wave: OscillatorType };

/** Soft signals. Peak gains are far below speech level. */
export const TONES: Record<MomentKind, Tone> = {
  division: { from: 560, to: 250, seconds: 0.1, gain: 0.06, wave: "sine" },
  lysis: { from: 320, to: 90, seconds: 0.35, gain: 0.09, wave: "triangle" },
  phSpike: { from: 440, to: 622, seconds: 0.6, gain: 0.07, wave: "sine" },
  drying: { from: 260, to: 130, seconds: 1.1, gain: 0.07, wave: "sine" },
  bloom: { from: 392, to: 588, seconds: 0.9, gain: 0.06, wave: "sine" },
};

/** Real milliseconds between two signals of one kind, so that ×100 speed does not turn into noise. */
export const TONE_GAP_MS: Record<MomentKind, number> = { division: 450, lysis: 900, phSpike: 4000, drying: 8000, bloom: 8000 };

/** Answers to the hand: a drop from the pipette, a fizzing flask, a bubble of the dock, a shaken drop. */
export type Cue = "drip" | "fizz" | "pop" | "click" | "shake" | "swish" | "zap" | "chime";
export type CueSound = Tone & { /** Share of filtered noise instead of the pure tone, 0..1. */ hiss: number };

export const CUES: Record<Cue, CueSound> = {
  drip: { from: 340, to: 980, seconds: 0.13, gain: 0.11, wave: "sine", hiss: 0 },
  fizz: { from: 5200, to: 2400, seconds: 0.75, gain: 0.05, wave: "sine", hiss: 1 },
  pop: { from: 620, to: 240, seconds: 0.09, gain: 0.08, wave: "sine", hiss: 0 },
  click: { from: 900, to: 560, seconds: 0.045, gain: 0.05, wave: "sine", hiss: 0 },
  shake: { from: 700, to: 180, seconds: 0.6, gain: 0.1, wave: "sine", hiss: 1 },
  swish: { from: 420, to: 1100, seconds: 0.5, gain: 0.05, wave: "sine", hiss: 1 },
  zap: { from: 1900, to: 260, seconds: 0.12, gain: 0.06, wave: "triangle", hiss: 0 },
  chime: { from: 660, to: 1320, seconds: 0.22, gain: 0.05, wave: "sine", hiss: 0 },
};
/** A stroke over the drop pours many times a second; the ear needs a pause. */
export const CUE_GAP_MS: Record<Cue, number> = { drip: 110, fizz: 420, pop: 90, click: 40, shake: 500, swish: 460, zap: 90, chime: 620 };

export function cueDue(cue: Cue, last: Map<Cue, number>, nowMs: number): boolean {
  if (nowMs - (last.get(cue) ?? Number.NEGATIVE_INFINITY) < CUE_GAP_MS[cue]) return false;
  last.set(cue, nowMs);
  return true;
}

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
  private noise: AudioBuffer | null = null;
  private last = new Map<MomentKind, number>();
  private lastCue = new Map<Cue, number>();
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

  /** A short answer to a touch. Silent while the sound is off. */
  cue(cue: Cue) {
    const { ctx, master, noise } = this;
    if (!this.on || !ctx || !master || !noise || ctx.state !== "running" || !cueDue(cue, this.lastCue, performance.now())) return;
    const c = CUES[cue];
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(c.gain, now + Math.min(0.03, c.seconds * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + c.seconds);
    gain.connect(master);
    if (c.hiss > 0) {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      // the hum of the water played fast becomes a hiss
      source.playbackRate.value = 6;
      source.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.Q.value = 0.8;
      band.frequency.setValueAtTime(c.from, now);
      band.frequency.exponentialRampToValueAtTime(c.to, now + c.seconds);
      // little is left of brown noise that high, so it is lifted back
      const lift = ctx.createGain();
      lift.gain.value = 14 * c.hiss;
      source.connect(band).connect(lift).connect(gain);
      source.start(now);
      source.stop(now + c.seconds + 0.05);
      return;
    }
    const osc = ctx.createOscillator();
    osc.type = c.wave;
    osc.frequency.setValueAtTime(c.from, now);
    osc.frequency.exponentialRampToValueAtTime(c.to, now + c.seconds);
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + c.seconds + 0.05);
  }

  dispose() {
    this.on = false;
    void this.ctx?.close();
    this.ctx = null;
    this.master = null;
    this.noise = null;
  }

  private build() {
    if (typeof AudioContext === "undefined") return;
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 6, ctx.sampleRate);
    buffer.copyToChannel(waterNoise(buffer.length), 0);
    this.noise = buffer;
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
