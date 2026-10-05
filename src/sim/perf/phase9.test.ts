import assert from "node:assert/strict";
import { Worker } from "node:worker_threads";
import { describe, it } from "node:test";
import { experimentHash } from "../lab/runner.ts";
import { presetById } from "../lab/presets.ts";
import { hashValue } from "../lab/hash.ts";
import { ENGINE } from "../lab/model.ts";
import { World } from "../world.ts";
import { representationFor } from "./aggregate.ts";
import { SCIENCE_FINGERPRINT, FINGERPRINT_DT, FINGERPRINT_SEED, FINGERPRINT_STEPS, STEP_BASELINE_MS, benchEnvironment } from "./baselines.ts";
import { advancePond } from "./clock.ts";
import { DirtySet, geometryNeedsRebuild } from "./dirty.ts";
import { classifyDrift, simSecondsForHours } from "./drift.ts";
import { paintThisFrame, visualLod } from "./lod.ts";
import { lockedMode, scheduleChangesResults, FULL_SCHEDULE } from "./modes.ts";
import type { SimulationCommand, SimulationMessage } from "./protocol.ts";
import { JOURNAL_CAP, LAB_LOG_CAP, retainTail, seriesCap } from "./retention.ts";
import { UniformGrid } from "./spatial.ts";
import { gradeSlowdown } from "./thresholds.ts";

function fingerprint(seed = FINGERPRINT_SEED) {
  const world = new World(seed);
  world.setMode("laboratory");
  world.setProtocolLock(true);
  for (let i = 0; i < FINGERPRINT_STEPS; i++) world.step(FINGERPRINT_DT);
  const snap = world.snapshot();
  const books = world.conservation();
  let ex = 0;
  let ey = 0;
  for (const o of world.orgs) {
    if (o.dead) continue;
    ex += o.x;
    ey += o.y;
  }
  return hashValue({
    rng: world.rng.state,
    o2: Math.round(snap.medium.oxygen * 1e9) / 1e9,
    c: Math.round(books.carbon.residual * 1e9) / 1e9,
    n: Math.round(books.nitrogen.residual * 1e9) / 1e9,
    p: Math.round(books.phosphorus.residual * 1e9) / 1e9,
    water: Math.round(books.water.residual * 1e9) / 1e9,
    bio: Math.round(snap.medium.biomassPg * 1e6) / 1e6,
    ex: Math.round(ex * 1e6) / 1e6,
    ey: Math.round(ey * 1e6) / 1e6,
    time: snap.time,
  });
}

function ask(worker: Worker, command: SimulationCommand): Promise<SimulationMessage> {
  return new Promise((resolve, reject) => {
    const onMessage = (message: SimulationMessage) => {
      worker.off("message", onMessage);
      resolve(message);
    };
    worker.once("error", reject);
    worker.on("message", onMessage);
    worker.postMessage(command);
  });
}

function openWorker() {
  return new Worker(new URL("./node-worker.ts", import.meta.url), {
    execArgv: ["--experimental-strip-types"],
  });
}

describe("scientific invariance", () => {
  it("keeps the pond that was measured before the speed work", () => {
    const hash = fingerprint();
    assert.equal(hash, SCIENCE_FINGERPRINT);
    assert.equal(fingerprint(), hash);
  });

  it("does not let a fast sandbox mode into the laboratory", () => {
    const world = new World(2);
    world.setPerformanceMode("fast");
    assert.equal(world.performanceMode, "fast");
    world.setMode("laboratory");
    world.setPerformanceMode("balanced");
    assert.equal(world.performanceMode, "full");
    assert.equal(lockedMode("laboratory", "fast"), "full");
  });

  it("changes the experiment hash only when the clock mode can change results", () => {
    const def = presetById("evaporation");
    assert.ok(def);
    assert.equal(experimentHash(def), experimentHash({ ...def }));
    assert.notEqual(experimentHash(def), experimentHash({ ...def, performanceMode: "fast" }));
    assert.equal(scheduleChangesResults(FULL_SCHEDULE), false);
  });
});

