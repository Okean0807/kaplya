import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { poolCarbon } from "./environment.ts";
import { HETERO_VMAX_SCALE, assimilate } from "./metabolism.ts";
import { ABX_IC50, GLUCOSE_HALF, GLUCOSE_VMAX_RATIO } from "./phase11.ts";
import { uptakeCapacity } from "../ecology/trophic.ts";
import { fitHill, isMonotoneDecreasing, relativeTo } from "../lab/dose-response.ts";
import { ABX_DOSES, PHASE13_PRESET_IDS, headlineExperiment, presetById, presetList } from "../lab/presets.ts";
import { experimentHash, runToEnd, validate } from "../lab/runner.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import { MATURE_FRACTION } from "../world/reproduction.ts";

const DT = 1 / 30;

function emptyLab(seed: number) {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  w.orgs.length = 0;
  w.spores.length = 0;
  w.detritus.length = 0;
  w.nectar.length = 0;
  w.toxins.length = 0;
  w.puffs.length = 0;
  return w;
}

const live = (w: World) => w.orgs.filter((o) => !o.dead);

describe("Phase 13: structural maturation before division (A018)", () => {
  it("matures immature undamaged cells in 1 : 0.16 : 0.03 stoichiometry with conserved C/N/P", () => {
    const w = emptyLab(5);
    w.chemicals.doc.scaleToMean(0.7);
    w.chemicals.ammonium.scaleToMean(0.9);
    w.chemicals.phosphate.scaleToMean(0.9);
    w.chemicals.oxygen.scaleToMean(0.9);
    w.sow(PRESETS.scavenger, CX, CY);
    const cell = live(w)[0]!;
    const targetC = poolCarbon(cell.biomass);
    const deficit = targetC * 0.5;
    cell.structuralC = targetC * 0.5;
    cell.structuralN = cell.structuralC * 0.16;
    cell.structuralP = cell.structuralC * 0.03;
    cell.reduced = deficit * 1.4;
    cell.reducedN = deficit * 0.16 * 1.4;
    cell.reducedP = deficit * 0.03 * 1.4;
    if (cell.phys) cell.phys.damage = 0;
    w.markBooks();

    w.step(DT);

    assert.ok(cell.structuralC > targetC * 0.99, `expected maturation toward ${targetC}, got ${cell.structuralC}`);
    assert.ok(Math.abs(cell.structuralN - cell.structuralC * 0.16) < 1e-12, "N stoichiometry conserved");
    assert.ok(Math.abs(cell.structuralP - cell.structuralC * 0.03) < 1e-12, "P stoichiometry conserved");
    const cons = w.conservation();
    assert.ok(Math.abs(cons.carbon.residual) < 1e-9, `C residual ${cons.carbon.residual}`);
    assert.ok(Math.abs(cons.nitrogen.residual) < 1e-9, `N residual ${cons.nitrogen.residual}`);
    assert.ok(Math.abs(cons.phosphorus.residual) < 1e-9, `P residual ${cons.phosphorus.residual}`);
  });

  it("blocks division below MATURE_FRACTION structuralC and allows division once matured", () => {
    const runThreshold = (startFrac: number) => {
      const w = emptyLab(7);
      w.chemicals.doc.scaleToMean(0.7);
      w.chemicals.ammonium.scaleToMean(0.9);
      w.chemicals.phosphate.scaleToMean(0.9);
      w.chemicals.oxygen.scaleToMean(0.9);
      w.sow(PRESETS.scavenger, CX, CY);
      const cell = live(w)[0]!;
      const targetC = poolCarbon(cell.biomass);
      cell.age = 20;
      cell.energy = 80;
      cell.structuralC = targetC * startFrac;
      cell.structuralN = cell.structuralC * 0.16;
      cell.structuralP = cell.structuralC * 0.03;
      // Stock reserves above the mature threshold; if startFrac < 0.95 with zero remaining reserve deficit, keep reserve small enough not to jump past 0.95 immediately
      if (startFrac < MATURE_FRACTION) {
        cell.reduced = targetC * 0.05;
        cell.reducedN = cell.reduced * 0.16;
        cell.reducedP = cell.reduced * 0.03;
        // Simulate minor oxidative stress so damage gate holds maturation at startFrac on the first step
        if (cell.phys) cell.phys.damage = 0.01;
      } else {
        cell.reduced = targetC * 0.8;
        cell.reducedN = cell.reduced * 0.16;
        cell.reducedP = cell.reduced * 0.03;
      }
      w.markBooks();
      w.step(DT);
      return live(w).length;
    };

    assert.equal(runThreshold(0.5), 1, "immature cell must not divide even with ample energy");
    assert.equal(runThreshold(0.98), 2, "mature cell above MATURE_FRACTION divides immediately");
  });

  it("eliminates residual high-dose escape divisions under uniform antibiotic (mean <= 1.0, max <= 0.5)", () => {
    const base = presetById("antibiotic-dose-uniform-0")!;
    const ratios: number[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const rep = runToEnd({
        ...structuredClone(base),
        seed,
        duration: 55,
        sampleInterval: 5,
        interventions: [{ time: 15, type: "ADD_SUBSTANCE", parameters: { substance: "antibiotic", amount: 0.2, uniform: 1 } }],
      }).replicates[0]!;
      const pts = rep.series.find((s) => s.measurementId === "divisions")!.points;
      const d15 = pts.find((p) => Math.abs(p.experimentTime - 15) < 0.1)!.value;
      const d55 = pts[pts.length - 1]!.value;
      ratios.push((d55 - d15) / 16);
    }
    const mean = ratios.reduce((a, b) => a + b, 0) / ratios.length;
    const max = Math.max(...ratios);
    assert.ok(mean <= 1.0, `residual divisions mean=${mean.toFixed(3)}`);
    assert.ok(max <= 0.5, `residual divisions max=${max.toFixed(3)}`);
  });

  it("eliminates the small-inoculum escape effect at N0 = 6 under rich medium", () => {
    const base = presetById("antibiotic-dose-bacteria-0")!;
    const spread0 = (total: number) => {
      if (total <= 0) return [];
      const sites = 61;
      const golden = Math.PI * (3 - Math.sqrt(5));
      return Array.from({ length: sites }, (_, i) => {
        const rad = 340 * Math.sqrt((i + 0.5) / sites);
        const ang = i * golden;
        return {
          time: 0,
          type: "ADD_SUBSTANCE" as const,
          parameters: { substance: "antibiotic", amount: total / sites, x: CX + rad * Math.cos(ang), y: CY + rad * Math.sin(ang) },
        };
      });
    };
    const t50 = 48;
    const rates = ABX_DOSES.map((d) => {
      const res = runToEnd({
        ...structuredClone(base),
        duration: t50,
        sampleInterval: t50,
        replicates: 6,
        seed: 1,
        parameters: { ...base.parameters, "initial.organic": 0.7, "population.bacteria": 6 },
        interventions: spread0(d),
      });
      let sum = 0;
      for (const rep of res.replicates) {
        const pts = rep.series.find((s) => s.measurementId === "population")!.points;
        sum += Math.log(Math.max(1, pts[pts.length - 1]!.value) / Math.max(1, pts[0]!.value)) / t50;
      }
      return Math.max(0, sum / res.replicates.length);
    });
    const rel = relativeTo(rates);
    assert.ok(isMonotoneDecreasing(rel, 0.1), `N0=6 rel=${rel.join(",")}`);
    assert.ok(rel[rel.length - 1]! < 0.35, `N0=6 high dose rel=${rel[rel.length - 1]}`);
    const fit = fitHill(ABX_DOSES, rel);
    assert.ok(fit.ic50 > ABX_IC50 / 2.5 && fit.ic50 < ABX_IC50 * 2.5, `N0=6 IC50=${fit.ic50.toFixed(3)}`);
  });
});

