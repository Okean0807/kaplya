import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DNA_CRITICAL,
  DNA_MAX,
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
    assert.ok(worst > DNA_CRITICAL && worst <= DNA_MAX, `without repair ${worst}`);
    let fixed = 0;
    for (let i = 0; i < 6000; i++) fixed = dnaStep(fixed, 0.076 * 0.1, 0.85, 0.1).dna;
    assert.ok(fixed < DNA_CRITICAL, `with repair ${fixed}`);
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
    assert.ok(weak.dna < DNA_CRITICAL && strong.dna > DNA_CRITICAL && strong.dna <= DNA_MAX && strong.ros <= 1.5);
    assert.equal(phageMrna(null), 0);
    near(phageMrna({ elapsed: 2, lysogenic: false, genome: { latent: 4 } }), 0.5, 1e-12, "phage");
    assert.equal(phageMrna({ elapsed: 2, lysogenic: true, genome: { latent: 4 } }), 0);
  });
});
