import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ExperimentRunner } from "../lab/runner.ts";
import { presetById } from "../lab/presets.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import { ChemicalEnvironment, GRID_NZ } from "./environment.ts";
import { ABX_BIND_RATE, CU_CELL_UPTAKE } from "./phase11.ts";
import { catalaseRate, OXIDATIVE_LETHAL_DAMAGE } from "./phase17.ts";
import { layerShare } from "./phase19.ts";
import type { SubstanceId } from "./substances.ts";

const DT = 1 / 10;
const near = (got: number, want: number, tol: number, what: string) =>
  assert.ok(Math.abs(got - want) <= tol, `${what}: ${got}, expected ${want} ± ${tol}`);
/** Mass in one grid cell of the 4-layer grid, for which the uptake constants were set. */
const massOn4 = (e: ChemicalEnvironment, conc: number, vol: number) => (conc * vol) / (e.nx * e.ny * 4);

/** Closed laboratory drop with n bacteria on a Vogel spiral, rich in organic carbon (as in phase18.test.ts). */
function lab(seed: number, n = 24) {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  for (const o of w.orgs) o.dead = true;
  w.recount();
  w.microbes.clear();
  w.chemicals.doc.values.fill(0.6);
  w.chemicals.doc.touch();
  for (let i = 0; i < n; i++) {
    const a = i * 2.399;
    const r = 170 * Math.sqrt((i + 0.5) / n);
    w.sow(PRESETS.scavenger, CX + Math.cos(a) * r, CY + Math.sin(a) * r);
  }
  w.markBooks();
  return w;
}
const dose = (w: World, id: SubstanceId, mean: number) => w.addSubstanceUniform(id, mean * w.geometry.volumeUl);
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step(DT);
};

describe("Phase 19: uptake by a cell does not depend on the number of layers (A029)", () => {
  it("the same share means the same mass on 4, 5, 6 and 8 layers", () => {
    const share = 0.0123;
    for (const nz of [4, 5, 6, 8]) near(layerShare(share, nz) / nz, share / 4, 1e-15, `${nz} layers`);
  });

  it("antibiotic and copper: a cell takes the mass of the 4-layer grid at equal concentration", () => {
    assert.equal(GRID_NZ, 6);
    for (const conc of [0.01, 0.1, 0.5]) {
      for (const vol of [0.6, 4]) {
        for (const w of [0.02, 0.5, 0.98]) {
          const e = new ChemicalEnvironment();
          e.ensureLazy("antibiotic").addUniform(conc);
          e.ensureLazy("copper").addUniform(conc);
          near(e.bindDrug(0.5, 0.5, w, ABX_BIND_RATE * DT, vol), massOn4(e, conc, vol) * ABX_BIND_RATE * DT, 1e-12, "antibiotic");
          near(e.uptakeCopper(0.5, 0.5, w, CU_CELL_UPTAKE * DT, vol), massOn4(e, conc, vol) * CU_CELL_UPTAKE * DT, 1e-12, "copper");
        }
      }
    }
  });

  it("catalase: the mass of the 4-layer grid exactly, half of it returned as O₂", () => {
    for (const active of [true, false]) {
      for (const antioxidant of [0, 0.3, 1]) {
        for (const dt of [1 / 30, DT]) {
          const e = new ChemicalEnvironment();
          e.ensureLazy("peroxide").addUniform(0.2);
          const oxygen = e.oxygen.mean();
          const want = massOn4(e, 0.2, 0.6) * (1 - Math.exp(-catalaseRate(antioxidant, active) * dt));
          const got = e.catalase(0.5, 0.5, 0.5, antioxidant, active, dt, 0.6);
          near(got / want, 1, 1e-9, "peroxide");
          near((e.oxygen.mean() - oxygen) * 0.6, got / 2, 1e-12, "oxygen");
        }
      }
    }
  });

  it("relative error of the uptake is at rounding level too", () => {
    const e = new ChemicalEnvironment();
    e.ensureLazy("copper").addUniform(0.1);
    const got = e.uptakeCopper(0.5, 0.5, 0.5, 0.001, 0.6);
    near(got / (massOn4(e, 0.1, 0.6) * 0.001), 1, 1e-9, "ratio");
  });

  it("keeps the peroxide and oxygen books closed in a living drop", () => {
    for (const seed of [1, 2, 3]) {
      const w = lab(seed);
      dose(w, "peroxide", 0.1);
      run(w, 300);
      const lazy = w.chemicals.lazy!;
      assert.ok(lazy.reagentBooks.peroxideCatalase > 0, "catalase worked");
      for (const [id, r] of Object.entries(lazy.reagentResiduals(w.geometry.volumeUl))) near(r, 0, 1e-12, `seed ${seed} ${id}`);
      near(w.conservation().oxygen.residual, 0, 1e-9, `seed ${seed} oxygen`);
    }
  });

  it("is saved and continued exactly with antibiotic, copper and peroxide together", () => {
    const a = lab(5);
    for (const [id, d] of [["antibiotic", 0.03], ["copper", 0.03], ["peroxide", 0.05]] as const) dose(a, id, d);
    run(a, 80);
    const b = new World(999);
    assert.equal(b.applyCapture(JSON.stringify(a.capture())), true);
    run(a, 120);
    run(b, 120);
    assert.equal(JSON.stringify(b.capture()), JSON.stringify(a.capture()));
  });

  it("keeps the antibiotic and copper books closed in a living drop", () => {
    for (const seed of [1, 2, 3]) {
      const w = lab(seed);
      dose(w, "antibiotic", 0.05);
      dose(w, "copper", 0.05);
      run(w, 300);
      const books = w.lazyBalance()!;
      near(books.copper, 0, 1e-12, `seed ${seed} copper`);
      near(books.antibiotic, 0, 1e-12, `seed ${seed} antibiotic`);
      const c = w.conservation();
      for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) near(c[key].residual, 0, 1e-9, `seed ${seed} ${key}`);
    }
  });
});

