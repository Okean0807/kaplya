/**
 * Flow tracers: massless markers carried by the model's velocity field (read only).
 * The tracer positions are the view's own state; the model is only asked for the flow at those points
 * (`flowAtMany` → `World.flowAt`, which reads fields and takes no random numbers). Respawn points come from a
 * hash of (tracer index, generation), never from the simulation RNG.
 * Half of the tracers ride at the substrate (the coffee-ring flow), half under the free surface (Marangoni).
 */
import { CX, CY, type World } from "../sim/world.ts";
import { flowAtMany } from "../sim/world/views.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { hash01 } from "./noise.ts";
import { capHeightAt, capOf, worldToScene } from "./units.ts";

export const TRACER_MAX = 480;

export type TracerState = {
  count: number;
  xy: Float32Array;
  surface: Uint8Array;
  age: Float32Array;
  gen: Int32Array;
  flow: Float32Array;
  /** Last model time seen, to advance by model time (so the speed control and pause apply). */
  lastTime: number;
  /** Scene-space head and tail positions per tracer (x, y, z each) and speed 0..1, ready for drawing. */
  head: Float32Array;
  tail: Float32Array;
  speed: Float32Array;
};

export function createTracers(): TracerState {
  return {
    count: 0,
    xy: new Float32Array(TRACER_MAX * 2),
    surface: new Uint8Array(TRACER_MAX),
    age: new Float32Array(TRACER_MAX),
    gen: new Int32Array(TRACER_MAX),
    flow: new Float32Array(TRACER_MAX * 2),
    lastTime: Number.NaN,
    head: new Float32Array(TRACER_MAX * 3),
    tail: new Float32Array(TRACER_MAX * 3),
    speed: new Float32Array(TRACER_MAX),
  };
}

function spawn(s: TracerState, i: number, footprint: number) {
  const g = s.gen[i]!;
  const h1 = hash01(i * 7919 + g * 104729 + 1);
  const h2 = hash01(i * 15485 + g * 32452 + 7);
  // 55% of tracers start in the outer band, where the edge flows are.
  const outer = hash01(i * 331 + g * 977 + 3) < 0.55;
  const r = footprint * (outer ? 0.6 + 0.37 * h1 : 0.9 * Math.sqrt(h1));
  const a = h2 * Math.PI * 2;
  s.xy[i * 2] = CX + Math.cos(a) * r;
  s.xy[i * 2 + 1] = CY + Math.sin(a) * r;
  s.age[i] = 0;
}

/** Seconds a tracer lives before it restarts, and the length of its streak in seconds of flow. */
const LIFE = 14;
const STREAK = 3;
/** Visual speed-up of tracer motion (the model's flow is slow at the scale of the drop). Documented in the UI hint. */
export const TRACER_GAIN = 6;

/**
 * Advance `count` tracers by the model time elapsed since the last call and fill head/tail scene positions.
 * Only reads `world`.
 */
export function stepTracers(s: TracerState, world: World, count: number): void {
  const n = Math.min(TRACER_MAX, Math.max(0, count));
  const geo = world.droplet;
  const foot = geo.footprintRadiusWorld;
  const cap = capOf(geo);
  const dt = Number.isNaN(s.lastTime) ? 0 : Math.min(0.25, Math.max(0, world.time - s.lastTime));
  s.lastTime = world.time;
  for (let i = s.count; i < n; i++) {
    s.surface[i] = i % 2;
    s.gen[i] = 0;
    spawn(s, i, foot);
  }
  s.count = n;
  flowAtMany(world, s.xy, s.surface, n, s.flow);
  for (let i = 0; i < n; i++) {
    const fx = s.flow[i * 2]!;
    const fy = s.flow[i * 2 + 1]!;
    s.xy[i * 2] += fx * dt * TRACER_GAIN;
    s.xy[i * 2 + 1] += fy * dt * TRACER_GAIN;
    s.age[i] += dt;
    const x = s.xy[i * 2]!;
    const y = s.xy[i * 2 + 1]!;
    if (Math.hypot(x - CX, y - CY) > foot * 0.98 || s.age[i]! > LIFE) {
      s.gen[i]!++;
      spawn(s, i, foot);
    }
    const px = s.xy[i * 2]!;
    const py = s.xy[i * 2 + 1]!;
    const rUm = Math.min(Math.hypot(px - CX, py - CY) * UM_PER_WORLD, cap.a);
    const column = Math.max(0, capHeightAt(cap, rUm));
    const zUm = s.surface[i] ? column * 0.9 : Math.min(column, 6 + column * 0.02);
    const sp = Math.hypot(fx, fy);
    s.speed[i] = Math.min(1, sp / 8);
    const scratch = worldToScene(px, py, zUm);
    s.head[i * 3] = scratch.x;
    s.head[i * 3 + 1] = scratch.y;
    s.head[i * 3 + 2] = scratch.z;
    const t = worldToScene(px - fx * STREAK, py - fy * STREAK, zUm);
    s.tail[i * 3] = t.x;
    s.tail[i * 3 + 1] = t.y;
    s.tail[i * 3 + 2] = t.z;
  }
}
