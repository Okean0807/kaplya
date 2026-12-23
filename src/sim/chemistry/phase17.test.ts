import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { presetList } from "../lab/presets.ts";
import { PHASE18_PRESET_IDS } from "../lab/presets-phase18.ts";
import { oxidativeStep } from "../physiology/model.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import { ChemicalEnvironment } from "./environment.ts";
import { REAGENT_IDS, type ReagentId } from "./lazy.ts";
import {
  OXIDATIVE_LETHAL_DAMAGE,
  ammoniaFraction,
  copperAvailability,
  micromolarToUnits,
  phToMicromolarH,
  phWithIons,
  unitsToMicromolar,
} from "./phase17.ts";
import { phFromCo2 } from "./rates.ts";
import { substanceOf, type SubstanceId } from "./substances.ts";

const DT = 1 / 10;
const VOL = 1.3;
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step(DT);
};
const json = (w: World) => JSON.stringify(w.capture());
const near = (got: number, want: number, tol: number, what: string) =>
  assert.ok(Math.abs(got - want) <= tol, `${what}: ${got}, expected ${want} ± ${tol}`);

/** Closed laboratory drop with n cells of one preset on a Vogel spiral, rich in organic carbon. */
function lab(seed: number, preset = PRESETS.scavenger, n = 24) {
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
    w.sow(preset, CX + Math.cos(a) * r, CY + Math.sin(a) * r);
  }
  w.markBooks();
  return w;
}
const dose = (w: World, id: SubstanceId, mean: number) => w.addSubstanceUniform(id, mean * w.geometry.volumeUl);

describe("Phase 17: units (A022)", () => {
  it("0.78 units are the oxygen of air-saturated water, and conversions invert", () => {
    near(unitsToMicromolar(0.78), 284, 1e-9, "O2 saturation, µM");
    near(micromolarToUnits(unitsToMicromolar(0.137)), 0.137, 1e-15, "round trip");
    near(phToMicromolarH(7), 0.1, 1e-12, "pH 7 is 0.1 µM H+");
  });

  it("registers its assumptions and substances", () => {
    for (const id of ["A022", "A023", "A024", "A025", "A026"]) assert.ok(ASSUMPTIONS.some((a) => a.id === id), id);
    for (const id of REAGENT_IDS) assert.equal(substanceOf(id)?.lazy, true, id);
  });
});

