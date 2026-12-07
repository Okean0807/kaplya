import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ExperimentRunner } from "./lab/runner.ts";
import { presetById } from "./lab/presets.ts";
import { PRESETS, World } from "./world.ts";

/**
 * Stage R: capture() -> applyCapture() must continue exactly as an uninterrupted run.
 * Comparisons are on the full capture JSON (not a hash) plus the rng state.
 */

const DT = 1 / 30;

function lab(seed: number) {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  return w;
}

function run(w: World, steps: number) {
  for (let i = 0; i < steps; i++) w.step(DT);
}

const json = (w: World) => JSON.stringify(w.capture());

describe("exact resume", () => {
  const makers: [string, (seed: number) => World][] = [
    ["sandbox", (s) => new World(s)],
    ["laboratory", lab],
  ];
  for (const [kind, make] of makers) {
    for (const seed of [1, 7, 42]) {
      it(`${kind} seed ${seed}: continues identically after 1, 50 and 300 steps`, () => {
        const a = make(seed);
        run(a, 150);
        const saved = json(a);
        const b = new World(999);
        assert.equal(b.applyCapture(saved), true);
        assert.equal(json(b), saved, "restored world re-captures to the same JSON");
        let done = 0;
        for (const mark of [1, 50, 300]) {
          run(a, mark - done);
          run(b, mark - done);
          done = mark;
          assert.equal(b.rng.state, a.rng.state, `rng after ${mark}`);
          assert.equal(json(b), json(a), `capture after ${mark} steps`);
        }
      });
    }
  }

  it("keeps sleeping cells and attached parasites through a save", () => {
    const a = new World(7);
    a.sow(PRESETS.parasite, 560, 520);
    a.sow(PRESETS.spore, 470, 560);
    a.beginDrying();
    let found = false;
    for (let i = 0; i < 1500 && !found; i++) {
      a.step(DT);
      const live = a.orgs.filter((o) => !o.dead);
      found = live.some((o) => o.dormant) && live.some((o) => o.host >= 0 && o.hostX !== 0);
    }
    assert.ok(found, "the scenario must produce dormant cells and an attached parasite");
    const before = a.orgs.filter((o) => !o.dead && (o.dormant || o.host >= 0)).map((o) => ({ id: o.id, dormant: o.dormant, host: o.host, hostX: o.hostX, hostY: o.hostY }));
    const saved = json(a);
    const b = new World(3);
    assert.equal(b.applyCapture(saved), true);
    const after = b.orgs.filter((o) => !o.dead && (o.dormant || o.host >= 0)).map((o) => ({ id: o.id, dormant: o.dormant, host: o.host, hostX: o.hostX, hostY: o.hostY }));
    assert.deepEqual(after, before);
    run(a, 50);
    run(b, 50);
    assert.equal(json(b), json(a));
  });

  it("keeps toxins, puffs, sparks, parcels and the water and matter books", () => {
    const a = new World(7);
    run(a, 80);
    a.dropToxin(520, 480);
    run(a, 40);
    const b = new World(5);
    assert.equal(b.applyCapture(json(a)), true);
    assert.ok(a.toxins.length > 0);
    assert.deepEqual(b.toxins, a.toxins);
    assert.deepEqual(b.puffs, a.puffs);
    assert.deepEqual(b.sparks, a.sparks);
    assert.deepEqual(b.parcels, a.parcels);
    assert.deepEqual(b.water, a.water);
    assert.deepEqual(b.chemicals.books, a.chemicals.books);
    assert.deepEqual(b.geometry, a.geometry);
  });

  it("round trips twice to the same JSON", () => {
    for (const make of [() => new World(1), () => new World(42), () => lab(7)]) {
      const a = make();
      run(a, 200);
      const one = json(a);
      const b = new World(11);
      assert.equal(b.applyCapture(one), true);
      const two = json(b);
      const c = new World(12);
      assert.equal(c.applyCapture(two), true);
      assert.equal(two, one);
      assert.equal(json(c), one);
    }
  });

  it("laboratory runner: a checkpoint and resume equals the uninterrupted run", () => {
    for (const id of ["lifecycle", "biofilm"]) {
      const base = presetById(id);
      assert.ok(base, id);
      const def = { ...structuredClone(base), replicates: 1, checkpointEvery: 0 };
      const finish = (r: ExperimentRunner, w: World) => {
        let guard = 0;
        while (r.status === "running" && guard++ < 10000) r.advance(w, 8);
      };

      const whole = new ExperimentRunner();
      whole.definition = structuredClone(def);
      const worldA = new World(1);
      whole.start(worldA);
      whole.advance(worldA, 25);
      const cp = whole.checkpoint();
      assert.ok(cp);
      finish(whole, worldA);

      const resumed = new ExperimentRunner();
      resumed.definition = structuredClone(def);
      const worldB = new World(1);
      assert.equal(resumed.restore(cp, worldB), true);
      resumed.resume();
      finish(resumed, worldB);

      assert.equal(worldB.rng.state, worldA.rng.state, `${id}: rng`);
      assert.equal(json(worldB), json(worldA), `${id}: final world`);
      assert.equal(resumed.result?.replicates[0]?.stateHash, whole.result?.replicates[0]?.stateHash, `${id}: state hash`);
    }
  });
});

