import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ensureMol, normalizeMol, readMolecular, stepMolecular } from "../world/molecular.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import {
  DNA_MAX,
  DNA_REPAIR_COST,
  DNA_REPAIR_RATE,
  dnaStep,
  mrnaTargets,
  mutationBoost,
  phageMrna,
  relaxReadout,
  repairCapacity,
  steadyProfile,
  uvHit,
  type MolSignals,
} from "./phase20.ts";

const near = (got: number, want: number, tol: number, what: string) =>
  assert.ok(Math.abs(got - want) <= tol, `${what}: ${got}, expected ${want} ± ${tol}`);
const calm: MolSignals = { growth: 0.8, ros: 0, eps: 0.2, drugGrowth: 1, activity: 1 };

describe("Phase 20: kinetics of DNA breaks and mRNA (A030)", () => {
  it("breaks need oxidative damage, stay bounded and are repaired only with energy", () => {
    assert.equal(dnaStep(0, 0, 1, 0.1).dna, 0);
    let worst = 0;
    for (let i = 0; i < 6000; i++) worst = dnaStep(worst, 0.076 * 0.1, 0, 0.1).dna;
    assert.ok(worst > 30 && worst <= DNA_MAX, `without repair ${worst}`);
    let fixed = 0;
    for (let i = 0; i < 6000; i++) fixed = dnaStep(fixed, 0.076 * 0.1, 0.85, 0.1).dna;
    assert.ok(fixed < worst / 1.5, `with repair ${fixed}`);
    assert.equal(repairCapacity(8, 0.3, 1), 0);
    assert.ok(repairCapacity(30, 0.3, 1) > repairCapacity(12, 0.3, 1));
    assert.ok(repairCapacity(30, 0.3, 0.12) < repairCapacity(30, 0.3, 1));
  });

  it("counts every break: made − repaired = left", () => {
    let dna = 20;
    let repaired = 0;
    for (let i = 0; i < 300; i++) {
      const r = dnaStep(dna, 0, 0.8, 0.1);
      dna = r.dna;
      repaired += r.repaired;
    }
    near(dna + repaired, 20, 1e-9, "breaks");
    assert.ok(repaired <= DNA_REPAIR_RATE * 0.8 * 30);
  });

  it("hardly depends on the step: 1/30 s against 1/10 s", () => {
    const run = (dt: number) => {
      const m = steadyProfile(0, calm);
      for (let t = 0; t < 30 / dt; t++) {
        m.dna = dnaStep(m.dna, (t * dt < 15 ? 0.05 : 0) * dt, 0.7, dt).dna;
        relaxReadout(m, { ...calm, ros: t * dt < 15 ? 1.2 : 0.1, drugGrowth: 0.4 }, dt);
      }
      return m;
    };
    const [a, b] = [run(1 / 30), run(1 / 10)];
    near(a.dna, b.dna, 0.05 * Math.max(1, a.dna), "dna");
    for (const key of ["growth", "stress", "repair", "eps", "translation"] as const) near(a[key], b[key], 0.02, key);
  });

  it("an antibiotic stops translation and leaves the growth mRNA; stress and breaks raise their own mRNA", () => {
    const drug = mrnaTargets(0, { ...calm, drugGrowth: 0.1 });
    assert.equal(drug.growth, mrnaTargets(0, calm).growth);
    assert.ok(drug.translation < 0.2);
    assert.ok(mrnaTargets(0, { ...calm, ros: 1 }).stress > 0.5);
    assert.ok(mrnaTargets(10, calm).repair > 0.7);
    for (const v of Object.values(mrnaTargets(1e6, { growth: 9, ros: 9, eps: 9, drugGrowth: 9, activity: 9 }))) assert.ok(v >= 0 && v <= 1);
  });

  it("mutations grow with unrepaired breaks, at most four times, and not at all without them", () => {
    assert.equal(mutationBoost(0), 1);
    assert.ok(mutationBoost(5) > 1 && mutationBoost(20) > mutationBoost(5) && mutationBoost(1e9) <= 4);
  });

  it("UV: a larger dose makes more breaks and reactive oxygen, within the limits; phage mRNA follows the infection", () => {
    assert.deepEqual(uvHit(3, 0.2, 0), { dna: 3, ros: 0.2 });
    const [weak, strong] = [uvHit(0, 0, 0.3), uvHit(0, 0, 3)];
    assert.ok(weak.dna < 15 && strong.dna > 2 * weak.dna && strong.dna <= DNA_MAX && strong.ros <= 1.5);
    assert.equal(phageMrna(null), 0);
    near(phageMrna({ elapsed: 2, lysogenic: false, genome: { latent: 4 } }), 0.5, 1e-12, "phage");
    assert.equal(phageMrna({ elapsed: 2, lysogenic: true, genome: { latent: 4 } }), 0);
  });
});