describe("Phase 13: 3D-uniform and z-targeted ADD_SUBSTANCE", () => {
  const layerMean = (f: { nx: number; ny: number; get(i: number, j: number, k: number): number }, k: number) => {
    let sum = 0;
    for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) sum += f.get(i, j, k);
    return sum / (f.nx * f.ny);
  };

  it("distributes uniform doses equally across all 4 vertical layers and closes lazy & matter books", () => {
    const w = emptyLab(11);
    w.markBooks();
    const vol = w.geometry.volumeUl;
    const mass = 0.05 * vol;
    w.addSubstanceUniform("antibiotic", mass);
    w.addSubstanceUniform("copper", mass * 0.5);
    w.addSubstanceUniform("phosphate", mass * 0.25);

    const abx = w.chemicals.lazy!.fields.antibiotic!;
    const layerMeans = Array.from({ length: abx.nz }, (_, k) => layerMean(abx, k));
    assert.ok(Math.max(...layerMeans) - Math.min(...layerMeans) < 1e-12, `layer spread ${layerMeans.join(",")}`);

    for (let i = 0; i < 60; i++) w.step(DT);
    const gaps = w.lazyBalance()!;
    assert.ok(Math.abs(gaps.antibiotic) < 1e-12, `antibiotic gap ${gaps.antibiotic}`);
    assert.ok(Math.abs(gaps.copper) < 1e-12, `copper gap ${gaps.copper}`);
    assert.ok(Math.abs(w.conservation().phosphorus.residual) < 1e-12, "phosphorus book closed");
  });

  it("supports optional z parameter in lab ADD_SUBSTANCE intervention", () => {
    const wBottom = emptyLab(12);
    wBottom.markBooks();
    wBottom.addSubstance("copper", 0.02 * wBottom.geometry.volumeUl, CX, CY, 0);
    const wTop = emptyLab(12);
    wTop.markBooks();
    wTop.addSubstance("copper", 0.02 * wTop.geometry.volumeUl, CX, CY, wTop.geometry.heightUm);

    const cuB = wBottom.chemicals.lazy!.fields.copper!;
    const cuT = wTop.chemicals.lazy!.fields.copper!;
    assert.ok(layerMean(cuB, 0) > layerMean(cuB, cuB.nz - 1), "z=0 concentrates in bottom layer");
    assert.ok(layerMean(cuT, cuT.nz - 1) > layerMean(cuT, 0), "z=height concentrates in top layer");
  });
});

