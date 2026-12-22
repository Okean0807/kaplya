import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ScalarField } from "../physics/diffusion.ts";
import { ChemicalEnvironment } from "./environment.ts";
import { PIPETTE_DOSES, PIPETTE_MAX_MEAN, SUBSTANCES, type BaseSubstanceId, pipetteSubstances, rampRgb, substanceByView, substanceOf, type SubstanceId } from "./substances.ts";
import { ExperimentRunner, experimentHash } from "../lab/runner.ts";
import { PHASE11_PRESET_IDS, PHASE12_PRESET_IDS, PHASE13_PRESET_IDS, headlineExperiment, presetById, presetList } from "../lab/presets.ts";
import { PHASE18_PRESET_IDS } from "../lab/presets-phase18.ts";
import { MEASUREMENTS } from "../lab/measure.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { sliceColor, fieldMeta, transferOf } from "../../view3d/volume.ts";
import { CX, CY, World } from "../world.ts";
import { conservation } from "../world/views.ts";

/**
 * Stage A1: the substance registry carries exactly the numbers that used to be literals, and the pipette books what it adds.
 * The values below were captured BEFORE the registry existed; they must never be edited to make a test pass.
 */

const DT = 1 / 30;
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step(DT);
};
const json = (w: World) => JSON.stringify(w.capture());

// literals of the former ChemicalEnvironment constructor: [diffusion, fill]
const FORMER: Record<string, [number, number]> = {
  oxygen: [2000, 0.72],
  carbonDioxide: [1800, 0.3],
  doc: [800, 0.24],
  ammonium: [1600, 0.22],
  nitrate: [1500, 0.18],
  phosphate: [1100, 0.3],
  dissolvedSolids: [1400, 0.18],
  eps: [220, 0],
  signalA: [900, 0],
  signalB: [900, 0],
  signalC: [900, 0],
};