const DT = 1 / 30;
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step(DT);
};
const profiles = (w: World) => w.orgs.filter((o) => !o.dead && o.mol).length;
const stressed = (seed: number) => {
  const w = new World(seed);
  w.addSubstanceUniform("peroxide", 0.15 * w.geometry.volumeUl);
  w.addSubstanceUniform("antibiotic", 0.03 * w.geometry.volumeUl);
  w.releasePhages(20, 500, 500);
  return w;
};

describe("Phase 20: the profile in a cell and in a save", () => {
  it("a drop without stress has no profile and no key in the save, even with phages", () => {
    const w = new World(7);
    w.releasePhages(20, 500, 500);
    run(w, 300);
    assert.equal(profiles(w), 0);
    assert.ok(!JSON.stringify(w.capture()).includes('"mol"'));
  });

  it("loads a save that has no mol and starts from the steady levels", () => {
    const fixture = readFileSync(new URL("../fixtures/save-v4-seed7-200.json", import.meta.url), "utf8");
    const w = new World(1);
    assert.equal(w.applyCapture(fixture), true);
    assert.equal(profiles(w), 0);
    const o = w.orgs.find((x) => !x.dead)!;
    assert.equal(readMolecular(o).dna, 0);
    run(w, 60);
  });

  it("a stressed drop is saved and continued exactly", () => {
    for (const seed of [3, 8]) {
      const a = stressed(seed);
      run(a, 240);
      assert.ok(profiles(a) > 0);
      const b = new World(999);
      assert.equal(b.applyCapture(JSON.stringify(a.capture())), true);
      run(a, 240);
      run(b, 240);
      assert.equal(JSON.stringify(b.capture()), JSON.stringify(a.capture()));
    }
  });

  it("repairs a damaged profile and refuses rubbish", () => {
    assert.equal(normalizeMol(undefined), undefined);
    assert.equal(normalizeMol("x"), undefined);
    assert.deepEqual(normalizeMol({ dna: 1e9, growth: -1, stress: Number.NaN, translation: 0.5 }), { dna: DNA_MAX, growth: 0, stress: 0, repair: 0, eps: 0, translation: 0.5 });
  });

  it("reading the levels for the view changes nothing", () => {
    const w = stressed(5);
    run(w, 120);
    const before = JSON.stringify(w.capture());
    for (const o of w.orgs) readMolecular(o);
    assert.equal(JSON.stringify(w.capture()), before);
  });
});

describe("Phase 20: what DNA breaks do to the drop", () => {
  it("repair costs the cell energy, and only when there is something to repair", () => {
    const w = new World(7);
    const o = w.orgs.find((x) => !x.dead)!;
    o.energy = 40;
    assert.equal(stepMolecular(o, 0, DT), 0);
    ensureMol(o).dna = 10;
    const cost = stepMolecular(o, 0, DT);
    assert.ok(cost > 0 && o.mol!.dna < 10);
    near(cost, (10 - o.mol!.dna) * DNA_REPAIR_COST, 1e-9, "price per break");
    o.energy = 5;
    assert.equal(stepMolecular(o, 0, DT), 0);
  });

  it("unrepaired breaks raise the mutation size at division", () => {
    const w = new World(7);
    const o = w.orgs.find((x) => !x.dead)!;
    const calmAmp = w.mutAmp(o);
    ensureMol(o);
    assert.equal(w.mutAmp(o), calmAmp);
    o.mol!.dna = 20;
    near(w.mutAmp(o) / calmAmp, mutationBoost(20), 1e-12, "amplitude");
  });
});

