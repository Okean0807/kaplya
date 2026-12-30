import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { SIM_QUANTUM } from "../sim/perf/clock.ts";
import { applyEnvironmentProfile } from "../ui/environment-profiles.ts";
import { UniformGrid } from "../sim/perf/spatial.ts";
import type { PerformanceMode } from "../sim/perf/modes.ts";
import { REAL_PACE, WHOLE_STEP, World } from "../sim/world.ts";
import { FpsMeter, loadMeterDetail, saveMeterDetail, workText } from "./fps-meter.ts";
import { EASY_BLOOD_PACE, LiveClock, livePace, STEP_BUDGET_MS } from "./live-clock.ts";
import { SoftSave } from "./soft-save.ts";

/** A drop whose step costs `cost` ms of a made-up time, in pieces of a half millisecond at most. */
function rig(speed: number, cost: number, mode: PerformanceMode = "full") {
  let now = 0;
  let left = 0;
  let length = 0;
  const steps: number[] = [];
  const world = {
    paused: false,
    experimentHold: false,
    speed,
    performanceMode: mode,
    time: 0,
    orgs: [],
    midStep: false,
    beginStep(h: number) {
      world.midStep = true;
      length = h;
      left = cost;
    },
    runStep(more: () => boolean) {
      while (left > 0) {
        const piece = Math.min(0.5, left);
        now += piece;
        left -= piece;
        if (left > 0 && !more()) return false;
      }
      if (world.midStep) steps.push(length);
      world.midStep = false;
      return true;
    },
    finishStep() {
      world.runStep(() => true);
    },
  };
  const clock = new LiveClock(() => now);
  const run = (frames: number, calm = 1) => {
    const ms: number[] = [];
    for (let i = 0; i < frames; i++) {
      clock.frame(world, 1 / 60, calm);
      ms.push(clock.ms);
    }
    return ms;
  };
  const time = () => steps.reduce((a, b) => a + b, 0);
  return { world, clock, steps, run, time };
}

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("live clock", () => {
  it("gives the whole asked time on a fast device at every speed", () => {
    for (const speed of [1, 5, 20, 100]) {
      const r = rig(speed, 0.5);
      r.run(600);
      const asked = 10 * speed * REAL_PACE;
      assert.ok(Math.abs(r.time() - asked) <= SIM_QUANTUM + 1e-9, `×${speed}: ${r.time()} of ${asked}`);
      assert.ok(r.clock.given > 0.9);
    }
  });

  it("only the blood of «Чайник» lives faster, so that an illness can be seen", () => {
    const lived = (blood: boolean) => {
      const r = rig(1, 0.5);
      if (blood) Object.assign(r.world, { blood: {} });
      r.run(600);
      return r.time();
    };
    assert.equal(livePace.blood, 1);
    const usual = lived(true);
    livePace.blood = EASY_BLOOD_PACE;
    try {
      assert.ok(Math.abs(lived(true) - usual * EASY_BLOOD_PACE) < 0.1);
      assert.ok(Math.abs(lived(false) - usual) < 0.02);
    } finally {
      livePace.blood = 1;
    }
    assert.match(source("../components/droplet-app.tsx"), /livePace\.blood = easy \? EASY_BLOOD_PACE : 1/);
  });

  it("never takes more than the budget from a frame, however long a step is", () => {
    for (const cost of [3, 5, 12, 25, 80, 200])
      for (const speed of [1, 20, 100]) {
        const r = rig(speed, cost);
        const ms = r.run(600);
        assert.ok(Math.max(...ms) <= STEP_BUDGET_MS + 0.5, `${cost} ms ×${speed}: ${Math.max(...ms)}`);
        assert.ok(r.steps.length > 0);
      }
  });

  it("keeps the usual speed even with a step of 80 ms", () => {
    const r = rig(1, 80);
    r.run(1200);
    assert.ok(Math.abs(r.time() - 20 * REAL_PACE) < 0.05, `${r.time()}`);
    assert.ok(r.clock.given > 0.85);
  });

  it("slows the time of a costly fast drop and says so", () => {
    const r = rig(20, 25);
    r.run(400);
    assert.ok(r.clock.given < 0.9);
  });

  it("does not call an ordinary speed slow only because the steps are rare", () => {
    const r = rig(1, 60);
    for (let i = 0; i < 400; i++) {
      r.run(1, 3);
      assert.ok(r.clock.given > 0.85, `frame ${i}: ${r.clock.given}`);
    }
  });

  it("never makes a step above the quantum, nor a tiny one after it", () => {
    for (const [speed, cost] of [[1, 1], [20, 1], [20, 17], [100, 2], [100, 30]] as const) {
      const r = rig(speed, cost);
      r.run(300, 3);
      assert.ok(Math.max(...r.steps) <= SIM_QUANTUM + 1e-12);
      if (speed >= 20) assert.ok(Math.min(...r.steps.slice(1)) > SIM_QUANTUM * 0.5, `×${speed}: ${Math.min(...r.steps)}`);
    }
  });

  it("does not owe time: after a hard stretch the drop does not race", () => {
    const r = rig(100, 30);
    r.run(300);
    const before = r.time();
    r.run(60);
    assert.ok(r.time() - before <= 60 * SIM_QUANTUM);
  });

  it("waits while the save is written, and gives the time back after it", () => {
    const r = rig(1, 1);
    r.run(60);
    const n = r.steps.length;
    for (let i = 0; i < 6; i++) r.clock.frame(r.world, 1 / 60, 1, true);
    assert.equal(r.steps.length, n);
    r.run(60);
    assert.ok(Math.abs(r.time() - (126 / 60) * REAL_PACE) < 0.002);
  });

  it("forgets the waiting time on a pause and moves nobody on", () => {
    const r = rig(1, 20);
    r.run(31);
    r.world.paused = true;
    const n = r.steps.length;
    r.run(1);
    assert.ok(r.steps.length <= n + 1, "at most the step under way is brought to its end");
    const whole = r.steps.length;
    r.run(10);
    assert.equal(r.steps.length, whole);
    assert.equal(r.world.midStep, false);
    assert.equal(r.clock.ahead, 0);
  });

  it("keeps the saving modes to whole quanta", () => {
    const r = rig(5, 1, "balanced");
    r.run(300);
    assert.ok(r.steps.length > 0);
    for (const h of r.steps) assert.ok(Math.abs(h - SIM_QUANTUM) < 1e-12);
  });

  it("brings a step to its end for a hand or a save, and begins no other", () => {
    const r = rig(1, 40);
    r.run(60);
    while (!r.world.midStep) r.run(1);
    for (let i = 0; i < 20; i++) r.clock.frame(r.world, 1 / 60, 1, true);
    assert.equal(r.world.midStep, false);
    const n = r.steps.length;
    r.clock.frame(r.world, 1 / 60, 1, true);
    assert.equal(r.steps.length, n);
  });

  it("runs both views, with no more than 60 frames a second", () => {
    for (const path of ["../sim/render.ts", "../view3d/scene.ts"]) {
      const text = source(path);
      assert.match(text, /new LiveClock\(\)/);
      assert.match(text, /pace\.ready\(now\)/);
      assert.doesNotMatch(text, /advancePond\(/);
    }
  });
});

describe("a step in pieces", () => {
  const drop = (blood: boolean) => {
    const w = new World(21);
    if (blood) applyEnvironmentProfile(w, "plasma", { resetCommunity: true });
    w.experimentHold = false;
    return w;
  };

  it("gives bit for bit the same drop as a whole step, in water and in blood", () => {
    for (const blood of [false, true]) {
      const [a, b] = [drop(blood), drop(blood)];
      const other = new World(5);
      const clock = new LiveClock();
      let rests = 0;
      for (let i = 0; i < 60; i++) {
        a.step(SIM_QUANTUM);
        b.beginStep(SIM_QUANTUM);
        let n = 0;
        while (!b.runStep(() => ++n % 7 !== 0)) {
          rests++;
          // the picture and another drop in the middle of the step leave no trace
          clock.show(b, null, () => void b.snapshot());
          if (rests % 40 === 0) other.step(SIM_QUANTUM);
        }
      }
      assert.ok(rests > 200, `${rests}`);
      assert.equal(JSON.stringify(b.capture()), JSON.stringify(a.capture()));
    }
  });

  it("shows the drop as it was before the step, and puts everything back", () => {
    const w = drop(false);
    w.step(SIM_QUANTUM);
    let now = 0;
    const clock = new LiveClock(() => (now += 3));
    w.speed = 20;
    const before = w.orgs.map((o) => [o.x, o.y, o.angle]);
    const time = w.time;
    clock.frame(w, 1 / 60);
    assert.ok(w.midStep);
    const half = JSON.stringify(w.orgs);
    clock.show(w, null, () => {
      assert.equal(w.time, time);
      assert.deepEqual(w.orgs.map((o) => [o.x, o.y, o.angle]), before);
    });
    assert.equal(JSON.stringify(w.orgs), half);
    assert.ok(w.time > time);
  });

  it("is finished before anybody reads the whole drop or changes it", () => {
    const [a, b] = [drop(false), drop(false)];
    a.step(SIM_QUANTUM);
    b.beginStep(SIM_QUANTUM);
    b.runStep(() => false);
    assert.ok(b.midStep);
    const text = JSON.stringify(b.capture());
    assert.equal(b.midStep, false);
    assert.equal(text, JSON.stringify(a.capture()));
  });

  it("knows every method by which the page touches the drop", () => {
    const reads = ["ancestryOf", "carryingCapacity", "cellDials", "contains", "deathLine", "extinctionCause", "find", "living", "membraneRadius", "noteFrame", "sampleFlow", "snapshot"];
    // follow a finger or set one switch; see WHOLE_STEP
    const light = ["beginStep", "churn", "finishStep", "moveLight", "placeCell", "runStep", "setFieldView", "setPerformanceMode", "setSpeed", "step"];
    const known = new Set<string>([...reads, ...light, ...WHOLE_STEP]);
    const methods = new Set(Object.getOwnPropertyNames(World.prototype));
    for (const dir of ["../components/", "./", "../view3d/", "../cell-lab/"]) {
      const root = new URL(dir, import.meta.url);
      for (const name of readdirSync(root, { recursive: true }) as string[]) {
        if (!/\.tsx?$/.test(name) || name.endsWith(".test.ts")) continue;
        const text = readFileSync(new URL(name, root), "utf8");
        for (const m of text.matchAll(/\b(?:world|w|pond|worldRef\.current)[!?]?\.(\w+)\(/g)) if (methods.has(m[1]!)) assert.ok(known.has(m[1]!), `${name}: ${m[1]}`);
      }
    }
  });
});

describe("save in pieces", () => {
  const fill = (blood = false) => {
    const w = new World(7);
    if (blood) applyEnvironmentProfile(w, "plasma", { resetCommunity: true });
    for (let i = 0; i < 40; i++) w.step(SIM_QUANTUM);
    return w;
  };

  it("writes letter for letter what the plain save writes, in many pieces", () => {
    for (const blood of [false, true]) {
      const w = fill(blood);
      const save = new SoftSave();
      let got = "";
      let clock = 0;
      let calls = 0;
      save.begin(w, (text) => void (got = text));
      // every look at the time takes long, so each piece is as short as it can be
      while (got === "" && calls++ < 5000) save.piece(w, () => (clock += 100));
      assert.ok(calls > 20, `${calls}`);
      assert.equal(got, JSON.stringify(w.capture()));
    }
  });

  it("throws a mixed text away, and after three failures saves at once", () => {
    const w = fill();
    const save = new SoftSave();
    const got: string[] = [];
    for (let k = 1; k <= 3; k++) {
      save.begin(w, (text) => void got.push(text));
      let clock = 0;
      save.piece(w, () => (clock += 100));
      assert.ok(save.busy);
      w.step(SIM_QUANTUM);
      save.piece(w);
      assert.equal(save.busy, false);
      assert.equal(got.length, k === 3 ? 1 : 0);
    }
    assert.equal(got[0], JSON.stringify(w.capture()));
  });

  it("does not write a finished text of a drop that has changed since", () => {
    const w = fill();
    const save = new SoftSave();
    let got = "";
    save.begin(w, (text) => void (got = text));
    while (save.busy) save.piece(w);
    w.step(SIM_QUANTUM);
    save.piece(w);
    assert.equal(got, "");
  });

  it("waits for the end of a step that is under way", () => {
    const w = fill();
    const save = new SoftSave();
    w.beginStep(SIM_QUANTUM);
    w.runStep(() => false);
    let got = "";
    save.begin(w, (text) => void (got = text));
    assert.ok(save.waits && w.midStep, "asking does not force the step");
    save.piece(w);
    assert.ok(!save.busy);
    w.runStep(() => true);
    for (let i = 0; i < 5000 && got === ""; i++) save.piece(w);
    assert.equal(got, JSON.stringify(w.capture()));
  });

  it("changes nothing in the drop", () => {
    const [a, b] = [fill(), fill()];
    const save = new SoftSave();
    save.begin(a, () => {});
    while (save.busy) save.piece(a);
    save.piece(a);
    for (let i = 0; i < 20; i++) {
      a.step(SIM_QUANTUM);
      b.step(SIM_QUANTUM);
    }
    assert.equal(JSON.stringify(a.capture()), JSON.stringify(b.capture()));
  });

  it("is backed by a full save when the page is hidden", () => {
    const app = source("../components/droplet-app.tsx");
    assert.match(app, /visibilityState !== "hidden"[^}]*\}?\s*softSave\.cancel\(\);\s*world\.persist\(\);|visibilityState !== "hidden" \|\| stashRef\.current\) return;\s*softSave\.cancel\(\);\s*world\.persist\(\);/);
  });
});