describe("substance registry", () => {
  it("lists every diffused ChemicalEnvironment field, and only those", () => {
    const env = new ChemicalEnvironment();
    const fields = Object.keys(env).filter((k) => (env as unknown as Record<string, unknown>)[k] instanceof ScalarField).sort();
    // Phase 11: lazy substances have no field until the first dose, so they are not in the constructor's fields
    assert.deepEqual(SUBSTANCES.filter((s) => !s.lazy).map((s) => s.id).sort(), fields);
    assert.deepEqual(Object.keys(FORMER).sort(), fields);
    for (const s of SUBSTANCES.filter((x) => !x.lazy)) assert.equal(env.fieldById(s.id as BaseSubstanceId), (env as unknown as Record<string, ScalarField>)[s.id]);
  });

  it("keeps the former diffusion coefficients and reference concentrations", () => {
    const env = new ChemicalEnvironment();
    for (const [id, [diffusion, fill]] of Object.entries(FORMER)) {
      const def = substanceOf(id);
      assert.ok(def, id);
      assert.equal(def.diffusionUm2PerS, diffusion, `${id} diffusion`);
      assert.equal(def.reference, fill, `${id} reference`);
      const field = env.fieldById(id as BaseSubstanceId);
      assert.equal(field.diffusion, diffusion);
      assert.ok(field.values.every((v) => v === fill), `${id} starts at ${fill}`);
    }
  });

  it("describes every substance completely", () => {
    for (const s of SUBSTANCES) {
      assert.ok(s.name && s.formula && s.unit && s.unitNote.length > 20, s.id);
      assert.ok(s.display.range[1] > s.display.range[0], s.id);
      assert.ok(s.assumptions.length > 0 && s.assumptions.every((a) => ASSUMPTIONS.some((x) => x.id === a)), `${s.id} assumptions exist`);
      assert.equal(s.pipette, s.kind !== "signal" && s.kind !== "matrix", `${s.id} pipette follows kind`);
      assert.equal(s.volatile, s.kind === "gas", `${s.id} volatile follows kind`);
    }
    assert.deepEqual(pipetteSubstances().map((s) => s.id), ["oxygen", "carbonDioxide", "doc", "ammonium", "nitrate", "phosphate", "dissolvedSolids", "glucose", "antibiotic", "copper", "acid", "base", "bicarbonate", "peroxide", "chelator", "hardness"]);
    assert.ok(ASSUMPTIONS.some((a) => a.id === "A010"));
  });

  it("2D and 3D palettes reproduce the former per-field formulas exactly", () => {
    const r = Math.round;
    const former: Record<string, (t: number) => [number, number, number]> = {
      oxygen: (t) => [r(80 + 40 * (1 - t)), r(40 + 150 * t), r(70 + 140 * t)],
      co2: (t) => [r(120 + 100 * t), r(110 - 40 * t), r(40 + 20 * (1 - t))],
      doc: (t) => [r(70 + 40 * t), r(90 + 120 * t), r(40 + 20 * t)],
      eps: (t) => [r(40 + 30 * t), r(90 + 80 * t), r(70 + 40 * t)],
      signal: (t) => [r(180 + 40 * t), r(80 + 60 * (1 - t)), 210],
    };
    for (const [view, fn] of Object.entries(former)) {
      const sub = substanceByView(view);
      assert.ok(sub, view);
      for (let i = 0; i <= 1000; i++) {
        const t = i / 1000;
        assert.deepEqual(rampRgb(sub.display.palette, t), fn(t), `${view} t=${t}`);
        assert.deepEqual(sliceColor(view, t).slice(0, 3), fn(t), `${view} slice t=${t}`);
      }
    }
  });

  it("3D ranges and transfer functions are the former ones", () => {
    const meta = (k: string) => {
      const m = fieldMeta(k);
      return [m.label, m.unit, m.lo, m.hi, m.digits];
    };
    assert.deepEqual(meta("oxygen"), ["O₂", "отн. ед.", 0.3, 1.0, 2]);
    assert.deepEqual(meta("co2"), ["CO₂", "отн. ед.", 0, 0.6, 2]);
    assert.deepEqual(meta("doc"), ["DOC", "отн. ед.", 0, 0.5, 2]);
    assert.deepEqual(meta("eps"), ["EPS", "отн. ед.", 0, 0.05, 3]);
    assert.deepEqual(meta("signal"), ["Сигнал", "отн. ед.", 0, 0.02, 3]);
    assert.deepEqual(transferOf("oxygen"), { low: [0.1, 0.25, 0.4], high: [0.35, 0.85, 1.0], gain: 2.3, curve: 1.6, diverging: false, cloud: 0.25 });
    assert.deepEqual(transferOf("co2"), { low: [0.3, 0.3, 0.1], high: [0.85, 0.6, 0.2], gain: 2.6, curve: 1.4, diverging: false, cloud: 0.5 });
    assert.deepEqual(transferOf("doc"), { low: [0.5, 0.3, 0.05], high: [1.0, 0.72, 0.18], gain: 3.2, curve: 1.3, diverging: false, cloud: 0.7 });
    assert.deepEqual(transferOf("signal"), { low: [0.5, 0.2, 0.7], high: [1.0, 0.45, 0.95], gain: 3.2, curve: 1.2, diverging: false, cloud: 0.6 });
    assert.equal(transferOf("ph").diverging, true);
  });

  it("lab measurement names for dissolved substances come from the registry unchanged", () => {
    const name = (id: string) => MEASUREMENTS.find((m) => m.id === id)?.name;
    assert.deepEqual([name("oxygen"), name("co2"), name("doc"), name("eps")], ["O₂", "CO₂", "DOC", "EPS"]);
  });
});

describe("existing presets are untouched", () => {
  const pinned = JSON.parse(readFileSync(new URL("../lab/preset-hashes.fixture.json", import.meta.url), "utf8")) as Record<string, string>;

  it("experimentHash of every earlier preset equals the value captured before stage A1", () => {
    const all = new Map([...presetList(), headlineExperiment()].map((p) => [p.id, p]));
    assert.equal(Object.keys(pinned).length, 21);
    for (const [id, hash] of Object.entries(pinned)) {
      const def = all.get(id);
      assert.ok(def, id);
      assert.equal(experimentHash(def), hash, id);
    }
  });

  it("the new phosphate pair is the only addition (besides the Phase 11 families, pinned in phase11.test.ts)", () => {
    const ids = presetList().map((p) => p.id).filter((id) => !(id in pinned) && !PHASE11_PRESET_IDS.includes(id) && !PHASE12_PRESET_IDS.includes(id) && !PHASE13_PRESET_IDS.includes(id) && !PHASE18_PRESET_IDS.includes(id));
    assert.deepEqual(ids.sort(), ["phosphate-pulse", "phosphate-pulse-control"]);
  });
});

function labWorld(seed = 5) {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  return w;
}