describe("Phase 13: single-Monod DOC uptake (A019)", () => {
  it("saturates DOC once with K = 0.08, order < 1 at low c, and calibrated vmax scales", () => {
    assert.equal(HETERO_VMAX_SCALE, 1.8);
    assert.equal(GLUCOSE_VMAX_RATIO, 2.5);
    assert.ok(ASSUMPTIONS.some((a) => a.id === "A018"));
    assert.ok(ASSUMPTIONS.some((a) => a.id === "A019"));

    const cap = uptakeCapacity(PRESETS.scavenger);
    const docRate = (doc: number, glucose?: number) => {
      const m = assimilate(
        {
          photo: 0,
          scavenge: PRESETS.scavenger.scavenge,
          filter: PRESETS.scavenger.filter,
          hunt: 0,
          speed: PRESETS.scavenger.speed,
          size: PRESETS.scavenger.size,
          armor: PRESETS.scavenger.armor,
          life: 0,
          mutate: 0,
          school: 0,
          venom: 0,
          latch: 0,
          graze: 0,
          sip: 0,
          light: 0.5,
          zUm: 0,
          heightUm: 500,
          turbidity: 0,
          mineralFactor: 1,
          temperatureC: 20,
          medium: { oxygen: 0.9, co2: 0.4, doc, nitrogen: 1.1, phosphorus: 0.9, solids: 0.1, pH: 7.2, ...(glucose !== undefined ? { glucose } : {}) },
          favored: false,
          dormant: false,
          weatherSnow: false,
          lightPower: 1,
          headcount: 0,
          latchers: 0,
          venoms: 0,
          toxinCost: 0,
          limitation: "multiplicative",
        },
        1,
        40,
      );
      return glucose !== undefined ? (m.heteroGlucose ?? 0) * cap : m.heterotrophy * cap;
    };

    const rDocMax = docRate(100);
    const rDocHalf = docRate(0.08);
    assert.ok(Math.abs(rDocHalf / rDocMax - 0.5) < 0.02, `DOC K=0.08 ratio ${(rDocHalf / rDocMax).toFixed(4)}`);
    const docOrder = Math.log(docRate(0.006) / docRate(0.004)) / Math.log(0.006 / 0.004);
    assert.ok(docOrder > 0.8 && docOrder < 0.98, `DOC low-c kinetic order ${docOrder.toFixed(4)}`);

    const rGluMax = docRate(0, 100);
    const rGluHalf = docRate(0, GLUCOSE_HALF);
    assert.ok(Math.abs(rGluHalf / rGluMax - 0.5) < 0.02, `Glucose K=0.02 ratio ${(rGluHalf / rGluMax).toFixed(4)}`);
    assert.ok(docRate(0, 0.02) > 4 * docRate(0.02), "glucose outperforms equal low-concentration DOC by > 4x");
  });
});

