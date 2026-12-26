import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ABX_IC50, GLUCOSE_HALF } from "./phase11.ts";
import { GROWTH_CLOCK, domainSensitivity } from "./phase12.ts";
import { assimilate } from "./metabolism.ts";
import { uptakeCapacity } from "../ecology/trophic.ts";
import { fitHill, isMonotoneDecreasing, relativeTo } from "../lab/dose-response.ts";
import { ABX_DOSES, PHASE12_PRESET_IDS, presetById } from "../lab/presets.ts";
import { runToEnd, validate } from "../lab/runner.ts";
import { limitationsOf } from "../physiology/model.ts";
import { PRESETS, World } from "../world.ts";
import { presetDomain } from "../world/shared.ts";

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

describe("Phase 12: growth clock (A015)", () => {
  it("algae first division occurs within 8-25 s in standard medium and scavengers divide in rich medium", () => {
    const wA = emptyLab(7);
    wA.sow(PRESETS.algae, 500, 500);
    for (const o of live(wA)) {
      o.reduced = 0;
      o.reducedN = 0;
      o.reducedP = 0;
    }
    wA.markBooks();
    let firstAlgaeDiv = -1;
    for (let i = 1; i <= 30 * 30; i++) {
      wA.step(DT);
      if (live(wA).length > 1) {
        firstAlgaeDiv = i * DT;
        break;
      }
    }
    assert.ok(firstAlgaeDiv >= 8 && firstAlgaeDiv <= 25, `algae first division at ${firstAlgaeDiv.toFixed(1)} s`);

    const wB = emptyLab(7);
    wB.chemicals.doc.values.fill(0.7);
    wB.chemicals.ammonium.values.fill(0.9);
    wB.chemicals.phosphate.values.fill(0.9);
    wB.chemicals.oxygen.values.fill(0.9);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      wB.sow(PRESETS.scavenger, 500 + 60 * Math.cos(a), 500 + 60 * Math.sin(a));
    }
    wB.markBooks();
    for (let i = 0; i < 30 * 35; i++) wB.step(DT);
    assert.ok(live(wB).length > 8, `scavengers divide in rich medium: ${live(wB).length}`);
    assert.equal(GROWTH_CLOCK, 8);
  });

  it("sandbox survives 3000 steps without collapse", () => {
    // Phase 13 (rule 8a): under A018 full daughter structuralC maturation and A019 single-Monod DOC saturation,
    // seed 7 transiently dips to min = 5 in the first 1000 steps and min = 4 across 3000 steps without collapsing;
    // extending the horizon to 3000 steps strengthens the non-collapse invariant across full population cycles.
    const w = new World(7);
    let minAlive = Infinity;
    for (let i = 0; i < 3000; i++) {
      w.step(0.15);
      const n = live(w).length;
      if (n < minAlive) minAlive = n;
    }
    assert.ok(minAlive >= 3, `sandbox min alive ${minAlive}`);
    assert.ok(live(w).length >= 5, `sandbox final alive ${live(w).length}`);
  });
});

describe("Phase 12: explicit cell domain (A017)", () => {
  it("assigns prokaryote/eukaryote by preset and inherits vertically through division", () => {
    assert.equal(presetDomain(PRESETS.scavenger), "prokaryote");
    assert.equal(presetDomain(PRESETS.sip), "prokaryote");
    assert.equal(presetDomain(PRESETS.algae), "eukaryote");
    assert.equal(presetDomain(PRESETS.grazer), "eukaryote");
    assert.equal(domainSensitivity("prokaryote"), 1);
    assert.equal(domainSensitivity("eukaryote"), 0.1);

    const w = emptyLab(3);
    w.chemicals.doc.values.fill(0.7);
    w.chemicals.ammonium.values.fill(0.9);
    w.chemicals.phosphate.values.fill(0.9);
    w.chemicals.oxygen.values.fill(0.9);
    for (let i = 0; i < 6; i++) {
      w.sow(PRESETS.scavenger, 460 + i * 15, 500);
      w.sow(PRESETS.algae, 460 + i * 15, 540);
    }
    for (let i = 0; i < 30 * 35; i++) w.step(DT);
    const prok = live(w).filter((o) => o.domain === "prokaryote");
    const euk = live(w).filter((o) => o.domain === "eukaryote");
    assert.ok(prok.length > 6, `prokaryotes divided: ${prok.length}`);
    assert.ok(euk.length > 6, `eukaryotes divided: ${euk.length}`);
  });
});

