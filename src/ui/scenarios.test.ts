import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { canonical, fnv1a } from "../sim/lab/hash.ts";
import { presetList } from "../sim/lab/presets.ts";
import { PHASE18_PRESET_IDS } from "../sim/lab/presets-phase18.ts";
import { FINGERPRINT_DT } from "../sim/perf/baselines.ts";
import { World } from "../sim/world.ts";
import { ENVIRONMENT_PROFILES } from "./environment-profiles.ts";
import {
  SCENARIOS,
  SCENARIO_MODE_LABELS,
  SCENARIO_STATUS_LABELS,
  createRun,
  dueEvents,
  evaluate,
  scenarioOf,
  scenarioProgressEqual,
  startScenario,
  tickScenario,
  type Scenario,
} from "./scenarios.ts";

const BANNED_CLAIMS_RE =
  /(физически точн|реалистичн|доказывает биолог|как в природе|настоящая биолог|верифицирован|calibrated against real|true to nature|physically exact)/i;

describe("v1.2 challenge scenarios", () => {
  it("registers 6 unique valid scenarios across all 3 modes with ascending events", () => {
    assert.equal(SCENARIOS.length, 6);
    const ids = new Set(SCENARIOS.map((s) => s.id));
    assert.equal(ids.size, 6);
    const modes = new Set(SCENARIOS.map((s) => s.mode));
    assert.deepEqual([...modes].sort(), ["crisis", "survival", "whatif"]);

    const profileIds = new Set(ENVIRONMENT_PROFILES.map((p) => p.id));
    for (const sc of SCENARIOS) {
      assert.ok(profileIds.has(sc.profile), sc.id);
      assert.ok(sc.durationS > 0, sc.id);
      assert.ok(SCENARIO_MODE_LABELS[sc.mode]);
      assert.equal(BANNED_CLAIMS_RE.test(`${sc.title} ${sc.summary}`), false, sc.id);
      let prevAt = 0;
      for (const ev of sc.events) {
        assert.ok(ev.atS > prevAt && ev.atS < sc.durationS, `${sc.id} event ${ev.label}`);
        assert.equal(BANNED_CLAIMS_RE.test(ev.label), false, ev.label);
        prevAt = ev.atS;
      }
      assert.equal(scenarioOf(sc.id)?.id, sc.id);
    }
    assert.ok(
      SCENARIO_STATUS_LABELS.won && SCENARIO_STATUS_LABELS.lost && SCENARIO_STATUS_LABELS.finished,
    );
  });

  it("evaluates dueEvents, pause invariance, outcomes and settled terminal lock", () => {
    const sc: Scenario = {
      id: "test-sc",
      mode: "crisis",
      title: "Test",
      summary: "Test",
      profile: "glass-slide",
      durationS: 60,
      events: [
        { atS: 10, action: { kind: "disturb", disturbance: "drying" }, label: "E1" },
        { atS: 20, action: { kind: "disturb", disturbance: "rehydration" }, label: "E2" },
      ],
      goal: { kind: "survive", minFraction: 0.5 },
    };
    const run = createRun(sc, { time: 100, alive: 20 });

    const pausedDue = dueEvents(sc, run, 100);
    assert.equal(pausedDue.events.length, 0);
    assert.equal(pausedDue.nextEvent, 0);

    const bothDue = dueEvents(sc, run, 125);
    assert.deepEqual(
      bothDue.events.map((e) => e.label),
      ["E1", "E2"],
    );
    assert.equal(bothDue.nextEvent, 2);

    assert.equal(evaluate(sc, run, { time: 130, alive: 15 }).status, "running");
    assert.equal(evaluate(sc, run, { time: 160, alive: 10 }).status, "won");
    assert.equal(evaluate(sc, run, { time: 160, alive: 9 }).status, "lost");
    assert.equal(evaluate(sc, run, { time: 120, alive: 0 }).status, "lost");

    const observeSc: Scenario = { ...sc, goal: { kind: "observe" } };
    assert.equal(evaluate(observeSc, run, { time: 160, alive: 0 }).status, "finished");

    const lockedRun = {
      ...run,
      nextEvent: 2,
      settled: { status: "lost" as const, elapsedS: 60, aliveFraction: 0.2 },
    };
    const afterRecovery = evaluate(sc, lockedRun, { time: 190, alive: 50 });
    assert.equal(afterRecovery.status, "lost");
    assert.equal(afterRecovery.aliveFraction, 0.2);
    assert.equal(afterRecovery.nextLabel, null);
    assert.equal(
      scenarioProgressEqual(afterRecovery, evaluate(sc, lockedRun, { time: 200, alive: 80 })),
      true,
    );
  });

  it("runs all 6 scenarios on a dry World to completion without crashing or flipping status", () => {
    for (const sc of SCENARIOS) {
      const world = new World(1);
      let run = startScenario(world, sc, 42);
      assert.ok(run.startAlive > 0, `${sc.id} startAlive=${run.startAlive}`);

      const steps = Math.ceil(sc.durationS / FINGERPRINT_DT) + 2;
      let progress = tickScenario(world, sc, run).progress;
      for (let i = 0; i < steps; i++) {
        world.step(FINGERPRINT_DT);
        const ticked = tickScenario(world, sc, run);
        run = ticked.run;
        progress = ticked.progress;
        if (progress.status !== "running") break;
      }
      assert.notEqual(progress.status, "running", `${sc.id} did not settle`);
      assert.ok(run.settled, `${sc.id} settled missing`);
      const settledStatus = progress.status;
      const firedCount = progress.firedLabels.length;

      for (let i = 0; i < 20; i++) {
        world.step(FINGERPRINT_DT);
        const after = tickScenario(world, sc, run);
        run = after.run;
        assert.equal(after.progress.status, settledStatus, `${sc.id} status flipped`);
        assert.equal(after.progress.firedLabels.length, firedCount, `${sc.id} extra event fired`);
      }
    }
  });

  it("is deterministic across separate World instances for antibiotic-wave and heat-drying", () => {
    for (const id of ["antibiotic-wave", "heat-drying"] as const) {
      const sc = scenarioOf(id);
      assert.ok(sc);
      const execute = () => {
        const w = new World(1);
        let run = startScenario(w, sc, 42);
        const steps = Math.ceil(sc.durationS / FINGERPRINT_DT) + 2;
        let progress = tickScenario(w, sc, run).progress;
        for (let i = 0; i < steps; i++) {
          w.step(FINGERPRINT_DT);
          const ticked = tickScenario(w, sc, run);
          run = ticked.run;
          progress = ticked.progress;
        }
        return {
          status: progress.status,
          aliveFraction: progress.aliveFraction,
          firedLabels: progress.firedLabels,
          countsHash: fnv1a(canonical(w.snapshot().counts)),
        };
      };
      assert.deepEqual(execute(), execute(), id);
    }
  });

  it("preserves 57 lab presets and stays free of RNG, lazy fields and banned claims", () => {
    assert.equal(presetList().filter((p) => !PHASE18_PRESET_IDS.includes(p.id)).length, 57);
    const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
    for (const rel of ["ui/scenarios.ts", "components/hud/scenario-panel.tsx"]) {
      const src = read(rel);
      assert.equal(/simRandom|Math\.random|ensureLazy|ensureGenes|countNear/.test(src), false, rel);
      assert.equal(BANNED_CLAIMS_RE.test(src), false, rel);
    }
  });
});
