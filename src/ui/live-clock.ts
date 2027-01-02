import { SIM_QUANTUM } from "../sim/perf/clock.ts";
import type { PerformanceMode } from "../sim/perf/modes.ts";
import type { Organism, SimSpeed, World } from "../sim/world.ts";
import { REAL_PACE } from "../sim/world.ts";
import { type AgelessWorld, holdAge, liveAgeless } from "./ageless.ts";
import { type EvapWorld, keepEvaporation, liveEvaporation } from "./evaporation.ts";
import { keepSkyGentle, liveSky, type SkyWorld } from "./gentle-sky.ts";
import { keepLakeCalm, type LakeSky } from "./lake.ts";

/**
 * Clock of the living drop, one for the flat and the 3D picture. The person asks for a speed; the device gives as much of
 * it as fits into a frame. A long step is done in pieces over several frames (`World.runStep`), so even a device that needs
 * 80 ms for a step goes on painting. While a step rests, the picture shows the drop as it was before the step. No step is
 * ever longer than the usual quantum. Time that did not fit is dropped, not owed: a debt would only grow.
 */
export const STEP_BUDGET_MS = 8;
/** The shortest step worth its price; the historical clock used the same border. */
const MIN_STEP = 0.0008;

/** Wall-clock scale of the plasma against the water. «Чайник» sets it to `EASY_BLOOD_PACE`: there an illness has to be seen. */
export const livePace = { blood: 1, /** «×½», asked for by a second tap on ×1; the other speeds do not know it. */ half: false };
export const HALF = 0.5;
/** The speed that the person sees: the model has no speed under ×1, so a slower one lives in this clock. */
export const paceOf = (speed: number): number => (speed === 1 && livePace.half ? HALF : speed);
export const paceText = (pace: number): string => (pace === HALF ? "½" : String(pace));
export const EASY_BLOOD_PACE = 4;

type Paced = Pick<World, "speed" | "paused" | "setSpeed">;
export function setPace(world: Paced, speed: SimSpeed, half = false): void {
  livePace.half = half && speed === 1;
  world.setSpeed(speed);
}
/** A press of a speed button: ×1 pressed once more while the drop runs at it gives ×½, and the next press gives ×1 back. */
export function tapPace(world: Paced, speed: SimSpeed): void {
  const same = speed === 1 && world.speed === 1;
  setPace(world, speed, same && livePace.half === world.paused);
}

type LiveWorld = {
  blood?: unknown;
  paused: boolean;
  experimentHold: boolean;
  speed: number;
  performanceMode: PerformanceMode;
  time: number;
  orgs: Organism[];
  readonly midStep: boolean;
  beginStep: (dt: number) => void;
  runStep: (more: () => boolean) => boolean;
  finishStep: () => void;
} & Partial<SkyWorld>;

const POSE = 6;

export class LiveClock {
  /** Model seconds that wait for the next step. */
  private owed = 0;
  /** Frames since the last step began, and since the last one was done. */
  private begun = 0;
  private waited = 0;
  /** Milliseconds of the step so far, and of a usual one. */
  private spent = 0;
  private length = 0;
  /** Frames from one done step to the next, softened. */
  private rhythm = 1;
  /** Model time by which the picture may move the cells on after the last step. */
  ahead = 0;
  /** Steps done in the last call, and its milliseconds. */
  steps = 0;
  ms = 0;
  /** Milliseconds of a whole step, however many frames it took. */
  cost = 0;
  /** Share of the asked speed that the device really gives, softened. */
  given = 1;
  private asked = 0;
  private done = 0;

  /** The drop before the step that is under way. */
  private who: Organism[] = [];
  private pose = new Float64Array(0);
  private at = 0;

  private readonly timer: () => number;

  constructor(timer: () => number = () => performance.now()) {
    this.timer = timer;
  }