describe("spatial index", () => {
  it("returns the same neighbours in cell order, and can sort them by id", () => {
    const grid = new UniformGrid<{ id: number; x: number; y: number }>(10);
    const bodies = [
      { id: 3, x: 12, y: 12 },
      { id: 1, x: 15, y: 11 },
      { id: 2, x: 40, y: 40 },
    ];
    for (const body of bodies) grid.insert(body);
    const near: typeof bodies = [];
    grid.queryRadius(13, 12, 8, near);
    assert.deepEqual(near.map((body) => body.id), [3, 1]);
    grid.queryRadiusSorted(13, 12, 8, near);
    assert.deepEqual(near.map((body) => body.id), [1, 3]);
  });
});

describe("clock, picture and storage", () => {
  it("keeps a fractional step only in the historical clock", () => {
    const steps: number[] = [];
    const world = {
      paused: false,
      experimentHold: false,
      speed: 1,
      step: (dt: number) => steps.push(dt),
    };
    const full = advancePond(world, 0.016, 0, "full");
    assert.equal(steps.length, 1);
    assert.ok(steps[0]! < 0.01);
    assert.equal(full.acc, 0);
    steps.length = 0;
    const even = advancePond(world, 0.016, 0, "balanced");
    assert.equal(steps.length, 0);
    assert.ok(even.acc > 0);
  });

  it("simplifies the picture without a switch that rewrites bodies", () => {
    assert.equal(visualLod(80, "full"), "individual");
    assert.equal(visualLod(800, "fast"), "simple");
    assert.equal(visualLod(4000, "balanced"), "density");
    assert.equal(paintThisFrame("full", 3), true);
    assert.equal(paintThisFrame("fast", 3), false);
    assert.equal(representationFor(9000, false), "individual");
    assert.equal(representationFor(9000, true), "aggregate");
  });

  it("caps the sandbox tape and leaves a laboratory series whole", () => {
    assert.equal(JOURNAL_CAP, 60);
    assert.equal(LAB_LOG_CAP, 400);
    assert.deepEqual(retainTail([1, 2, 3, 4], 2), [3, 4]);
    assert.equal(seriesCap("display", true, 100), 100);
    assert.equal(seriesCap("raw", true, 100), null);
    assert.equal(seriesCap("archive", false, 100), 400);
  });
});

describe("drift and thresholds", () => {
  it("warns when the carbon book grows and fails on a non-finite state", () => {
    assert.equal(
      classifyDrift([
        { hours: 1, carbon: 1e-4, water: 1e-6, finite: true },
        { hours: 24 * 30, carbon: 0.08, water: 0.05, finite: true },
      ]),
      "WARNING",
    );
    assert.equal(classifyDrift([{ hours: 1, carbon: 0, water: 0, finite: false }]), "FAIL");
    assert.equal(classifyDrift([{ hours: 1, carbon: 1e-6, water: 1e-6, finite: true }]), "PASS");
    assert.equal(gradeSlowdown(10, 10), "PASS");
    assert.equal(gradeSlowdown(12, 10), "WARNING");
    assert.equal(gradeSlowdown(14, 10), "FAIL");
    assert.equal(geometryNeedsRebuild(1, 1.00001), false);
    const dirty = new DirtySet();
    dirty.mark(4);
    assert.equal(dirty.has(4), true);
    assert.equal(simSecondsForHours(24), 48);
  });
});

describe("long run and checkpoints", () => {
  it("stays finite through a simulated day and a week", () => {
    const world = new World(9);
    world.setMode("laboratory");
    world.setProtocolLock(true);
    const marks = [1, 6, 24, 24 * 7];
    const targets = marks.map(simSecondsForHours);
    const points = [];
    let next = 0;
    while (next < targets.length && world.time < targets[targets.length - 1]! + 0.2) {
      world.step(0.2);
      if (world.time + 1e-9 < targets[next]!) continue;
      const books = world.conservation();
      const snap = world.snapshot();
      const issues = world.numerics();
      points.push({
        hours: marks[next]!,
        carbon: books.carbon.residual,
        water: books.water.residual,
        finite:
          Number.isFinite(snap.medium.oxygen) &&
          Number.isFinite(snap.medium.biomassPg) &&
          snap.medium.biomassPg >= 0 &&
          snap.medium.volumeUl >= 0 &&
          !issues.some((issue) => issue.includes("nan") || issue.includes("negative")),
      });
      next++;
    }
    assert.equal(points.length, marks.length);
    assert.equal(classifyDrift(points), "PASS");
    assert.ok(world.snapshot().history.length <= 96);
  });

  it("saves and restores a crowded drop", () => {
    const world = new World(4);
    world.setMode("laboratory");
    world.setProtocolLock(true);
    world.benchFill(1000);
    world.step(0.05);
    const started = performance.now();
    const raw = JSON.stringify(world.capture());
    const saveMs = performance.now() - started;
    const copy = new World(1);
    const loadedAt = performance.now();
    assert.equal(copy.applyCapture(raw), true);
    const loadMs = performance.now() - loadedAt;
    assert.equal(copy.snapshot().counts.total, world.snapshot().counts.total);
    assert.ok(saveMs < 3000);
    assert.ok(loadMs < 3000);
    assert.ok(raw.length > 1000);
  });
});