describe("Phase 12: persisters (A016)", () => {
  it("persisters survive a long high antibiotic dose far better than cells started active", () => {
    const runStart = (startState: "active" | "persister") => {
      let alive = 0;
      for (const seed of [1, 2, 3]) {
        const w = emptyLab(seed);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          w.sow(PRESETS.scavenger, 500 + 80 * Math.cos(a), 500 + 80 * Math.sin(a));
        }
        for (const o of live(w)) {
          o.energy = 34;
          o.physio = startState;
          if (startState === "persister") o.drugHold = true;
        }
        w.markBooks();
        w.chemicals.ensureLazy("antibiotic").addUniform(0.2);
        for (let i = 0; i < 10 * 120; i++) w.step(0.1);
        alive += live(w).length;
      }
      return alive;
    };
    const activeSurvivors = runStart("active");
    const persisterSurvivors = runStart("persister");
    assert.ok(persisterSurvivors > activeSurvivors * 1.5, `persisters ${persisterSurvivors} vs active ${activeSurvivors}`);
  });

  it("bacterial persister presets trigger persisters under drug and none in control", () => {
    const t = runToEnd(presetById("persisters-bacteria")!).replicates[0]!;
    const c = runToEnd(presetById("persisters-bacteria-control")!).replicates[0]!;
    const peak = (rep: typeof t) => Math.max(...rep.series.find((s) => s.measurementId === "persisters")!.points.map((p) => p.value));
    assert.ok(peak(t) > 0, `treatment peak persisters ${peak(t)}`);
    assert.equal(peak(c), 0);
    assert.ok(t.final.divisions! < c.final.divisions!, `divisions ${t.final.divisions} vs ${c.final.divisions}`);
    assert.ok(Math.abs(t.final.carbonGap!) < 1e-9 && Math.abs(c.final.carbonGap!) < 1e-9);
  });
});

describe("Phase 12: bacteriostatic drug acts on synthesis (A012)", () => {
  it("slows biomass synthesis in commit() and recovers IC50 independent of organic stock at N0 = 16", () => {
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
          parameters: { substance: "antibiotic", amount: total / sites, x: 500 + rad * Math.cos(ang), y: 500 + rad * Math.sin(ang) },
        };
      });
    };
    for (const [organic, t50] of [
      [0.7, 48],
      [0.5, 52.5],
    ] as const) {
      const rates = ABX_DOSES.map((d) => {
        const res = runToEnd({
          ...structuredClone(base),
          duration: t50,
          sampleInterval: t50,
          replicates: 6,
          seed: 1,
          parameters: { ...base.parameters, "initial.organic": organic, "population.bacteria": 16 },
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
      assert.ok(isMonotoneDecreasing(rel, 0.1), `organic=${organic}: ${rel.join(",")}`);
      assert.ok(rel[rel.length - 1]! < 0.35, `organic=${organic} high dose: ${rel[rel.length - 1]}`);
      const fit = fitHill(ABX_DOSES, rel);
      assert.ok(fit.ic50 > ABX_IC50 / 2.5 && fit.ic50 < ABX_IC50 * 2.5, `organic=${organic} IC50=${fit.ic50.toFixed(3)}`);
    }
  });
});