describe("Phase 17: pH (A023)", () => {
  it("equals phFromCo2 without reagents and is continuous at a vanishing dose", () => {
    for (const co2 of [0.05, 0.3, 0.9]) {
      for (const alk of [0.25, 1, 1.6]) {
        const plain = phFromCo2(co2, alk);
        assert.equal(phWithIons(co2, alk, 0, 0, 0), plain);
        near(phWithIons(co2, alk, 1e-9, 0, 0), plain, 1e-6, "acid → 0");
        near(phWithIons(co2, alk, 0, 1e-9, 0), plain, 1e-6, "base → 0");
        near(phWithIons(co2, alk, 0, 0, 1e-9), plain, 1e-6, "bicarbonate → 0");
      }
    }
  });

  it("falls with acid and CO2, rises with base and bicarbonate, and never leaves 2..12", () => {
    const doses = [0, 0.05, 0.1, 0.3, 0.6, 2, 50];
    for (let i = 1; i < doses.length; i++) {
      const [a, b] = [doses[i - 1]!, doses[i]!];
      assert.ok(phWithIons(0.3, 1, b, 0, 0) <= phWithIons(0.3, 1, a, 0, 0));
      assert.ok(phWithIons(0.3, 1, 0, b, 0) >= phWithIons(0.3, 1, 0, a, 0));
      assert.ok(phWithIons(0.3, 1, 0, 0, b) >= phWithIons(0.3, 1, 0, 0, a));
    }
    for (const d of doses) for (const p of [phWithIons(0.3, 1, d, 0, 0), phWithIons(0, 1, 0, d, 0)]) assert.ok(p >= 2 && p <= 12);
    assert.ok(phWithIons(0.6, 1, 0.1, 0, 0) < phWithIons(0.2, 1, 0.1, 0, 0));
  });

  it("strong acid beyond the buffer gives the pH of that acid", () => {
    const excess = unitsToMicromolar(2 - 0.3) * 1e-6;
    near(phWithIons(0.3, 1, 2, 0, 0), -Math.log10(excess), 0.01, "pH");
  });

  it("bicarbonate protects against the same acid", () => {
    const e = [new ChemicalEnvironment(), new ChemicalEnvironment()] as const;
    e[1].addSubstanceUniform("bicarbonate", 0.5 * VOL, VOL);
    for (const x of e) {
      x.addSubstanceUniform("acid", 0.4 * VOL, VOL);
      for (let i = 0; i < 20; i++) {
        x.stepLazy(DT, VOL);
        x.diffuse(DT, 50, 0);
      }
    }
    assert.ok(e[0].pHMean() < 5 && e[1].pHMean() > 7, `${e[0].pHMean()} vs ${e[1].pHMean()}`);
  });

  it("photosynthesis raises pH and respiration lowers it after ions were added", () => {
    const change = (preset: typeof PRESETS.algae) => {
      const w = lab(2, preset);
      dose(w, "bicarbonate", 0.05);
      const before = w.chemicals.pHMean();
      run(w, 300);
      return w.chemicals.pHMean() - before;
    };
    assert.ok(change(PRESETS.algae!) > 0.02);
    assert.ok(change(PRESETS.scavenger!) < -0.005);
  });

  it("free ammonia grows with pH, free copper falls with it", () => {
    near(ammoniaFraction(9.25), 0.5, 1e-12, "pKa");
    assert.ok(ammoniaFraction(7) < 0.01);
    assert.equal(copperAvailability(7.6, 7.6), 1);
    assert.ok(copperAvailability(5, 7.6) > 1.5 && copperAvailability(9, 7.6) < 0.2);
  });
});