/** One run of a preset: births, living cells, deaths the model itself calls oxidative, highest damage of a living cell. */
function outcome(id: string, k: number) {
  const preset = presetById(id)!;
  const runner = new ExperimentRunner();
  runner.definition = { ...structuredClone(preset), replicates: 1, seed: preset.seed + k * 101 };
  const w = new World(runner.definition.seed);
  runner.start(w);
  let oxidative = 0;
  const note = w.note.bind(w);
  w.note = (...args: Parameters<World["note"]>) => {
    if (args[0] === "death" && args[1] === "oxidative") oxidative++;
    note(...args);
  };
  let peakDamage = 0;
  while (runner.status === "running") {
    runner.advance(w, 1);
    for (const o of w.orgs) if (!o.dead) peakDamage = Math.max(peakDamage, o.phys?.damage ?? 0);
  }
  let births = 0;
  for (const l of w.lineages.values()) births += l.births;
  return { births, living: w.living(), oxidative, peakDamage };
}
const eightSeeds = (id: string) => Array.from({ length: 8 }, (_, k) => outcome(id, k));
const total = <K extends string>(rows: readonly Record<K, number>[], key: K) => rows.reduce((s, r) => s + r[key], 0);

describe("Phase 19: weak stress and oxidative death (A016, A026)", () => {
  for (const [control, stressed] of [["edta-control", "edta-half"], ["peroxide-dose-0", "peroxide-dose-0.1"]] as const) {
    it(`${stressed}: weak stress lowers births on 8 seeds although more cells are alive at the end`, () => {
      const c = eightSeeds(control);
      const s = eightSeeds(stressed);
      assert.ok(total(s, "births") < total(c, "births"), `births ${total(s, "births")} vs ${total(c, "births")}`);
      s.forEach((r, k) => assert.ok(r.births <= c[k]!.births, `seed ${k}: births ${r.births} vs ${c[k]!.births}`));
      assert.ok(total(s, "living") > total(c, "living"), "persisters age slower, so the living count hides the harm");
    });
  }

  it("copper kills by oxidation at the lethal limit, a drop without copper does not", () => {
    const copper = eightSeeds("copper-weak-eps");
    assert.ok(total(copper, "oxidative") > 0, "oxidative deaths under copper");
    for (const r of copper) assert.ok(r.peakDamage <= OXIDATIVE_LETHAL_DAMAGE, `damage ${r.peakDamage}`);
    assert.equal(total(eightSeeds("copper-control"), "oxidative"), 0);
  });

  it("registers the assumption", () => {
    assert.ok(ASSUMPTIONS.some((a) => a.id === "A029"));
  });
});