  /**
   * One frame of `dt` seconds. `calm`: the least frames of a step in a crowd. `hold`: something needs a whole drop that
   * stands, so a step under way is brought to its end and no new one begins; the time waits.
   */
  frame(world: LiveWorld, dt: number, calm = 1, hold = false) {
    this.steps = 0;
    this.ms = 0;
    if (world.paused || world.experimentHold) {
      world.finishStep();
      this.owed = this.waited = this.ahead = this.length = 0;
      this.asked = this.done = 0;
      this.given = 1;
      return;
    }
    const asked = dt * paceOf(world.speed) * REAL_PACE * (world.blood ? livePace.blood : 1);
    this.owed += asked;
    this.waited++;
    this.begun++;
    const start = this.timer();
    const end = start + STEP_BUDGET_MS;
    const more = () => this.timer() < end;
    // a hand on the drop has brought the step to its end between two frames
    if (this.length > 0 && !world.midStep) this.close();
    let now = start;
    let free = !hold && this.begun >= Math.min(calm, SIM_QUANTUM / Math.max(1e-9, asked)) && this.begun >= Math.floor(this.cost / STEP_BUDGET_MS);
    for (;;) {
      if (!world.midStep) {
        // the two saving modes of the settings keep to whole quanta
        const h = Math.min(this.owed, SIM_QUANTUM);
        if (!free || h < (world.performanceMode === "full" ? MIN_STEP : SIM_QUANTUM)) break;
        this.keep(world);
        const lake = (world as unknown as Partial<LakeSky>).brine != null;
        if (lake) keepLakeCalm(world as unknown as LakeSky);
        else if (liveSky.gentle && world.weather !== undefined) keepSkyGentle(world as SkyWorld);
        if (liveEvaporation.mode && world.weather !== undefined) keepEvaporation(world as unknown as EvapWorld, liveEvaporation.mode);
        if (liveAgeless.on && world.blood !== undefined) holdAge(world as unknown as AgelessWorld, liveAgeless.held(world as unknown as AgelessWorld));
        world.beginStep(h);
        this.owed -= h;
        // time that this device cannot give is dropped here
        if (this.cost > STEP_BUDGET_MS) this.owed = Math.min(this.owed, SIM_QUANTUM);
        this.length = h;
        this.begun = 0;
      }
      const whole = world.runStep(more);
      const then = this.timer();
      this.spent += then - now;
      now = then;
      if (!whole) break;
      this.cost += (this.spent - this.cost) * (this.cost === 0 ? 1 : 0.15);
      this.close();
      this.steps++;
      // the rest of a quantum waits for the next frame: a tiny step costs as much as a full one
      free = !hold && this.owed >= SIM_QUANTUM && now + this.cost <= end;
    }
    this.ms = now - start;
    if (!hold && this.owed > SIM_QUANTUM) this.owed = SIM_QUANTUM;
    if (hold) this.owed = Math.min(this.owed, SIM_QUANTUM * 2);
    // between two steps the picture goes on by the time that the next one will bring
    this.ahead = this.rhythm > 1.2 ? Math.min(SIM_QUANTUM, Math.min(asked, SIM_QUANTUM / this.rhythm) * this.waited) : 0;
    // both sums forget at one pace, so a step on every tenth frame counts as well as ten small ones
    this.asked += (asked - this.asked) * 0.02;
    if (this.asked > 0) this.given = Math.min(1, (this.done + (this.owed + this.length) * 0.02) / this.asked);
    this.done *= 0.98;
  }

  /** The step is done. */
  private close() {
    this.done += this.length * 0.02;
    this.rhythm += (this.waited - this.rhythm) * 0.3;
    this.length = this.spent = this.waited = 0;
  }

  private keep(world: LiveWorld) {
    const n = world.orgs.length;
    if (this.pose.length < n * POSE) this.pose = new Float64Array(n * POSE * 2);
    this.who.length = n;
    this.at = world.time;
    for (let i = 0; i < n; i++) {
      const o = (this.who[i] = world.orgs[i]!);
      this.pose.set([o.x, o.y, o.z, o.vx, o.vy, o.angle], i * POSE);
    }
  }

  /** Changes places of the kept drop and the half-stepped one. Twice in a row changes nothing. */
  private swap(world: LiveWorld, inHand: number | null) {
    const p = this.pose;
    [world.time, this.at] = [this.at, world.time];
    for (let i = 0; i < this.who.length; i++) {
      const o = this.who[i]!;
      if (o.id === inHand) continue;
      const k = i * POSE;
      const { x, y, z, vx, vy, angle } = o;
      o.x = p[k]!;
      o.y = p[k + 1]!;
      o.z = p[k + 2]!;
      o.vx = p[k + 3]!;
      o.vy = p[k + 4]!;
      o.angle = p[k + 5]!;
      p[k] = x;
      p[k + 1] = y;
      p[k + 2] = z;
      p[k + 3] = vx;
      p[k + 4] = vy;
      p[k + 5] = angle;
    }
  }

  /** Paint with every cell where it was before the step under way. `paint` only reads the drop. */
  show(world: LiveWorld, inHand: number | null, paint: () => void) {
    if (!world.midStep || this.length === 0) return paint();
    this.swap(world, inHand);
    try {
      paint();
    } finally {
      this.swap(world, inHand);
    }
  }
}