describe("Phase 17: matter", () => {
  const total = (e: ChemicalEnvironment) => ({ c: e.carbonMass(VOL, 0), n: e.nitrogenMass(VOL, 0), p: e.phosphorusMass(VOL, 0), o: e.oxygenMass(VOL) });

  it("every delivery books exactly what it adds, and the surface dose lands in the top layer only", () => {
    for (const id of REAGENT_IDS) {
      const e = new ChemicalEnvironment();
      e.mark(VOL, 0);
      e.addSubstance(id, 0.03 * VOL, 0.5, 0.5, 0.5, VOL);
      e.addSubstanceUniform(id, 0.2 * VOL, VOL);
      const f = e.anyField(id)!;
      const low = Float64Array.from(f.values).slice(0, e.nx * e.ny * (e.nz - 1));
      const got = e.addSubstanceSurface(id, 0.1 * VOL, VOL);
      near(got, 0.1 * VOL, 1e-12, `${id} surface`);
      assert.deepEqual(f.values.slice(0, low.length), low, `${id}: lower layers untouched`);
      near(f.mean() * VOL, 0.33 * VOL, 1e-12, `${id} total`);
      near(e.lazy!.reagentResiduals(VOL)[id], 0, 1e-12, `${id} ledger`);
      const gap = e.audit(VOL, 0);
      for (const k of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) near(gap[k], 0, 1e-12, `${id} ${k}`);
    }
  });

  it("reactions between all reagents close C, O₂, copper and every reagent ledger", () => {
    const e = new ChemicalEnvironment();
    for (const id of [...REAGENT_IDS, "copper"] as SubstanceId[]) e.addSubstance(id, 0.05 * VOL, 0.4 + 0.02 * id.length, 0.5, 0.6, VOL);
    e.addSubstanceUniform("base", 0.2 * VOL, VOL);
    e.addSubstanceSurface("acid", 0.3 * VOL, VOL);
    e.addSubstanceUniform("peroxide", 0.2 * VOL, VOL);
    const before = total(e);
    for (let i = 0; i < 400; i++) {
      e.stepLazy(DT, VOL, 1);
      e.catalase(0.5, 0.5, 0.5, 0.6, true, DT, VOL);
      e.diffuse(DT, 50, 0);
    }
    const after = total(e);
    for (const k of ["c", "n", "p", "o"] as const) near(after[k], before[k], 1e-11, k);
    for (const [id, r] of Object.entries(e.lazy!.reagentResiduals(VOL))) near(r, 0, 1e-12, id);
    near(e.lazy!.copperResidual(VOL, 0), 0, 1e-12, "copper");
    const b = e.lazy!.reagentBooks;
    assert.ok(b.neutralized > 0 && b.acidToCo2 > 0 && b.baseToBicarbonate > 0 && b.peroxideDecayed > 0 && b.peroxideCatalase > 0);
  });

  it("half of the oxygen of decomposed peroxide becomes O₂", () => {
    const e = new ChemicalEnvironment();
    e.addSubstanceUniform("peroxide", 0.2 * VOL, VOL);
    const o2 = e.oxygen.mean();
    const p = e.lazy!.fields.peroxide!.mean();
    for (let i = 0; i < 100; i++) e.stepLazy(DT, VOL, 1);
    near(e.oxygen.mean() - o2, (p - e.lazy!.fields.peroxide!.mean()) / 2, 1e-12, "½ O₂");
  });

  it("survives evaporation: masses stay, concentrations follow the volume", () => {
    const e = new ChemicalEnvironment();
    for (const id of [...REAGENT_IDS, "copper"] as SubstanceId[]) e.addSubstanceUniform(id, 0.1 * VOL, VOL);
    for (let i = 0; i < 10; i++) e.stepLazy(DT, VOL);
    e.scaleDissolved(2);
    for (const [id, r] of Object.entries(e.lazy!.reagentResiduals(VOL / 2))) near(r, 0, 1e-12, id);
    near(e.lazy!.copperResidual(VOL / 2, 0), 0, 1e-12, "copper");
  });

  it("a living drop with every reagent keeps all books closed", () => {
    const w = lab(5, PRESETS.algae);
    for (const id of [...REAGENT_IDS, "copper"] as SubstanceId[]) w.addSubstance(id, 0.04 * w.geometry.volumeUl, CX + 30, CY - 20);
    run(w, 300);
    const c = w.conservation();
    for (const k of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) near(c[k].residual, 0, 1e-9, k);
    for (const [id, r] of Object.entries(w.reagentBalance()!)) near(r, 0, 1e-12, id);
    near(w.lazyBalance()!.copper, 0, 1e-12, "copper");
  });
});

