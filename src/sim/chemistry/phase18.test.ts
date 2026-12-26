import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { encodeTraits, mutate, recombine } from "../genetics/genome.ts";
import { PHASE18_PRESET_IDS } from "../lab/presets-phase18.ts";
import { experimentHash, presetList, runToEnd, validate } from "../lab/runner.ts";
import { Rng } from "../physics/rng.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import { ChemicalEnvironment } from "./environment.ts";
import { copperSiteShare, unitsToGermanDegrees } from "./hardness.ts";
import { micromolarToUnits } from "./phase17.ts";
import { catalaseShield, catalaseUpkeep } from "./phase18.ts";
import type { SubstanceId } from "./substances.ts";

const DT = 1 / 10;
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step(DT);
};
const json = (w: World) => JSON.stringify(w.capture());
const near = (got: number, want: number, tol: number, what: string) =>
  assert.ok(Math.abs(got - want) <= tol, `${what}: ${got}, expected ${want} ± ${tol}`);
const dose = (w: World, id: SubstanceId, mean: number) => w.addSubstanceUniform(id, mean * w.geometry.volumeUl);

/** Closed laboratory drop with n bacteria on a Vogel spiral, rich in organic carbon. */
function lab(seed: number, n = 40) {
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
const alleles = (w: World) => w.orgs.filter((o) => !o.dead).map((o) => o.genes.catalase ?? Number.NaN);
const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Horizontal mean per layer, bottom first. Independent of the number of layers. */
function layers(w: World, values: ArrayLike<number>) {
  const { nx, ny, nz } = w.chemicals;
  return Array.from({ length: nz }, (_, k) => {
    let s = 0;
    for (let i = 0; i < nx * ny; i++) s += values[k * nx * ny + i] ?? 0;
    return s / (nx * ny);
  });
}

describe("Phase 18: acid rain by layers (any GRID_NZ)", () => {
  it("lies on the surface first, sinks from the top down and ends uniform, with the acid ledger closed", () => {
    const w = lab(3, 0);
    w.addSubstanceSurface("acid", 0.6 * w.geometry.volumeUl);
    const acid = () => layers(w, w.chemicals.lazy!.fields.acid!.values);
    const start = acid();
    near(start.at(-1)!, 0.6 * w.chemicals.nz, 1e-9, "all acid is in the top layer");
    assert.ok(start.slice(0, -1).every((x) => x === 0));
    run(w, 50);
    const [mid, pH] = [acid(), layers(w, w.chemicals.pH)];
    for (let k = 1; k < mid.length; k++) {
      assert.ok(mid[k]! > mid[k - 1]!, `acid grows upward: ${mid}`);
      assert.ok(pH[k]! < pH[k - 1]!, `pH falls upward: ${pH}`);
    }
    assert.ok(pH[0]! - pH.at(-1)! > 2, `gradient after 5 s: ${pH}`);
    run(w, 1150);
    const end = acid();
    near(Math.max(...end) - Math.min(...end), 0, 1e-3, "uniform after 2 min");
    assert.ok(Math.max(...layers(w, w.chemicals.pH)) < 4.2);
    near(w.reagentBalance()!.acid, 0, 1e-12, "acid ledger");
  });
});

describe("Phase 18: catalase gene (A027)", () => {
  it("is neutral at the ancestral level and trades shield for upkeep above it", () => {
    assert.ok(ASSUMPTIONS.some((a) => a.id === "A027"));
    for (const x of [0, 0.3, 1]) {
      assert.equal(catalaseShield(x, x), 1);
      assert.equal(catalaseUpkeep(x, x, 0.2), 0);
    }
    assert.ok(catalaseShield(0.8, 0.3) < 0.5 && catalaseShield(0.1, 0.3) > 1.5);
    assert.ok(catalaseUpkeep(0.8, 0.3, 0.5) > catalaseUpkeep(0.8, 0.3, 0) && catalaseUpkeep(0.8, 0.3, 0) > 0);
  });

  it("does not exist without H₂O₂, and mutation then draws the same random numbers", () => {
    const w = lab(1);
    dose(w, "copper", 0.02);
    run(w, 50);
    assert.ok(!json(w).includes('"catalase"'));
    const g = encodeTraits(PRESETS.scavenger!);
    const [a, b] = [new Rng(5), new Rng(5)];
    const plain = mutate(g, 0.05, a).genome;
    const { catalase, ...rest } = mutate({ ...g, catalase: 0.4 }, 0.05, b).genome;
    assert.deepEqual(rest, plain);
    assert.ok(catalase !== undefined && catalase !== 0.4 && Math.abs(catalase - 0.4) < 0.3);
  });

  it("is inherited by fission and by recombination, also when one parent has no allele", () => {
    const g = encodeTraits(PRESETS.scavenger!);
    const rng = new Rng(9);
    const kids = Array.from({ length: 200 }, () => mutate({ ...g, catalase: 0.7 }, 0.03, rng).genome.catalase!);
    near(mean(kids), 0.7, 0.02, "children stay near the parent");
    for (const [p, q] of [[{ ...g, catalase: 0.7 }, g], [g, { ...g, catalase: 0.7 }]] as const) near(recombine(p, q, 0, rng).catalase!, 0.7, 1e-12, "child");
    assert.equal(recombine(g, g, 0.05, rng).catalase, undefined);
  });

  it("repeated H₂O₂ selects for it on every seed; a trace on the same schedule does not", () => {
    const shift = (seed: number, amount: number) => {
      const w = lab(seed);
      let founders = Number.NaN;
      for (let t = 0; t < 4; t++) {
        dose(w, "peroxide", amount);
        run(w, 10);
        if (t === 0) founders = mean(alleles(w));
        run(w, 140);
      }
      assert.ok(w.living() > 0, `seed ${seed}: survivors`);
      return mean(alleles(w)) - founders;
    };
    const seeds = [1, 2, 3, 4];
    const [stress, trace] = [0.2, 1e-9].map((d) => seeds.map((s) => shift(s, d)));
    seeds.forEach((s, i) => assert.ok(stress![i]! > 0 && stress![i]! > trace![i]!, `seed ${s}: ${stress![i]} vs ${trace![i]}`));
    assert.ok(mean(stress!) > 0.07, `H₂O₂: ${stress}`);
    assert.ok(Math.abs(mean(trace!)) < 0.02, `trace: ${trace}`);
  });

  it("keeps the oxygen book closed and is saved and continued exactly", () => {
    const a = lab(6);
    dose(a, "peroxide", 0.15);
    run(a, 200);
    near(a.conservation().oxygen.residual, 0, 1e-9, "O2");
    near(a.reagentBalance()!.peroxide, 0, 1e-12, "H2O2 ledger");
    const b = new World(999);
    assert.equal(b.applyCapture(json(a)), true);
    run(a, 200);
    run(b, 200);
    assert.ok(alleles(a).every(Number.isFinite));
    assert.equal(json(b), json(a));
  });
});

describe("Phase 18: hardness (A028)", () => {
  const VOL = 1.3;
  const make = (doses: [SubstanceId, number][]) => {
    const e = new ChemicalEnvironment();
    for (const [id, d] of doses) e.addSubstanceUniform(id, d * VOL, VOL);
    return e;
  };
  /** EDTA reactions alone, without the sorption of copper on detritus (A014). */
  const react = (e: ChemicalEnvironment, n: number) => {
    for (let i = 0; i < n; i++) if (!e.lazy!.chelateHardness(DT)) e.lazy!.chelate(DT);
  };

  it("is neutral at zero, and 1 mM protects about five times", () => {
    assert.ok(ASSUMPTIONS.some((a) => a.id === "A028"));
    assert.equal(copperSiteShare(0), 1);
    near(1 / copperSiteShare(micromolarToUnits(1000)), 1 + 10 ** 3.6 * 1e-3, 1e-9, "biotic ligand model");
    near(unitsToGermanDegrees(micromolarToUnits(178.3)), 1, 1e-12, "°dH");
  });

  it("holds EDTA, and copper displaces it slowly: the same end, a later rescue", () => {
    const soft = make([["copper", 0.2], ["chelator", 0.25]]);
    const hard = make([["copper", 0.2], ["chelator", 0.25], ["hardness", 3]]);
    react(soft, 50);
    react(hard, 10);
    assert.ok(hard.lazy!.copperChelate!.mean() < 0.25 * hard.lazy!.calciumChelate!.mean(), "EDTA is shared by concentration");
    react(hard, 40);
    const free = (e: ChemicalEnvironment) => e.lazy!.fields.copper!.mean();
    assert.ok(free(soft) < 1e-3 && free(hard) > 0.1, `${free(soft)} vs ${free(hard)}`);
    react(hard, 6000);
    assert.ok(free(hard) < 2e-3, `after 10 min: ${free(hard)}`);
    near(hard.lazy!.copperChelate!.mean(), 0.2, 2e-3, "Cu-EDTA");
    near(hard.lazy!.calciumChelate!.mean(), 0.05, 2e-3, "Ca-EDTA keeps the excess");
  });

  it("closes the calcium, EDTA and copper ledgers through reactions, diffusion and evaporation, in any order of doses", () => {
    for (const order of [["hardness", "chelator", "copper"], ["copper", "chelator", "hardness"], ["chelator", "hardness", "copper"]] as const) {
      const e = new ChemicalEnvironment();
      for (const id of order) e.addSubstance(id, 0.04 * VOL, 0.4, 0.5, 0.5, VOL);
      for (let i = 0; i < 100; i++) {
        e.stepLazy(DT, VOL);
        e.diffuse(DT, 90, 0);
      }
      e.scaleDissolved(2);
      for (const [id, r] of Object.entries(e.lazy!.reagentResiduals(VOL / 2))) near(r, 0, 1e-12, `${order}: ${id}`);
      near(e.lazy!.copperResidual(VOL / 2, 0), 0, 1e-12, `${order}: copper`);
      for (const f of [e.lazy!.fields.hardness!, e.lazy!.calciumChelate!, e.lazy!.fields.chelator!]) assert.ok(f.values.every((v) => v >= 0));
    }
  });

  it("protects bacteria from copper on every seed", () => {
    for (const seed of [1, 2, 3]) {
      const [soft, hard] = [0, 3].map((h) => {
        const w = lab(seed, 24);
        if (h > 0) dose(w, "hardness", h);
        dose(w, "copper", 0.3);
        run(w, 450);
        return w.living();
      });
      assert.ok(hard! >= 2 * Math.max(1, soft!), `seed ${seed}: ${soft} soft, ${hard} hard`);
    }
  });

  it("is saved and continued exactly together with EDTA and copper", () => {
    const a = lab(8, 24);
    for (const [id, d] of [["hardness", 2], ["chelator", 0.1], ["copper", 0.1]] as const) dose(a, id, d);
    run(a, 60);
    const b = new World(999);
    assert.equal(b.applyCapture(json(a)), true);
    assert.equal(json(b), json(a));
    run(a, 100);
    run(b, 100);
    assert.equal(json(b), json(a));
  });
});

describe("Phase 18: lab presets", () => {
  const all = new Map(presetList().map((p) => [p.id, p]));
  const final = (id: string) => runToEnd(all.get(id)!).replicates[0]!.final;

  it("adds its presets and keeps the experimentHash of all 57 earlier ones", () => {
    const pinned = JSON.parse(readFileSync(new URL("../lab/preset-hashes-57.fixture.json", import.meta.url), "utf8")) as Record<string, string>;
    assert.equal(Object.keys(pinned).length, 57);
    for (const [id, hash] of Object.entries(pinned)) assert.equal(experimentHash(all.get(id)!), hash, id);
    assert.equal(all.size, 57 + PHASE18_PRESET_IDS.length);
    for (const id of PHASE18_PRESET_IDS) {
      assert.ok(!(id in pinned), id);
      assert.deepEqual(validate(all.get(id)!).filter((x) => x.code === "NUMERICAL_ERROR"), [], id);
    }
  });

  it("pH: acid kills, bicarbonate saves, base raises pH", () => {
    const [control, acid, buffered, base] = ["ph-control", "ph-acid", "ph-acid-buffered", "ph-base"].map(final);
    assert.ok(acid!.pH! < 5 && acid!.population! < control!.population!);
    assert.ok(buffered!.pH! > 7 && buffered!.population! >= 0.8 * control!.population!);
    assert.ok(base!.pH! > 9);
  });

  it("H₂O₂: high doses kill, and the selection pair separates", () => {
    const n = [0, 0.2, 0.6].map((d) => final(`peroxide-dose-${d}`).population!);
    assert.ok(n[0]! > n[1]! && n[1]! > n[2]!, `${n}`);
    // Phase 23 (rule 8a): the mean of 6 replicates instead of one, the same margin of 0.05
    const mean = (id: string, key: "catalase" | "population") => {
      const reps = runToEnd({ ...all.get(id)!, replicates: 6 }).replicates;
      return reps.reduce((s, r) => s + r.final[key]!, 0) / reps.length;
    };
    const [stress, trace] = ["catalase-selection", "catalase-selection-control"].map((id) => ({ catalase: mean(id, "catalase"), population: mean(id, "population") }));
    assert.ok(stress!.catalase > trace!.catalase + 0.05 && stress!.population < trace!.population, JSON.stringify([stress, trace]));
  });

  it("EDTA: full dose restores the control, half a dose leaves copper and damage, no EDTA kills", () => {
    const [full, half, none, control] = ["edta-rescue", "edta-half", "edta-copper-only", "edta-control"].map(final);
    assert.ok(full!.copper! < 1e-3 && full!.population! >= 0.8 * control!.population!);
    assert.ok(half!.copper! > 0.01 && half!.cellDamage! > full!.cellDamage! + 0.1);
    near(half!.copperChelated!, 0.15, 0.01, "1 : 1");
    assert.ok(none!.population! <= 0.25 * control!.population!);
  });

  it("hard water: less damage from the same copper, and a slower EDTA rescue", () => {
    const [soft, hard, edtaHard, edtaSoft] = ["edta-copper-only", "copper-hard-water", "edta-hard-water", "edta-rescue"].map(final);
    assert.ok(hard!.population! >= 2 * soft!.population!);
    assert.ok(edtaHard!.copper! > edtaSoft!.copper! + 0.005, `${edtaHard!.copper} vs ${edtaSoft!.copper}`);
  });
});
