/** A077: water that runs off an open drop takes along what is dissolved in it. Slime stays, and the books see every share leave. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { enableBlood } from "./blood/blood.ts";
import { ChemicalEnvironment } from "./chemistry/environment.ts";
import type { SubstanceId } from "./chemistry/substances.ts";
import { geometryFromVolumeUl } from "./physics/droplet.ts";
import { ASSUMPTIONS } from "./validate/registry.ts";
import { World } from "./world.ts";

const DT = 1 / 30;
const run = (w: World, seconds: number, weather?: World["weather"]) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    if (weather) {
      w.weather = weather;
      w.weatherLeft = 60;
    }
    w.step(DT);
  }
  return w;
};
const near = (got: number, want: number, eps: number, what: string) => assert.ok(Math.abs(got - want) <= eps, `${what}: ${got} instead of ${want}`);
const POURED: readonly SubstanceId[] = ["glucose", "bicarbonate", "base", "hardness", "peroxide", "antibiotic", "copper"];
const pour = (w: World) => {
  for (const id of POURED) w.chemicals.addSubstanceUniform(id, 0.05 * w.geometry.volumeUl, w.geometry.volumeUl);
};
const balanced = (w: World) => {
  const m = w.conservation();
  for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) near(m[key].residual, 0, 1e-9, key);
  const lazy = w.lazyBalance();
  if (!lazy) return;
  near(lazy.antibiotic, 0, 1e-12, "antibiotic");
  near(lazy.copper, 0, 1e-12, "copper");
  for (const [id, gap] of Object.entries(w.chemicals.lazy!.reagentResiduals(w.geometry.volumeUl))) near(gap, 0, 1e-12, id);
};
/** Pool units of everything that the water carries, and of the slime that it does not. */
const held = (w: World) => {
  const c = w.chemicals;
  const v = w.geometry.volumeUl;
  const f = c.lazy?.fields ?? {};
  const dissolved = { doc: c.doc, ammonium: c.ammonium, nitrate: c.nitrate, phosphate: c.phosphate, solids: c.dissolvedSolids, signalA: c.signalA, signalB: c.signalB, signalC: c.signalC, ...f };
  const out: Record<string, number> = { salt: w.salt * v, mineral: w.mineralRich * v, organic: w.organic * v };
  for (const [id, field] of Object.entries(dissolved)) if (field) out[id] = field.mean() * v;
  return { dissolved: out, eps: c.eps.mean() * v, silt: w.silt * v };
};
/** A drop with something of everything in it. */
const rich = (seed = 7) => {
  const w = run(new World(seed), 2);
  pour(w);
  for (const f of [w.chemicals.eps, w.chemicals.signalA, w.chemicals.signalB, w.chemicals.signalC]) {
    w.chemicals.books.carbonIn += f.shiftMean(0.04) * w.geometry.volumeUl;
  }
  balanced(w);
  return w;
};
/** A quarter of the drop leaves at once: over the edge, or into the air. */
const lose = (w: World, way: "runoff" | "air") => {
  const v = w.geometry.volumeUl;
  const next = geometryFromVolumeUl(v * 0.75, w.contactAngle);
  const gone = v - next.volumeUl;
  if (way === "air") w.commitGeometry(next, true, gone);
  else w.commitGeometry(next, true, 0, 0, gone);
};