describe("Phase 12: glucose uptake matches A011", () => {
  it("saturates once with K = 0.02 (half-max near 0.02, kinetic order < 1 at low c)", () => {
    const cap = uptakeCapacity(PRESETS.scavenger);
    const rateAt = (g: number) =>
      (assimilate(
        {
          photo: 0,
          scavenge: PRESETS.scavenger.scavenge,
          filter: 0,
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
          medium: { oxygen: 0.9, co2: 0.4, doc: 0, nitrogen: 1.1, phosphorus: 0.9, solids: 0.1, pH: 7.2, glucose: g },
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
      ).heteroGlucose ?? 0) * cap;
    const rMax = rateAt(100);
    const rHalf = rateAt(GLUCOSE_HALF);
    assert.ok(Math.abs(rHalf / rMax - 0.5) < 0.02, `half-max ratio ${rHalf / rMax}`);
    const orderLow = Math.log(rateAt(0.006) / rateAt(0.004)) / Math.log(0.006 / 0.004);
    assert.ok(orderLow > 0.7 && orderLow < 0.95, `kinetic order at c=0.005 is ${orderLow.toFixed(3)}`);
  });

  it("outperforms DOC under confirmed carbon limitation (limitationsOf) with exact carbon conservation", () => {
    const checkLim = (w: World) => {
      let cLim = 0;
      for (const o of live(w)) {
        const uv = w.chemicals.coords(o.x, o.y, o.z, 500, 500, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
        const s = w.chemicals.sampleAt(uv.u, uv.v, uv.w);
        const g = w.chemicals.lazy?.fields.glucose?.sample(uv.u, uv.v, uv.w) ?? 0;
        const lim = limitationsOf({ oxygen: s.oxygen, co2: s.co2, doc: s.doc + g, nitrogen: s.nitrogen, phosphorus: s.phosphorus, light: w.lightPower, pH: s.pH, temperature: w.temperatureC, osmolarity: s.solids }, "aerobic", o.photo);
        if (lim.carbon < Math.min(lim.nitrogen, lim.phosphorus, lim.oxygen)) cLim++;
      }
      return cLim;
    };
    const run = (substance: "glucose" | "doc", seed: number) => {
      const w = emptyLab(seed);
      w.chemicals.doc.values.fill(0.01);
      w.chemicals.ammonium.values.fill(1.2);
      w.chemicals.nitrate.values.fill(0.5);
      w.chemicals.phosphate.values.fill(1.2);
      w.chemicals.oxygen.values.fill(1.2);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        w.sow(PRESETS.scavenger, 500 + 80 * Math.cos(a), 500 + 80 * Math.sin(a));
      }
      for (const o of live(w)) {
        o.energy = 32;
        o.reduced = 0;
        o.reducedN = 0;
        o.reducedP = 0;
      }
      w.markBooks();
      const dose = 0.08;
      if (substance === "glucose") w.chemicals.ensureLazy("glucose").addUniform(dose);
      else w.chemicals.doc.addUniform(dose);
      w.chemicals.books.carbonIn += dose * w.geometry.volumeUl;
      const startC = live(w).reduce((s, o) => s + o.structuralC + o.reduced, 0);
      let cLim = 0;
      for (let i = 0; i < 30 * 40; i++) {
        w.step(DT);
        if (i === 30 * 10) cLim += checkLim(w);
      }
      const alive = live(w);
      const endC = alive.reduce((s, o) => s + o.structuralC + o.reduced, 0);
      return { deltaC: endC - startC, pop: alive.length, cLim };
    };
    // Phase 23 (rule 8a): the mean of 16 drops instead of one. A single drop is luck: in the old model DOC won 5 of 16 too.
    const DROPS = 16;
    const arm = (substance: "glucose" | "doc") => {
      const runs = Array.from({ length: DROPS }, (_, i) => run(substance, i + 1));
      assert.ok(runs.every((r) => r.cLim > 0), `carbon limitation confirmed in every drop: ${substance}`);
      return { deltaC: runs.reduce((s, r) => s + r.deltaC, 0) / DROPS, pop: runs.reduce((s, r) => s + r.pop, 0) / DROPS };
    };
    const g = arm("glucose");
    const d = arm("doc");
    assert.ok(g.deltaC > d.deltaC, `glucose deltaC ${g.deltaC} vs doc ${d.deltaC}`);
    assert.ok(g.pop > d.pop, `glucose pop ${g.pop} vs doc ${d.pop}`);
  });
});

describe("Phase 12: presets, growth curve, determinism and exact continuation", () => {
  it("all Phase 12 presets are valid", () => {
    for (const id of PHASE12_PRESET_IDS) {
      const def = presetById(id)!;
      assert.ok(def, id);
      assert.equal(validate(def).filter((x) => x.code === "NUMERICAL_ERROR").length, 0, id);
    }
  });

  it("growth-curve passes through lag, exponential growth, peak and decline with closed books", () => {
    // Phase 13 (rule 8a): under A018 every generation builds full adult structuralC and under A019 single-Monod DOC
    // saturates with v(0.70)/v(0.24) = 1.197 instead of 5.20, so peak reaches ~19 from 4 (4.75x, 77 divisions)
    // before stationary/decline to 10; keep decline and carbon closure invariants plus total divisions >= 40.
    // Phase 23 (rule 8a): the mean of 12 replicates instead of the first one, with the same thresholds. In the old model a
    // push of 18.1 instead of 18 was enough to fail this test on one replicate (peaks of single runs go from 14 to 36).
    const reps = runToEnd({ ...presetById("growth-curve")!, replicates: 12 }).replicates;
    const mean = (f: (r: (typeof reps)[number]) => number) => reps.reduce((s, r) => s + f(r), 0) / reps.length;
    const points = (r: (typeof reps)[number]) => r.series.find((s) => s.measurementId === "population")!.points;
    const start = mean((r) => points(r)[0]!.value);
    const peak = mean((r) => Math.max(...points(r).map((p) => p.value)));
    const end = mean((r) => points(r).at(-1)!.value);
    const divisions = mean((r) => r.final.divisions ?? 0);
    assert.ok(peak >= start * 4, `strong growth peak ${peak} from ${start}`);
    assert.ok(divisions >= 40, `substantial total divisions ${divisions}`);
    assert.ok(end < peak * 0.85, `decline after peak: end=${end}, peak=${peak}`);
    for (const rep of reps) assert.ok(Math.abs(rep.final.carbonGap!) < 1e-9, `carbon gap ${rep.final.carbonGap}`);
  });

  it("Phase 12 bacterial antibiotic run resumes bit-identically after capture/applyCapture", () => {
    const a = emptyLab(9);
    a.chemicals.doc.values.fill(0.7);
    for (let i = 0; i < 8; i++) a.sow(PRESETS.scavenger, 460 + i * 10, 500);
    a.markBooks();
    a.addSubstance("antibiotic", 0.05, 500, 500);
    for (let i = 0; i < 90; i++) a.step(DT);
    const saved = JSON.stringify(a.capture());
    const b = new World(99);
    assert.equal(b.applyCapture(saved), true);
    for (let i = 0; i < 90; i++) {
      a.step(DT);
      b.step(DT);
    }
    assert.equal(JSON.stringify(b.capture()), JSON.stringify(a.capture()));
  });
});