describe("old save formats", () => {
  const fixture = readFileSync(new URL("./fixtures/save-v4-seed7-200.json", import.meta.url), "utf8");

  function finite(w: World) {
    for (const o of w.orgs) {
      if (o.dead) continue;
      for (const v of [o.x, o.y, o.vx, o.vy, o.energy, o.age, o.radius, o.biomass, o.hue]) assert.ok(Number.isFinite(v));
    }
    assert.ok(Number.isFinite(w.time));
    assert.ok(Number.isFinite(w.chemicals.oxygen.mean()));
  }

  it("loads capture() of World(7) after 200 steps taken before stage R, and steps", () => {
    const data = JSON.parse(fixture) as { v: number; exact?: unknown };
    assert.equal(data.v, 4);
    assert.equal(data.exact, undefined, "the fixture predates the exact block");
    const w = new World(2);
    assert.equal(w.applyCapture(fixture), true);
    assert.equal(w.orgs.filter((o) => !o.dead).length, (JSON.parse(fixture) as { orgs: unknown[] }).orgs.length);
    for (const o of w.orgs) {
      assert.ok(o.domain === "prokaryote" || o.domain === "eukaryote", `inferred domain for org ${o.id}: ${o.domain}`);
    }
    run(w, 300);
    finite(w);
    // the old save has no exact block: it still loads, and from here on the new save is exact
    const again = new World(3);
    assert.equal(again.applyCapture(json(w)), true);
    run(w, 40);
    run(again, 40);
    assert.equal(json(again), json(w));
  });

  it("preserves explicit cell domain (A017) across capture and applyCapture", () => {
    const a = new World(7);
    a.sow(PRESETS.scavenger, 520, 500);
    a.sow(PRESETS.algae, 480, 500);
    run(a, 60);
    const before = a.orgs.filter((o) => !o.dead).map((o) => [o.id, o.domain]);
    assert.ok(before.some(([, d]) => d === "prokaryote") && before.some(([, d]) => d === "eukaryote"));
    const b = new World(99);
    assert.equal(b.applyCapture(json(a)), true);
    const after = b.orgs.filter((o) => !o.dead).map((o) => [o.id, o.domain]);
    assert.deepEqual(after, before);
  });

  it("loads the fixture as v2 without genes, chemistry, phages or hgt", () => {
    const data = JSON.parse(fixture) as Record<string, unknown>;
    data.v = 2;
    for (const k of ["chem", "phages", "hgt", "spores", "microClock", "hgtClock", "arriveClock", "lastHgt", "rateClock", "birthCap"]) delete data[k];
    for (const o of data.orgs as Record<string, unknown>[]) {
      for (const k of ["genes", "phys", "infection", "dormant", "hostX", "hostY", "radius", "biomass"]) delete o[k];
    }
    const w = new World(2);
    assert.equal(w.applyCapture(JSON.stringify(data)), true);
    run(w, 60);
    finite(w);
  });
});