describe("A077: the runoff takes the dissolved", () => {
  it("every dissolved substance loses the share of the water, slime and silt lose nothing", () => {
    const w = rich();
    const before = held(w);
    lose(w, "runoff");
    const after = held(w);
    for (const [id, mass] of Object.entries(before.dissolved)) {
      assert.ok(mass > 0, id);
      near(after.dissolved[id]! / mass, 0.75, 1e-6, id);
    }
    near(after.eps, before.eps, 1e-12, "eps");
    near(after.silt, before.silt, 1e-12, "silt");
    balanced(w);
  });

  it("so the water that is left is no saltier, while evaporation leaves everything in the drop", () => {
    const [wet, dry] = [rich(), rich()];
    const { salt } = wet;
    const mass = held(dry);
    lose(wet, "runoff");
    lose(dry, "air");
    near(wet.salt, salt, 1e-6, "runoff");
    near(dry.salt, salt / 0.75, 1e-6, "evaporation");
    for (const [id, m] of Object.entries(held(dry).dissolved)) near(m, mass.dissolved[id]!, 1e-9, id);
    near(held(dry).eps, mass.eps, 1e-12, "eps");
    balanced(dry);
  });

  it("the books name what left: carbon, nitrogen, phosphorus and the oxygen of peroxide", () => {
    const env = new ChemicalEnvironment();
    const v = 5;
    for (const id of ["glucose", "bicarbonate", "peroxide"] as const) env.addSubstanceUniform(id, 1, v);
    env.signalA.shiftMean(0.02);
    env.mark(v, 0);
    const c = (env.doc.mean() + env.signalMass() + env.lazy!.fields.glucose!.mean() + env.lazy!.fields.bicarbonate!.mean()) * v;
    const n = env.nitrogenMean() * v;
    const p = env.phosphate.mean() * v;
    const o = env.lazy!.fields.peroxide!.mean() * v;
    env.runOff(0.4, v);
    near(env.books.carbonOut, c * 0.4, 1e-12, "C");
    near(env.books.nitrogenOut, n * 0.4, 1e-12, "N");
    near(env.books.phosphorusOut, p * 0.4, 1e-12, "P");
    near(env.books.oxygenOut, o * 0.4, 1e-12, "O");
    for (const [key, gap] of Object.entries(env.audit(v, 0))) near(gap, 0, 1e-12, key);
    for (const [id, gap] of Object.entries(env.lazy!.reagentResiduals(v))) near(gap, 0, 1e-12, id);
  });

  it("a flood that goes back leaves a fresher drop, not a brine, and the books close", () => {
    for (const seed of [1, 7, 42]) {
      const w = new World(seed);
      pour(w);
      const start = w.salt;
      run(w, 40, "rain");
      const flood = w.geometry.volumeUl;
      const top = held(w).dissolved;
      run(w, 40, "clear");
      assert.ok(flood > 5 && w.geometry.volumeUl < flood / 5, `${flood} -> ${w.geometry.volumeUl}`);
      assert.ok(w.salt < start && w.salt < 0.2, `${seed}: ${start} -> ${w.salt}`);
      const left = held(w).dissolved;
      // salt, minerals and food come again with the air, what was poured does not
      for (const id of ["glucose", "bicarbonate", "hardness"]) assert.ok(left[id]! < top[id]! * 0.25, `${id}: ${top[id]} -> ${left[id]}`);
      balanced(w);
    }
  });

  it("an emptied drop is fed again by the air: minerals and food do not run out", () => {
    const w = new World(7);
    run(w, 60, "rain");
    run(w, 60, "clear");
    const c = w.chemicals;
    for (const f of [c.doc, c.ammonium, c.nitrate, c.phosphate]) assert.ok(f.mean() > 0.01, `${f.mean()}`);
    balanced(w);
  });

  it("does not touch blood or a closed drop", () => {
    const blood = new World(3);
    enableBlood(blood);
    const lab = new World(3);
    lab.setMode("laboratory");
    lab.setProtocolLock(true);
    for (const w of [blood, lab]) {
      const before = held(w);
      lose(w, "runoff");
      const after = held(w);
      for (const [id, mass] of Object.entries(before.dissolved)) if (id !== "salt") near(after.dissolved[id]!, mass, 1e-9, id);
      near(w.salt * w.geometry.volumeUl, before.dissolved.salt!, 1e-9, "salt");
    }
  });
});

describe("A077: saves", () => {
  it("a drop that is running off goes on exactly from a save, and the save has no new keys", () => {
    const keys = (v: unknown, out = new Set<string>()): Set<string> => {
      if (v && typeof v === "object" && !Array.isArray(v))
        for (const [k, x] of Object.entries(v)) {
          out.add(k);
          keys(x, out);
        }
      return out;
    };
    const a = new World(7);
    pour(a);
    const first = keys(a.capture());
    run(a, 25, "rain");
    run(a, 5, "clear");
    const saved = JSON.stringify(a.capture());
    // the four books of Phase 24 are written once something is in them
    const known = new Set([...first, "antibioticOut", "antibioticDegraded", "antibioticPhotolysed", "peroxideOut"]);
    const chem = keys((JSON.parse(saved) as { chem: unknown }).chem);
    assert.ok(chem.has("bicarbonateIn") && chem.has("peroxideOut"), [...chem].join(" "));
    for (const k of chem) assert.ok(known.has(k), k);
    const b = new World(99);
    assert.equal(b.applyCapture(saved), true);
    run(a, 10);
    run(b, 10);
    assert.equal(JSON.stringify(b.capture()), JSON.stringify(a.capture()));
    balanced(b);
  });

  it("a save from before opens and goes on with closed books", () => {
    const w = new World(5);
    assert.equal(w.applyCapture(readFileSync(new URL("./fixtures/save-v4-seed7-200.json", import.meta.url), "utf8")), true);
    const gap = () => (["carbon", "nitrogen", "phosphorus", "oxygen"] as const).map((k) => w.conservation()[k].residual);
    const start = gap();
    run(w, 20, "rain");
    run(w, 20, "clear");
    gap().forEach((x, i) => near(x, start[i]!, 1e-9, `${i}`));
  });

  it("the assumption is written down, and A059 no longer says that minerals stay", () => {
    const text = (id: string) => ASSUMPTIONS.find((a) => a.id === id)!.description;
    assert.match(text("A077"), /соли/);
    assert.match(text("A077"), /Слизь прикреплена и остаётся/);
    assert.doesNotMatch(text("A059"), /не уходят: это осознанное игровое упрощение, иначе/);
  });
});