describe("pipette", () => {
  const books = (w: World) => ({ ...w.chemicals.books });

  it("books the added amount per element: C, N, P and O₂", () => {
    const cases: [SubstanceId, "carbonIn" | "nitrogenIn" | "phosphorusIn" | "oxygenIn" | null][] = [
      ["doc", "carbonIn"],
      ["carbonDioxide", "carbonIn"],
      ["ammonium", "nitrogenIn"],
      ["nitrate", "nitrogenIn"],
      ["phosphate", "phosphorusIn"],
      ["oxygen", "oxygenIn"],
      ["dissolvedSolids", null],
    ];
    for (const [id, key] of cases) {
      const w = labWorld();
      run(w, 10);
      const before = books(w);
      const amount = 0.02 * w.geometry.volumeUl;
      const got = w.addSubstance(id, amount, CX + 20, CY - 10);
      assert.ok(Math.abs(got - amount) < 1e-9 * Math.max(1, amount), `${id} booked ${got} of ${amount}`);
      const after = books(w);
      for (const k of ["carbonIn", "nitrogenIn", "phosphorusIn", "oxygenIn"] as const) {
        const d = after[k] - before[k];
        if (k === key) assert.ok(Math.abs(d - amount) < 1e-9, `${id}: ${k} rose by ${d}, expected ${amount}`);
        else assert.equal(d, 0, `${id}: ${k} must not move`);
      }
      assert.equal(after.carbonOut, before.carbonOut);
    }
  });

  it("the matter audit stays converged after a pipette and a run of steps", () => {
    const w = labWorld(3);
    run(w, 20);
    for (const id of ["phosphate", "ammonium", "doc", "oxygen"] as const) w.addSubstance(id, 0.03 * w.geometry.volumeUl, CX, CY);
    run(w, 60);
    const c = conservation(w);
    for (const k of ["carbon", "nitrogen", "phosphorus"] as const) assert.ok(Math.abs(c[k].residual) < 5e-3, `${k} residual ${c[k].residual}`);
    assert.ok(c.phosphorus.input > 0 && c.nitrogen.input > 0);
  });

  it("a closed world without the pipette still conserves carbon, and a pipette does not break it", () => {
    for (const pulse of [false, true]) {
      const w = labWorld(3);
      run(w, 20);
      if (pulse) w.addSubstance("doc", 0.03 * w.geometry.volumeUl, CX, CY);
      run(w, 40);
      const c = conservation(w);
      assert.ok(Math.abs(c.carbon.residual) < 5e-3, `pulse=${pulse} carbon ${c.carbon.residual}`);
      assert.equal(w.exchange, "closed");
      if (!pulse) assert.equal(c.carbon.input, 0);
    }
  });

  it("is deterministic and takes no random numbers", () => {
    const a = labWorld(9);
    const b = labWorld(9);
    run(a, 15);
    run(b, 15);
    const rng = a.rng.state;
    a.addSubstance("phosphate", 0.04 * a.geometry.volumeUl, CX + 30, CY + 5, 40);
    assert.equal(a.rng.state, rng, "rng state unchanged by the pipette");
    b.addSubstance("phosphate", 0.04 * b.geometry.volumeUl, CX + 30, CY + 5, 40);
    assert.deepEqual(a.chemicals.phosphate.values, b.chemicals.phosphate.values);
    run(a, 40);
    run(b, 40);
    assert.equal(json(a), json(b));
    // a repeat on a fresh world gives the same field at the same moment
    const c = labWorld(9);
    const d = labWorld(9);
    run(c, 15);
    run(d, 15);
    c.addSubstance("phosphate", 0.04 * c.geometry.volumeUl, CX + 30, CY + 5, 40);
    d.addSubstance("phosphate", 0.04 * d.geometry.volumeUl, CX + 30, CY + 5, 40);
    assert.deepEqual(c.chemicals.phosphate.values, d.chemicals.phosphate.values);
  });

  it("changes nothing in the trajectory while unused: a world with the code and no call equals the golden path", () => {
    const a = new World(7);
    const b = new World(7);
    run(a, 60);
    b.addSubstance("signalA" as SubstanceId, 1, CX, CY);
    b.addSubstance("phosphate", -1, CX, CY);
    b.addSubstance("phosphate", 1, 0, 0);
    run(b, 60);
    assert.equal(json(a), json(b), "refused calls leave no trace");
  });

  it("refuses signals, matrix, bad amounts and points outside the drop; caps the dose", () => {
    const w = labWorld();
    const v = w.geometry.volumeUl;
    assert.equal(w.addSubstance("signalA", 0.01 * v, CX, CY), 0);
    assert.equal(w.addSubstance("eps", 0.01 * v, CX, CY), 0);
    assert.equal(w.addSubstance("phosphate", 0, CX, CY), 0);
    assert.equal(w.addSubstance("phosphate", Number.NaN, CX, CY), 0);
    assert.equal(w.addSubstance("phosphate", 0.01 * v, 0, 0), 0, "outside the drop");
    const big = w.addSubstance("phosphate", 100 * v, CX, CY);
    assert.ok(Math.abs(big - PIPETTE_MAX_MEAN * v) < 1e-9, `capped to ${PIPETTE_MAX_MEAN} of the mean: ${big}`);
    assert.ok(PIPETTE_DOSES.every((d) => d <= PIPETTE_MAX_MEAN));
  });

  it("puts the substance in a few cells around the point and keeps the rest", () => {
    const w = labWorld();
    const before = Float64Array.from(w.chemicals.phosphate.values);
    w.addSubstance("phosphate", 0.04 * w.geometry.volumeUl, CX, CY, w.geometry.heightUm * 0.5);
    const raised = [...w.chemicals.phosphate.values].filter((v, i) => v > before[i]! + 1e-12).length;
    assert.ok(raised >= 6 && raised <= 5 * 5 * 5, `${raised} cells raised`);
    const peak = Math.max(...w.chemicals.phosphate.values);
    assert.ok(peak > before[0]! * 2, "visible peak");
    assert.ok(w.chemicals.phosphate.values.every((v) => v >= before[0]! - 1e-12));
  });

  it("salt from the pipette raises the drop's salinity", () => {
    const w = labWorld();
    const s0 = w.salt;
    w.addSubstance("dissolvedSolids", 0.04 * w.geometry.volumeUl, CX, CY);
    assert.ok(w.salt > s0);
  });

  it("a state after a pipette is saved and continued exactly", () => {
    for (const make of [() => labWorld(4), () => new World(4)]) {
      const a = make();
      run(a, 30);
      a.addSubstance("phosphate", 0.04 * a.geometry.volumeUl, CX + 10, CY - 20);
      a.addSubstance("oxygen", 0.02 * a.geometry.volumeUl, CX - 25, CY + 15, 10);
      run(a, 10);
      const saved = json(a);
      const b = new World(999);
      assert.equal(b.applyCapture(saved), true);
      assert.equal(json(b), saved);
      assert.deepEqual(b.chemicals.books, a.chemicals.books);
      let done = 0;
      for (const mark of [1, 40, 120]) {
        run(a, mark - done);
        run(b, mark - done);
        done = mark;
        assert.equal(b.rng.state, a.rng.state, `rng after ${mark}`);
        assert.equal(json(b), json(a), `capture after ${mark}`);
      }
    }
  });
});