describe("neighbours", () => {
  it("finds and counts the same cells in the same order as the plain search", () => {
    const grid = new UniformGrid<{ id: number; x: number; y: number }>(42);
    const all = Array.from({ length: 500 }, (_, id) => ({ id, x: 500 + 130 * Math.sin(id * 12.9898), y: 500 + 130 * Math.cos(id * 78.233) }));
    all.push({ id: 500, x: -40, y: -90 }, { id: 501, x: 90000, y: 500 });
    for (const o of all) grid.insert(o);
    for (const o of all) {
      const got: typeof all = [];
      grid.queryRadius(o.x, o.y, 42, got);
      const want = all.filter((n) => (n.x - o.x) ** 2 + (n.y - o.y) ** 2 <= 42 * 42);
      assert.deepEqual(got.map((n) => n.id).sort((a, b) => a - b), want.map((n) => n.id));
      assert.equal(grid.countRadius(o.x, o.y, 42, (n) => n.id === o.id), want.length - 1);
    }
  });
});

describe("detailed counter", () => {
  it("averages the frames that worked", () => {
    const m = new FpsMeter();
    m.work(10, 2, 1);
    m.work(0, 4, 1);
    assert.deepEqual(m.readWork(), { step: 10, draw: 3, given: 1 });
    assert.deepEqual(m.readWork(), { step: 0, draw: 0, given: 1 });
  });

  it("says the milliseconds, and the real speed only when it is lower", () => {
    assert.equal(workText({ step: 9.42, draw: 3.1, given: 1 }, 20), "мод: 9,4 мс · ренд: 3,1 мс");
    assert.equal(workText({ step: 14.2, draw: 3, given: 0.35 }, 20), "мод: 14 мс · ренд: 3,0 мс · время ×7,0");
  });

  it("is off until it is switched on", () => {
    const store = new Map<string, string>();
    const g = globalThis as unknown as { window?: unknown };
    const before = g.window;
    g.window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } };
    try {
      assert.equal(loadMeterDetail(), false);
      saveMeterDetail(true);
      assert.equal(loadMeterDetail(), true);
    } finally {
      g.window = before;
    }
    assert.match(source("../components/hud/settings-panel.tsx"), /Подробный FPS/);
  });
});

describe("page over the living drop", () => {
  it("has no blur behind its panels and no endless animation", () => {
    const dir = new URL("../components/", import.meta.url);
    for (const name of readdirSync(dir, { recursive: true }) as string[]) {
      if (!name.endsWith(".tsx")) continue;
      assert.doesNotMatch(readFileSync(new URL(name, dir), "utf8"), /backdrop-blur/, name);
    }
    const css = source("../styles.css").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.doesNotMatch(css, /backdrop-filter|\binfinite\b/);
  });
});