describe("worker", () => {
  it("matches an in-process replicate and can resume after a fault", async () => {
    const seed = 15;
    const local = new World(seed);
    local.setMode("laboratory");
    local.setProtocolLock(true);
    for (let i = 0; i < 3; i++) local.step(0.1);
    const localView = local.snapshot();
    const worker = openWorker();
    try {
      const ready = await ask(worker, { type: "reset", seed, laboratory: true });
      assert.equal(ready.type, "ready");
      const paused = await ask(worker, { type: "pause" });
      assert.equal(paused.type, "paused");
      const held = await ask(worker, { type: "step", dt: 0.1, count: 2 });
      assert.equal(held.type, "paused");
      await ask(worker, { type: "reset", seed, laboratory: true });
      const shot = await ask(worker, { type: "step", dt: 0.1, count: 3 });
      assert.equal(shot.type, "snapshot");
      if (shot.type !== "snapshot") return;
      assert.equal(shot.cells, localView.counts.total);
      assert.equal(shot.rng, local.rng.state);
      const again = new World(1);
      assert.equal(again.applyCapture(shot.checkpoint), true);
      for (let i = 0; i < 2; i++) again.step(0.1);
      const resumed = await ask(worker, { type: "resume", checkpoint: shot.checkpoint, steps: 2, dt: 0.1 });
      assert.equal(resumed.type, "snapshot");
      if (resumed.type !== "snapshot") return;
      assert.equal(resumed.rng, again.rng.state);
      assert.equal(resumed.cells, again.snapshot().counts.total);
      const fault = await ask(worker, { type: "explode" });
      assert.equal(fault.type, "error");
      if (fault.type === "error") {
        assert.equal(fault.engine, ENGINE);
        assert.ok(fault.checkpoint);
      }
      const stopped = await ask(worker, { type: "stop" });
      assert.equal(stopped.type, "stopped");
      const orphan = await ask(worker, { type: "step", dt: 0.1, count: 1 });
      assert.equal(orphan.type, "error");
    } finally {
      await worker.terminate();
    }
  });
});

describe("scale", () => {
  it("steps a few crowded ponds without a non-finite state", () => {
    const env = benchEnvironment();
    assert.equal(env.fingerprint, SCIENCE_FINGERPRINT);
    for (const count of [100, 500]) {
      const world = new World(6);
      world.setMode("laboratory");
      world.setProtocolLock(true);
      world.benchFill(count);
      const t0 = performance.now();
      for (let i = 0; i < 2; i++) world.step(0.1);
      const ms = (performance.now() - t0) / 2;
      const snap = world.snapshot();
      assert.ok(Number.isFinite(snap.medium.oxygen));
      assert.ok(snap.medium.biomassPg >= 0);
      assert.ok(ms < 250, `шаг ${count}: ${ms.toFixed(1)} мс`);
      assert.equal(gradeSlowdown(STEP_BASELINE_MS, STEP_BASELINE_MS), "PASS");
    }
  });
});

describe("buffers", () => {
  it("does not let the tape or the history grow without a bound", () => {
    const world = new World(8);
    world.setMode("laboratory");
    world.setProtocolLock(true);
    for (let i = 0; i < 40; i++) world.step(0.2);
    const snap = world.snapshot();
    assert.ok(snap.history.length <= 96);
    assert.ok(snap.journal.length <= 12);
    assert.ok(snap.events.length <= 14);
    for (let i = 0; i < 12; i++) {
      const extra = new World(20 + i);
      extra.step(0.05);
    }
  });
});