describe("lab intervention ADD_SUBSTANCE", () => {
  it("the pulse preset raises phosphate over the control", () => {
    const finish = (id: string) => {
      const base = presetById(id);
      assert.ok(base, id);
      const def = { ...structuredClone(base), replicates: 1, checkpointEvery: 0, duration: 15 };
      const r = new ExperimentRunner();
      r.definition = def;
      const w = new World(1);
      r.start(w);
      let guard = 0;
      while (r.status === "running" && guard++ < 20000) r.advance(w, 8);
      assert.equal(r.status, "done");
      return { p: w.chemicals.phosphate.mean(), books: w.chemicals.books.phosphorusIn, v: w.geometry.volumeUl };
    };
    const control = finish("phosphate-pulse-control");
    const pulse = finish("phosphate-pulse");
    assert.equal(control.books, 0);
    assert.ok(Math.abs(pulse.books - 0.04 * pulse.v) < 1e-6, `input ${pulse.books} of ${0.04 * pulse.v}`);
    assert.ok(pulse.p > control.p + 0.02, `phosphate ${pulse.p} vs ${control.p}`);
  });

  it("an unknown substance is ignored", () => {
    const w = labWorld();
    const before = json(w);
    // same path as the runner uses
    assert.equal(w.addSubstance("nope" as SubstanceId, 1, CX, CY), 0);
    assert.equal(json(w), before);
  });
});