/** Laboratory drop with 24 bacteria, protocol not locked. */
function bacteria(seed: number) {
  const w = new World(seed);
  w.setMode("laboratory");
  for (const o of w.orgs) o.dead = true;
  w.recount();
  w.microbes.clear();
  w.chemicals.doc.values.fill(0.6);
  w.chemicals.doc.touch();
  for (let i = 0; i < 24; i++) {
    const r = 170 * Math.sqrt((i + 0.5) / 24);
    w.sow(PRESETS.scavenger, CX + Math.cos(i * 2.399) * r, CY + Math.sin(i * 2.399) * r);
  }
  w.markBooks();
  return w;
}
const residuals = (w: World) => {
  const c = w.conservation();
  return [c.carbon, c.nitrogen, c.phosphorus, c.oxygen].map((x) => Math.abs(x.residual));
};

describe("Phase 20: UV pulse (A031)", () => {
  it("hits the cells within the radius only and makes breaks and reactive oxygen at once", () => {
    const w = bacteria(1);
    const target = w.orgs.find((o) => !o.dead)!;
    const inside = w.orgs.filter((o) => !o.dead && Math.hypot(o.x - target.x, o.y - target.y) <= 40).length;
    const rng = w.rng.state;
    assert.equal(w.uvPulse(target.x, target.y, 40, 1), inside);
    assert.equal(w.rng.state, rng);
    assert.equal(profiles(w), inside);
    assert.ok(target.mol!.dna > 10 && target.phys.ros >= 0.5);
  });

  it("is refused under a locked protocol, outside the drop and without a dose, and then changes nothing", () => {
    const w = bacteria(1);
    const before = JSON.stringify(w.capture());
    assert.equal(w.uvPulse(CX, CY, 400, 0), 0);
    assert.equal(w.uvPulse(CX, CY, Number.NaN, 1), 0);
    assert.equal(w.uvPulse(-1e5, CY, 400, 1), 0);
    assert.equal(JSON.stringify(w.capture()), before);
    w.setProtocolLock(true);
    const locked = JSON.stringify(w.capture());
    assert.equal(w.uvPulse(CX, CY, 400, 3), 0);
    assert.equal(JSON.stringify(w.capture()), locked);
  });

  it("a strong dose kills by the existing oxidative limit, a weak one does not", () => {
    const deaths = (dose: number) => {
      let n = 0;
      for (const seed of [1, 2, 3]) {
        const w = bacteria(seed);
        run(w, 60);
        w.uvPulse(CX, CY, 400, dose);
        for (let i = 0; i < 600; i++) w.step(0.1);
        n += w.journal.filter((e) => e.type === "death" && e.detail === "oxidative").length;
      }
      return n;
    };
    const [weak, strong] = [deaths(0.3), deaths(3)];
    assert.equal(weak, 0);
    assert.ok(strong >= 10, `strong ${strong}`);
  });

  it("carries no matter, keeps every book closed and continues exactly after a save", () => {
    for (const seed of [2, 6]) {
      const a = bacteria(seed);
      a.addSubstanceUniform("peroxide", 0.05 * a.geometry.volumeUl);
      a.addSubstanceUniform("copper", 0.05 * a.geometry.volumeUl);
      run(a, 60);
      const before = residuals(a);
      a.uvPulse(CX, CY, 400, 3);
      assert.deepEqual(residuals(a), before);
      run(a, 60);
      const b = new World(999);
      assert.equal(b.applyCapture(JSON.stringify(a.capture())), true);
      run(a, 600);
      run(b, 600);
      assert.equal(JSON.stringify(b.capture()), JSON.stringify(a.capture()));
      for (const r of residuals(a)) assert.ok(r < 1e-9, `seed ${seed}: ${r}`);
      assert.ok(Math.abs(a.lazyBalance()!.copper) < 1e-12);
      for (const r of Object.values(a.chemicals.lazy!.reagentResiduals(a.geometry.volumeUl))) assert.ok(Math.abs(r) < 1e-12);
    }
  });
});

describe("Phase 20: registry", () => {
  it("declares the profile and the UV pulse", () => {
    for (const id of ["A030", "A031"]) assert.ok(ASSUMPTIONS.some((a) => a.id === id), id);
  });
});