describe("Phase 17: biology", () => {
  const alive = (seed: number, doses: [SubstanceId, number][], steps = 450) => {
    const w = lab(seed);
    for (const [id, d] of doses) dose(w, id, d);
    run(w, steps);
    return w.living();
  };

  it("EDTA in excess rescues bacteria from a lethal copper dose, on every seed", () => {
    for (const seed of [1, 2, 3]) {
      const control = alive(seed, [], 600);
      const poisoned = alive(seed, [["copper", 0.3]], 600);
      assert.ok(poisoned <= 0.1 * control, `seed ${seed}: copper is lethal, ${poisoned} of ${control} left`);
      const saved = alive(seed, [["copper", 0.3], ["chelator", 0.35]], 600);
      assert.ok(saved >= 0.8 * control, `seed ${seed}: ${saved} of ${control}`);
    }
  });

  it("half a dose of EDTA leaves half of the copper free (1 : 1)", () => {
    const e = new ChemicalEnvironment();
    e.addSubstanceUniform("copper", 0.2 * VOL, VOL);
    e.addSubstanceUniform("chelator", 0.1 * VOL, VOL);
    for (let i = 0; i < 200; i++) e.lazy!.chelate(DT);
    near(e.lazy!.fields.copper!.mean(), 0.1, 1e-9, "free Cu");
    near(e.lazy!.copperChelate!.mean(), 0.1, 1e-9, "Cu-EDTA");
  });

  it("peroxide kills by dose, and an antioxidant cell suffers less and destroys more of it", () => {
    for (const seed of [1, 2]) {
      const n = [0, 0.2, 0.6].map((d) => alive(seed, d ? [["peroxide", d]] : []));
      assert.ok(n[0]! > n[1]! && n[1]! > n[2]!, `seed ${seed}: ${n}`);
    }
    assert.ok(oxidativeStep(0, 0.7, 0.2, 0, 1, 0, 0.3).ros > oxidativeStep(0, 0.7, 0.8, 0, 1, 0, 0.3).ros);
    const left = [0.1, 0.9].map((anti) => {
      const e = new ChemicalEnvironment();
      e.addSubstanceUniform("peroxide", 0.2 * VOL, VOL);
      return e.catalase(0.5, 0.5, 0.5, anti, true, 1, VOL);
    });
    assert.ok(left[1]! > left[0]!);
  });

  it("oxidative death is final: no living cell carries damage above the lethal limit", () => {
    const w = lab(4);
    dose(w, "peroxide", 0.6);
    run(w, 500);
    assert.ok(w.journal.some((e) => e.type === "death" && e.detail === "oxidative"));
    assert.ok(w.orgs.every((o) => o.dead || o.phys.damage <= OXIDATIVE_LETHAL_DAMAGE + 0.1));
  });
});

describe("Phase 17: contract", () => {
  it("costs nothing until used: no field, no save key, and refused calls leave no trace", () => {
    const a = new World(7);
    const b = new World(7);
    run(a, 40);
    for (const bad of [-1, 0, Number.NaN]) {
      b.addSubstanceSurface("acid", bad);
      b.addSubstance("peroxide", bad, CX, CY);
    }
    b.addSubstanceSurface("eps", 1);
    assert.equal(b.releasePhages(0, CX, CY), 0);
    run(b, 40);
    assert.equal(json(a), json(b));
    assert.equal(a.chemicals.lazy, null);
    assert.equal(a.reagentBalance(), null);
  });

  it("a save with only Phase 11 substances has no Phase 17 keys", () => {
    const w = lab(3);
    dose(w, "copper", 0.02);
    dose(w, "glucose", 0.02);
    run(w, 5);
    const lazy = w.capture().chem.lazy!;
    assert.deepEqual(Object.keys(lazy).sort(), ["books", "copperEps", "fields"]);
    assert.deepEqual(Object.keys(lazy.fields), ["glucose", "copper"]);
  });

  it("deliveries use no random numbers and are deterministic", () => {
    const [a, b] = [lab(9), lab(9)];
    const rng = a.rng.state;
    for (const w of [a, b]) for (const id of REAGENT_IDS) w.addSubstanceSurface(id, 0.1 * w.geometry.volumeUl);
    assert.equal(a.rng.state, rng);
    run(a, 60);
    run(b, 60);
    assert.equal(json(a), json(b));
  });

  it("a drop with every reagent and released phages is saved and continued exactly", () => {
    for (const make of [() => lab(4), () => new World(4)]) {
      const a = make();
      run(a, 20);
      const mix: [ReagentId | "copper", number][] = [["acid", 0.2], ["base", 0.1], ["bicarbonate", 0.1], ["peroxide", 0.15], ["copper", 0.05], ["chelator", 0.03]];
      for (const [id, d] of mix) dose(a, id, d);
      assert.equal(a.releasePhages(10, CX, CY), 10);
      run(a, 10);
      const saved = json(a);
      const b = new World(999);
      assert.equal(b.applyCapture(saved), true);
      assert.equal(json(b), saved);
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

  it("none of the 57 earlier presets uses a reagent", () => {
    const text = JSON.stringify(presetList().filter((p) => !PHASE18_PRESET_IDS.includes(p.id)));
    for (const id of REAGENT_IDS) assert.ok(!text.includes(`"substance":"${id}"`), id);
  });
});
