/**
 * How every cell on the screen moves right now, for the vertex shader: beat of its hairs, speed, lunge and waist.
 * Read from the prepared frame and from the events of `cellActs`; no World here, no writes, no random numbers.
 */
import { ACT_MS, type Act, type Bond } from "../ui/cell-acts.ts";
import { SWALLOWED } from "../ui/live-scenes.ts";
import { ORG_CAPACITY, type OrgFrame } from "./data.ts";

type State = { beat: number; swim: number; lunge: number; waist: number; way: number; seen: number };

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => clamp01(v) ** 2 * (3 - 2 * clamp01(v));
const turnOf = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Beats a second of a resting cell, and what full speed adds, rad/s. */
const CALM = 2.4;
const QUICK = 9.5;

/** Lunge of an eater, 1 at the snap and below zero with the prey inside. */
export function lungeOf(e: Pick<Act, "kind" | "at">, now: number): number {
  const t = (now - e.at) / ACT_MS[e.kind];
  if (t < 0 || t >= 1) return 0;
  if (e.kind === "bite") return Math.sin(Math.min(1, t * 1.25) * Math.PI) * 0.75;
  if (e.kind === "hit") return Math.sin(t * Math.PI) * 0.5;
  if (e.kind !== "swallow") return 0;
  return t < SWALLOWED ? Math.sin((t / SWALLOWED) * Math.PI) : -smooth((t - SWALLOWED) * 6) * smooth((1 - t) * 2.2);
}

export class Motion {
  /** Four numbers per cell: beat, speed, lunge, waist. */
  readonly anim: Float32Array;
  readonly way: Float32Array;
  private readonly states = new Map<number, State>();
  private readonly lunges = new Map<number, number>();
  private frame = 0;

  constructor(capacity = ORG_CAPACITY) {
    this.anim = new Float32Array(capacity * 4);
    this.way = new Float32Array(capacity);
  }

  /** `dt`: seconds of the page, 0 while the drop stands. */
  update(f: OrgFrame, acts: readonly Act[], bonds: readonly Bond[], ripe: ReadonlyMap<number, number>, dt: number, now: number) {
    const { lunges, states } = this;
    this.frame++;
    lunges.clear();
    const push = (id: number, k: number) => {
      if (Math.abs(lunges.get(id) ?? 0) < Math.abs(k)) lunges.set(id, k);
    };
    for (const b of bonds) if (b.kind === "eat" || b.kind === "reach" || b.kind === "attack") push(b.a, b.kind === "reach" ? 0.22 : 0.5);
    for (const e of acts) push(e.a, lungeOf(e, now));
    const soft = (rate: number) => 1 - Math.exp(-rate * dt);
    const quick = soft(12);
    const slow = soft(4);
    for (let i = 0; i < f.count; i++) {
      const id = f.id[i]!;
      let s = states.get(id);
      const ripeness = smooth(ripe.get(id) ?? 0);
      if (!s) states.set(id, (s = { beat: (id * 2.399) % 6.283, swim: f.swim[i]!, lunge: 0, waist: ripeness, way: f.way[i]!, seen: 0 }));
      s.seen = this.frame;
      s.swim += (f.swim[i]! - s.swim) * slow;
      s.way = turnOf(s.way + turnOf(f.way[i]! - s.way) * slow);
      s.lunge += ((lunges.get(id) ?? 0) - s.lunge) * quick;
      s.waist += (ripeness - s.waist) * slow;
      s.beat += dt * (f.rest[i]! ? 0 : CALM + QUICK * s.swim);
      const k = i * 4;
      this.anim[k] = s.beat;
      this.anim[k + 1] = s.swim;
      this.anim[k + 2] = s.lunge;
      this.anim[k + 3] = s.waist;
      this.way[i] = s.way;
    }
    if (this.frame % 240 === 0) for (const [id, s] of states) if (s.seen !== this.frame) states.delete(id);
  }

  /** How much longer than at rest the body `id` was in the last frame, as the shader draws it. */
  stretchOf(id: number): number {
    const s = this.states.get(id);
    return s ? (1 + 0.26 * Math.max(0, s.lunge) + 0.05 * s.swim) * (1 + 0.5 * s.waist) : 1;
  }

  get known(): number {
    return this.states.size;
  }
}
