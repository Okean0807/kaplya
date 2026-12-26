import { SIM_QUANTUM } from "../sim/perf/clock.ts";
import type { PerformanceMode } from "../sim/perf/modes.ts";
import { REAL_PACE } from "../sim/world.ts";

/**
 * Clock of the living drop, one for the flat and the 3D picture. The person asks for a speed; the device gives as much of
 * it as fits into a frame. A step cannot be cut, so there are two ways to save time: fewer steps in a frame, and, when even
 * one step is long, a step on every second, third... frame with the time of all of them. No step is ever longer than the
 * usual quantum. Time that did not fit is dropped, not owed: a debt would only grow and make every frame worse.
 */
export const STEP_BUDGET_MS = 8;
/** Even on a very slow device the drop is stepped this often. */
const MAX_STRIDE = 8;
/** The shortest step worth its price; the historical clock used the same border. */
const MIN_STEP = 0.0008;

type LiveWorld = {
  paused: boolean;
  experimentHold: boolean;
  speed: number;
  performanceMode: PerformanceMode;
  step: (dt: number) => void;
};

export class LiveClock {
  /** Model seconds that wait for the next step. */
  private owed = 0;
  private waited = 0;
  private cost = 0;
  /** Frames of one step now. */
  stride = 1;
  /** Model time by which the picture may move the cells on after the last step. */
  ahead = 0;
  /** Work of the last call. */
  steps = 0;
  ms = 0;
  /** Share of the asked speed that the device really gives, softened. */
  given = 1;
  private asked = 0;
  private done = 0;

  private readonly timer: () => number;

  constructor(timer: () => number = () => performance.now()) {
    this.timer = timer;
  }

  /**
   * One frame of `dt` seconds. `calm`: the least frames of a step in a crowd. `hold`: something needs the drop unchanged
   * for this frame, its time waits.
   */
  frame(world: LiveWorld, dt: number, calm = 1, hold = false) {
    this.steps = 0;
    this.ms = 0;
    if (world.paused || world.experimentHold) {
      this.owed = this.waited = this.ahead = 0;
      this.asked = this.done = 0;
      this.given = 1;
      return;
    }
    const asked = dt * world.speed * REAL_PACE;
    this.owed += asked;
    this.waited++;
    this.stride = Math.min(MAX_STRIDE, Math.max(calm, Math.ceil(this.cost / STEP_BUDGET_MS)));
    // in a crowd that is cheap to step, a fast drop still gets a step on every frame
    const full = this.owed + asked > SIM_QUANTUM && this.cost <= STEP_BUDGET_MS;
    let done = 0;
    if (!hold && (full || this.waited >= this.stride)) {
      const began = this.timer();
      let left = began;
      do {
        // the two saving modes of the settings keep to whole quanta
        const h = Math.min(this.owed, SIM_QUANTUM);
        if (h < (world.performanceMode === "full" ? MIN_STEP : SIM_QUANTUM)) break;
        world.step(h);
        this.owed -= h;
        done += h;
        this.steps++;
        const now = this.timer();
        this.cost += (now - left - this.cost) * (this.cost === 0 ? 1 : 0.15);
        left = now;
        // the rest of a quantum waits for the next frame: a tiny step costs as much as a full one
      } while (this.owed >= SIM_QUANTUM && left - began + this.cost <= STEP_BUDGET_MS);
      this.ms = left - began;
      if (this.steps > 0) this.waited = 0;
    }
    if (!hold && this.waited === 0) {
      if (this.owed >= SIM_QUANTUM) this.owed = 0;
    } else this.owed = Math.min(this.owed, SIM_QUANTUM * 2);
    this.ahead = this.stride > 1 ? Math.min(this.owed, SIM_QUANTUM * Math.min(1, this.waited / this.stride)) : 0;
    // both sums forget at one pace, so a step on every eighth frame counts as well as eight small ones
    this.asked += (asked - this.asked) * 0.02;
    this.done += (done - this.done) * 0.02;
    if (this.asked > 0) this.given = Math.min(1, (this.done + this.owed * 0.02) / this.asked);
  }
}