describe("Phase 13: presets, 45 preserved hashes, ecological pairs, and exact resume", () => {
  const PINNED_23: Record<string, string> = {
    ...(JSON.parse(readFileSync(new URL("../lab/preset-hashes.fixture.json", import.meta.url), "utf8")) as Record<string, string>),
    "phosphate-pulse": "307d13e2",
    "phosphate-pulse-control": "c94987b0",
  };
  const PINNED_22_PHASE11_12: Record<string, string> = {
    "glucose-vs-doc": "a7c69745",
    "glucose-vs-doc-control": "f8cabadd",
    "antibiotic-dose-0": "16a89804",
    "antibiotic-dose-0.01": "5a5223f9",
    "antibiotic-dose-0.025": "9ffe89a5",
    "antibiotic-dose-0.05": "73c836fd",
    "antibiotic-dose-0.1": "e866a9c6",
    "antibiotic-dose-0.2": "bfc559b2",
    persisters: "9d2c9590",
    "persisters-control": "0cd47f08",
    "copper-weak-eps": "93069b88",
    "copper-strong-eps": "e4501f35",
    "copper-control": "fdc22420",
    "antibiotic-dose-bacteria-0": "d6380d62",
    "antibiotic-dose-bacteria-0.01": "df3e16af",
    "antibiotic-dose-bacteria-0.025": "b8e9ed46",
    "antibiotic-dose-bacteria-0.05": "6d5117df",
    "antibiotic-dose-bacteria-0.1": "5622acd5",
    "antibiotic-dose-bacteria-0.2": "34cbda17",
    "persisters-bacteria": "33185e1f",
    "persisters-bacteria-control": "ae826c80",
    "growth-curve": "9e126871",
  };

  it("all Phase 13 presets are valid and all 45 earlier presets keep identical experimentHash", () => {
    const all = new Map([...presetList(), headlineExperiment()].map((p) => [p.id, p]));
    assert.equal(Object.keys(PINNED_23).length + Object.keys(PINNED_22_PHASE11_12).length, 45);
    for (const [id, hash] of Object.entries({ ...PINNED_23, ...PINNED_22_PHASE11_12 })) {
      const def = all.get(id);
      assert.ok(def, `missing preset ${id}`);
      assert.equal(experimentHash(def), hash, `hash changed for ${id}`);
    }
    assert.equal(PHASE13_PRESET_IDS.length, ABX_DOSES.length + 6);
    for (const id of PHASE13_PRESET_IDS) {
      assert.ok(!(id in PINNED_23) && !(id in PINNED_22_PHASE11_12), id);
      const def = presetById(id)!;
      assert.ok(def, id);
      assert.equal(validate(def).filter((w) => w.code === "NUMERICAL_ERROR").length, 0, id);
    }
  });

  it("antibiotic-dose-uniform series shows monotone reduction, IC50 near 0.05, and closed carbon books", () => {
    // Phase 16 (rule 8a): same claim, measured on 6 seeded replicates (seeds 3302..3307) instead of one.
    // A single seed with a tolerance of 0 on a discrete division counter is brittle against the +-1 division
    // that a thinner bottom layer (GRID_NZ = 6) can move; the replicate mean must still be strictly monotone.
    // Phase 19 (rule 8a): 24 seeds (3302..3325), same criterion. The 0.01 dose changes divisions by less than their noise
    // (0.06 ± 0.10 over 96 seeds), so its effect is also required in the growth rate, strictly and on every seed.
    const REPS = 24;
    const meanDivs: number[] = [];
    const growth: number[][] = [];
    for (const d of ABX_DOSES) {
      const res = runToEnd({ ...presetById(`antibiotic-dose-uniform-${d}`)!, replicates: REPS });
      growth.push(res.replicates.map((rep) => rep.final.drugGrowth!));
      assert.equal(res.replicates.length, REPS);
      let sum = 0;
      for (const rep of res.replicates) {
        assert.ok(Math.abs(rep.final.carbonGap!) < 1e-9, `dose ${d} carbonGap ${rep.final.carbonGap}`);
        sum += rep.final.divisions!;
      }
      meanDivs.push(sum / REPS);
    }
    const rel = relativeTo(meanDivs);
    // Phase 21A (rule 8a, decided by the owner). Divisions must fall strictly over 0 > 0.025 > 0.05. The pair 0 / 0.01 is left to
    // the growth rate below, on every seed: its difference in divisions is noise (0.06 ± 0.10 before, 0.05 ± 0.14 after).
    // Doses 0.05-0.2 are a plateau of 0-8 divisions per run, and 96 seeds do not order it (0.1 against 0.2: -0.09 ± 0.11),
    // so instead of an order each of the three must stay below 35 % of the control (before: only 0.2).
    const [none0, , low, plateau] = meanDivs;
    assert.ok(none0! > low! && low! > plateau!, `mean divisions do not fall: ${meanDivs.join(",")}`);
    assert.deepEqual(ABX_DOSES.slice(3), [0.05, 0.1, 0.2]);
    for (let k = 3; k < rel.length; k++) assert.ok(rel[k]! < 0.35, `dose ${ABX_DOSES[k]} rel=${rel[k]}`);
    assert.deepEqual(ABX_DOSES.slice(0, 3), [0, 0.01, 0.025]);
    for (let k = 0; k < REPS; k++) {
      const [none, weak, mid] = growth.map((g) => g[k]!);
      assert.ok(none! > weak! && weak! > mid!, `replicate ${k}: growth ${none}, ${weak}, ${mid}`);
    }
    const fit = fitHill(ABX_DOSES, rel);
    assert.ok(fit.ic50 > ABX_IC50 / 2.5 && fit.ic50 < ABX_IC50 * 2.5, `uniform IC50=${fit.ic50.toFixed(3)}`);
  });

  it("ecological pairs support sip, predators (hunter/ambush), and parasites with closed carbon", () => {
    const sipT = runToEnd(presetById("sip-with-producers")!).replicates[0]!;
    const sipC = runToEnd(presetById("sip-isolated")!).replicates[0]!;
    assert.ok(Math.abs(sipT.final.carbonGap!) < 1e-9 && Math.abs(sipC.final.carbonGap!) < 1e-9);
    assert.ok(sipT.final.divisions! > sipC.final.divisions!, `sip divs ${sipT.final.divisions} vs ${sipC.final.divisions}`);
    assert.ok(sipT.final.biomass! > sipC.final.biomass!, `sip biomass ${sipT.final.biomass} vs ${sipC.final.biomass}`);

    for (const predId of ["predator-hunter-prey", "predator-ambush-prey"] as const) {
      const rep = runToEnd(presetById(predId)!).replicates[0]!;
      assert.ok(Math.abs(rep.final.carbonGap!) < 1e-9, `${predId} carbonGap ${rep.final.carbonGap}`);
      const peakPred = Math.max(...rep.series.find((s) => s.measurementId === "predation")!.points.map((p) => p.value));
      assert.ok(peakPred > 0, `${predId} peak predation ${peakPred}`);
    }

    const parT = runToEnd(presetById("parasite-with-host")!).replicates[0]!;
    const parC = runToEnd(presetById("parasite-isolated")!).replicates[0]!;
    assert.ok(Math.abs(parT.final.carbonGap!) < 1e-9 && Math.abs(parC.final.carbonGap!) < 1e-9);
    assert.ok(parT.final.divisions! > parC.final.divisions!, `parasite divs ${parT.final.divisions} vs ${parC.final.divisions}`);
    assert.ok(parT.final.biomass! > parC.final.biomass!, `parasite biomass ${parT.final.biomass} vs ${parC.final.biomass}`);

    // Direct step probe verifying parasite host-attachment occurs when hosts are present
    const w = new World(3404);
    w.setMode("laboratory");
    w.setProtocolLock(true);
    w.applyLabControls({
      orbit: false,
      book: true,
      phageCount: 0,
      organic: 0.7,
      nitrogen: 0.4,
      phosphorus: 0.3,
      light: 1.1,
      populations: [
        { preset: "parasite", count: 10 },
        { preset: "algae", count: 36 },
        { preset: "scavenger", count: 20 },
      ],
    });
    let maxAttached = 0;
    for (let i = 0; i < 900; i++) {
      w.step(0.1);
      const att = w.orgs.filter((o) => !o.dead && o.host >= 0).length;
      if (att > maxAttached) maxAttached = att;
    }
    assert.ok(maxAttached > 0, `expected host attachment in parasite-with-host, got ${maxAttached}`);
  });

  it("resumes bit-identically after capture/applyCapture under uniform antibiotic and predator-prey worlds", () => {
    const a = emptyLab(15);
    a.chemicals.doc.scaleToMean(0.7);
    for (let i = 0; i < 8; i++) a.sow(PRESETS.scavenger, CX - 40 + i * 10, CY);
    a.markBooks();
    a.addSubstanceUniform("antibiotic", 0.05 * a.geometry.volumeUl);
    for (let i = 0; i < 90; i++) a.step(DT);
    const savedA = JSON.stringify(a.capture());
    const b = new World(99);
    assert.equal(b.applyCapture(savedA), true);
    for (let i = 0; i < 90; i++) {
      a.step(DT);
      b.step(DT);
    }
    assert.equal(JSON.stringify(b.capture()), JSON.stringify(a.capture()), "uniform antibiotic exact continuation");

    const p1 = new World(3402);
    p1.setMode("laboratory");
    p1.setProtocolLock(true);
    p1.applyLabControls({
      orbit: false,
      book: true,
      phageCount: 0,
      organic: 0.7,
      populations: [
        { preset: "hunter", count: 6 },
        { preset: "algae", count: 24 },
        { preset: "scavenger", count: 16 },
      ],
    });
    for (let i = 0; i < 90; i++) p1.step(DT);
    const savedP = JSON.stringify(p1.capture());
    const p2 = new World(99);
    assert.equal(p2.applyCapture(savedP), true);
    for (let i = 0; i < 90; i++) {
      p1.step(DT);
      p2.step(DT);
    }
    assert.equal(JSON.stringify(p2.capture()), JSON.stringify(p1.capture()), "predator-prey exact continuation");
  });
});
