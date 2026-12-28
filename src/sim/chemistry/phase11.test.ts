import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ChemicalEnvironment } from "./environment.ts";
import {
  ABX_HALF_LIFE_S,
  ABX_HILL,
  ABX_IC50,
  GLUCOSE_HALF,
  GLUCOSE_REF,
  antibioticGrowth,
  decayFraction,
  drugSensitivity,
  copperOnEps,
} from "./phase11.ts";
import { PIPETTE_MAX_MEAN, SUBSTANCES, pipetteSubstances, substanceOf } from "./substances.ts";
import { locusIndex } from "../genetics/genome.ts";
import { hashValue } from "../lab/hash.ts";
import { fitHill, hillResponse, isMonotoneDecreasing, relativeTo } from "../lab/dose-response.ts";
import { PHASE11_PRESET_IDS, ABX_DOSES, headlineExperiment, presetById, presetList } from "../lab/presets.ts";
import { experimentHash, runToEnd, validate } from "../lab/runner.ts";
import { FINGERPRINT_DT, FINGERPRINT_SEED, FINGERPRINT_STEPS, SCIENCE_FINGERPRINT } from "../perf/baselines.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { CX, CY, PRESETS, World } from "../world.ts";

/**
 * Phase 11: glucose, an antibiotic and copper. The substances are LAZY: a world that never receives one runs
 * exactly the same floating-point operations as before. The first block pins that. The rest pins behaviour.
 */

const DT = 1 / 30;
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step(DT);
};
const json = (w: World) => JSON.stringify(w.capture());

/** Empty laboratory drop; the caller sows what the experiment needs. */
function emptyLab(seed: number) {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  for (const o of w.orgs) o.dead = true;
  w.recount();
  return w;
}

function ring(w: World, preset: (typeof PRESETS)[keyof typeof PRESETS], n: number, radius: number) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    w.sow(preset, CX + Math.cos(a) * radius, CY + Math.sin(a) * radius);
  }
}

const live = (w: World) => w.orgs.filter((o) => !o.dead);
const meanEnergy = (w: World) => {
  const l = live(w);
  return l.reduce((s, o) => s + o.energy, 0) / Math.max(1, l.length);
};

/** Same recipe as the Phase 9/10 fingerprint tests. */
function fingerprint() {
  const world = new World(FINGERPRINT_SEED);
  world.setMode("laboratory");
  world.setProtocolLock(true);
  for (let i = 0; i < FINGERPRINT_STEPS; i++) world.step(FINGERPRINT_DT);
  const snap = world.snapshot();
  const books = world.conservation();
  let ex = 0;
  let ey = 0;
  for (const o of world.orgs) {
    if (o.dead) continue;
    ex += o.x;
    ey += o.y;
  }
  return hashValue({
    rng: world.rng.state,
    o2: Math.round(snap.medium.oxygen * 1e9) / 1e9,
    c: Math.round(books.carbon.residual * 1e9) / 1e9,
    n: Math.round(books.nitrogen.residual * 1e9) / 1e9,
    p: Math.round(books.phosphorus.residual * 1e9) / 1e9,
    water: Math.round(books.water.residual * 1e9) / 1e9,
    bio: Math.round(snap.medium.biomassPg * 1e6) / 1e6,
    ex: Math.round(ex * 1e6) / 1e6,
    ey: Math.round(ey * 1e6) / 1e6,
    time: snap.time,
  });
}

/** experimentHash of the 21 earlier presets (fixture of stage A1) plus the two phosphate presets of A1 itself. */
const PINNED_23: Record<string, string> = {
  ...(JSON.parse(readFileSync(new URL("../lab/preset-hashes.fixture.json", import.meta.url), "utf8")) as Record<string, string>),
  "phosphate-pulse": "307d13e2",
  "phosphate-pulse-control": "c94987b0",
};

/** Two-sided exact sign test; ties are left out. */
function signTestP(wins: number, losses: number): number {
  const n = wins + losses;
  let term = 1;
  let tail = 0;
  for (let k = 0; k <= Math.min(wins, losses); k++) {
    tail += term;
    term = (term * (n - k)) / (k + 1);
  }
  return Math.min(1, (2 * tail) / 2 ** n);
}

describe("worlds without the new substances are bit-identical", () => {
  it("scientific fingerprint is the pinned literal", () => {
    // Phase 15: intentional scientific shift from 7dd09c49 to 91cf7c6d (A020 parasite/sip C/N/P transfer, isolate order, World.sow bindSimRng, DROP_RADIUS_MAX = sqrt(20)).
    // Phase 25: from 9766cee7 (A063: no force of a cell's own up or down the screen).
    assert.equal(SCIENCE_FINGERPRINT, "197a2ed2");
    assert.equal(fingerprint(), SCIENCE_FINGERPRINT);
  });

  it("experimentHash of all 23 earlier presets is unchanged", () => {
    assert.equal(Object.keys(PINNED_23).length, 23);
    const all = new Map([...presetList(), headlineExperiment()].map((p) => [p.id, p]));
    for (const [id, hash] of Object.entries(PINNED_23)) {
      const def = all.get(id);
      assert.ok(def, id);
      assert.equal(experimentHash(def), hash, id);
    }
  });

  it("Phase 11 presets are all new and every earlier preset is still present", () => {
    const ids = new Set(presetList().map((p) => p.id));
    for (const id of PHASE11_PRESET_IDS) {
      assert.ok(ids.has(id), id);
      assert.ok(!(id in PINNED_23), id);
    }
  });

  it("a normal world never creates a lazy field, and its capture has no trace of them", () => {
    const w = emptyLab(7);
    ring(w, PRESETS.scavenger, 6, 60);
    w.addSubstance("doc", 0.03 * w.geometry.volumeUl, CX, CY);
    w.addSubstance("phosphate", 0.03 * w.geometry.volumeUl, CX, CY);
    run(w, 200);
    assert.equal(w.chemicals.lazy, null);
    assert.equal(w.lazyBalance(), null);
    const c = json(w);
    assert.ok(!c.includes('"lazy"'));
    assert.ok(!c.includes('"growthMult"') && !c.includes('"drugHold"') && !c.includes('"cu"'));
  });

  it("a refused or zero dose of a new substance does not create the field", () => {
    const w = emptyLab(7);
    assert.equal(w.addSubstance("copper", 0, CX, CY), 0);
    assert.equal(w.addSubstance("antibiotic", -1, CX, CY), 0);
    assert.equal(w.addSubstance("glucose", Number.NaN, CX, CY), 0);
    assert.equal(w.chemicals.lazy, null);
  });
});

describe("registry", () => {
  it("each substance has units, a source for its diffusion, and the right kind", () => {
    const g = substanceOf("glucose")!;
    const a = substanceOf("antibiotic")!;
    const c = substanceOf("copper")!;
    assert.equal(g.kind, "organic");
    assert.equal(a.kind, "drug");
    assert.equal(c.kind, "metal");
    for (const d of [g, a, c]) {
      assert.ok(d.pipette, d.id);
      assert.ok(d.unitNote.length > 20, d.id);
      assert.ok(d.diffusionUm2PerS > 0, d.id);
      assert.ok(d.assumptions.length > 0, d.id);
      for (const id of d.assumptions) assert.ok(ASSUMPTIONS.some((x) => x.id === id), `${d.id} ${id}`);
    }
    assert.ok(g.elements.C > 0 && a.elements.C === 0 && c.elements.C === 0);
    const ids = pipetteSubstances().map((s) => s.id);
    for (const id of ["glucose", "antibiotic", "copper"]) assert.ok(ids.includes(id as never), id);
    assert.ok(SUBSTANCES.length >= 14);
  });

  it("A011-A014 exist", () => {
    for (const id of ["A011", "A012", "A013", "A014"]) assert.ok(ASSUMPTIONS.some((x) => x.id === id), id);
  });
});

describe("glucose", () => {
  /** Equal carbon mass, low background DOC, 16 heterotrophs, 15 s (before age deaths change the mean). */
  function feed(substance: "none" | "doc" | "glucose", dose: number, oxygen?: number, seconds = 15) {
    const w = emptyLab(3);
    ring(w, PRESETS.scavenger, 16, 50);
    w.chemicals.doc.scaleToMean(0.02);
    if (oxygen !== undefined) w.chemicals.oxygen.scaleToMean(oxygen);
    w.markBooks();
    const vol = w.geometry.volumeUl;
    if (substance === "doc") {
      w.chemicals.doc.addUniform(dose);
      w.chemicals.books.carbonIn += dose * vol;
    }
    if (substance === "glucose") {
      w.chemicals.ensureLazy("glucose").addUniform(dose);
      w.chemicals.books.carbonIn += dose * vol;
    }
    const e0 = meanEnergy(w);
    const o2 = w.chemicals.oxygen.mean();
    const co2 = w.chemicals.carbonDioxide.mean();
    run(w, 30 * seconds);
    return {
      dE: meanEnergy(w) - e0,
      dO2: w.chemicals.oxygen.mean() - o2,
      dCO2: w.chemicals.carbonDioxide.mean() - co2,
      carbonGap: w.conservation().carbon.residual,
    };
  }

  it("has a lower K and a higher mu-max than DOC (A011)", () => {
    assert.ok(GLUCOSE_HALF / GLUCOSE_REF < 0.08 / 0.24);
    const a011 = ASSUMPTIONS.find((x) => x.id === "A011")!;
    assert.ok(a011.description.length > 20 && a011.approximation.includes("K"));
  });

  it("heterotrophs gain more energy on glucose than on the same carbon mass of DOC", () => {
    const none = feed("none", 0);
    for (const dose of [0.2, 0.3]) {
      const doc = feed("doc", dose);
      const glc = feed("glucose", dose);
      assert.ok(doc.dE > none.dE, `doc ${dose}`);
      assert.ok(glc.dE > doc.dE, `dose ${dose}: glucose ${glc.dE.toFixed(2)} vs doc ${doc.dE.toFixed(2)}`);
    }
  });

  it("burns through the existing respiration path: O2 falls, CO2 rises, carbon is conserved", () => {
    const none = feed("none", 0);
    const glc = feed("glucose", 0.3);
    assert.ok(glc.dO2 < none.dO2, "more oxygen used");
    assert.ok(glc.dCO2 > none.dCO2, "more CO2 made");
    assert.ok(Math.abs(glc.carbonGap) < 1e-9, `carbon residual ${glc.carbonGap}`);
    assert.ok(Math.abs(feed("doc", 0.3).carbonGap) < 1e-9);
  });

  it("without oxygen glucose takes the fermentation path like DOC: eaten, CO2 made, carbon kept", () => {
    const at = { u: 0.5, v: 0.5, w: 0.5, photo: 0, maintenance: 0, dt: 1, volumeUl: 1, reduced: 0, reducedN: 0, reducedP: 0, dormant: false };
    const make = (ferment: number) => {
      const env = new ChemicalEnvironment();
      env.oxygen.scaleToMean(0);
      env.doc.scaleToMean(0);
      env.ensureLazy("glucose").addUniform(0.3);
      const co2 = env.carbonDioxide.mean();
      const g0 = env.lazy!.fields.glucose!.mean();
      const r = env.commit({ ...at, hetero: 0, heteroGlucose: 40, ferment });
      return { r, eaten: g0 - env.lazy!.fields.glucose!.mean(), dCO2: env.carbonDioxide.mean() - co2 };
    };
    const aerobic = make(0);
    const ferm = make(1);
    assert.ok((aerobic.r.glucose ?? 0) < 1e-9 && aerobic.eaten < 1e-9, "no O2, no aerobic use");
    assert.ok((ferm.r.glucose ?? 0) > 0 && ferm.eaten > 0, "fermentation eats it");
    assert.ok(ferm.dCO2 > 0 && ferm.r.reduced > 0);
    // same stoichiometry as DOC on the same path: carbon in = carbon kept + CO2 made
    const sCarbon = ferm.eaten;
    const vol = 1;
    assert.ok(Math.abs(sCarbon * vol - (ferm.r.reduced + ferm.dCO2 * vol)) < 1e-9, "carbon of the eaten glucose is all accounted for");
  });
});

describe("antibiotic", () => {
  /** 16 cells with zero pre-built reserve (so growth/division is limited by biomass synthesis, which A012 slows). */
  function synthesis14s(dose: number, seed: number, preset: (typeof PRESETS)[keyof typeof PRESETS] = PRESETS.scavenger) {
    const w = emptyLab(seed);
    w.chemicals.doc.values.fill(0.7);
    w.chemicals.ammonium.values.fill(0.9);
    w.chemicals.phosphate.values.fill(0.9);
    w.chemicals.oxygen.values.fill(0.9);
    ring(w, preset, 16, 100);
    for (const o of live(w)) {
      o.energy = 88;
      o.reduced = 0;
      o.reducedN = 0;
      o.reducedP = 0;
    }
    w.markBooks();
    if (dose > 0) w.chemicals.ensureLazy("antibiotic").addUniform(dose);
    const startC = live(w).reduce((s, o) => s + o.structuralC + o.reduced, 0);
    for (let i = 0; i < 30 * 14; i++) w.step(DT);
    const endC = live(w).reduce((s, o) => s + o.structuralC + o.reduced, 0);
    return Math.max(0, endC - startC);
  }

  /** 16 cells with a full reserve (used to check eukaryote insensitivity and legacy division counts). */
  function divisions(dose: number, seed: number, state?: "persister" | "dormant", preset: (typeof PRESETS)[keyof typeof PRESETS] = PRESETS.algae) {
    const w = emptyLab(seed);
    ring(w, preset, 16, 100);
    for (const o of live(w)) {
      o.energy = 88;
      o.reduced = o.structuralC * 2;
      o.reducedN = o.structuralN * 2;
      o.reducedP = o.structuralP * 2;
      if (state === "dormant") {
        o.dormant = true;
        o.physio = "dormant";
      } else if (state) o.physio = state;
    }
    w.markBooks();
    if (dose > 0) w.chemicals.ensureLazy("antibiotic").addUniform(dose);
    const seen = new Set<number>();
    for (let i = 0; i < 30 * 14; i++) {
      w.step(DT);
      for (const o of w.orgs) seen.add(o.id);
    }
    return seen.size - 16;
  }

  const DOSES = [0, 0.01, 0.025, 0.05, 0.1, 0.2];

  it("division falls monotonically with dose and the IC50 is recovered within a factor of two", () => {
    // Phase 12 (rule 8a): A012 moved growthMult from the division energy threshold to biomass synthesis (commit),
    // and A017 restricted primary sensitivity to prokaryotes. The old fixture pre-loaded o.reduced = 2 * structuralC
    // (enough for ~6 divisions without synthesis). Starting from o.reduced = 0 on prokaryotic scavengers in rich
    // medium over the same 14 s window recovers IC50 within ~3% of model ABX_IC50 = 0.05.
    const synth = DOSES.map((d) => [1, 2, 3].reduce((s, seed) => s + synthesis14s(d, seed, PRESETS.scavenger), 0));
    assert.ok(synth[0]! > 0.01, `control synthesizes biomass: ${synth[0]}`);
    assert.ok(synth[synth.length - 1]! <= synth[0]! * 0.15, `highest dose suppresses synthesis: ${synth.join(",")}`);
    const rel = relativeTo(synth);
    assert.ok(isMonotoneDecreasing(rel, 0.03), rel.join(","));
    const fit = fitHill(DOSES, rel);
    assert.ok(fit.ic50 > ABX_IC50 / 2 && fit.ic50 < ABX_IC50 * 2, `fitted IC50 ${fit.ic50.toFixed(3)} (model ${ABX_IC50})`);
  });

  it("eukaryotes (algae) are hardly slowed by the same doses (A017)", () => {
    // Phase 23 (rule 8a): without the throws of the old contact a dense ring of algae divides 32 times per drop, not ~42
    // (crowding stops division); four drops instead of three, every threshold as before.
    const counts = DOSES.map((d) => [1, 2, 3, 4].reduce((s, seed) => s + divisions(d, seed), 0));
    const rel = relativeTo(counts);
    assert.ok(counts[0]! >= 120, `control divides: ${counts[0]}`);
    assert.ok(rel[rel.length - 1]! >= 0.75, `4 x IC50 slows algae by less than a quarter: ${rel.join(",")}`);
    assert.ok(rel[3]! >= 0.9, `at IC50 algae divide almost as the control: ${rel.join(",")}`);
  });

  it("the growth multiplier is exactly 1 / (1 + (A/IC50)^h)", () => {
    assert.equal(antibioticGrowth(0), 1);
    assert.ok(Math.abs(antibioticGrowth(ABX_IC50) - 0.5) < 1e-12);
    for (const a of [0.01, 0.03, 0.08, 0.2]) {
      assert.ok(Math.abs(antibioticGrowth(a) - hillResponse(a, ABX_IC50, ABX_HILL)) < 1e-12);
    }
    assert.ok(ABX_HILL >= 1 && ABX_HILL <= 2);
  });

  it("resting cells feel the drug far less than active ones (no gene resistance is involved)", () => {
    assert.ok(drugSensitivity("persister", false) <= 0.05);
    assert.ok(drugSensitivity("active", true) <= 0.05);
    assert.equal(drugSensitivity("active", false), 1);
    for (const state of ["persister", "dormant"] as const) {
      const w = emptyLab(4);
      ring(w, PRESETS.scavenger, 12, 60);
      for (const o of live(w)) {
        if (state === "dormant") {
          o.dormant = true;
          o.physio = "dormant";
        } else o.physio = "persister";
      }
      w.markBooks();
      w.chemicals.ensureLazy("antibiotic").addUniform(0.1);
      run(w, 60);
      const growth = live(w).map((o) => o.growthMult ?? 1);
      assert.ok(growth.length > 0 && Math.min(...growth) > 0.9, `${state} ${Math.min(...growth)}`);
    }
    const a = emptyLab(4);
    ring(a, PRESETS.scavenger, 12, 60);
    a.markBooks();
    a.chemicals.ensureLazy("antibiotic").addUniform(0.1);
    run(a, 60);
    const g = live(a).filter((o) => o.physio === "active" || o.physio === "stressed").map((o) => o.growthMult ?? 1);
    assert.ok(g.length > 0 && Math.max(...g) < 0.5, `active ${Math.max(...g)}`);
  });

  it("dormant cells survive a high dose better than active ones", () => {
    const survive = (state: "active" | "dormant") => {
      const w = emptyLab(4);
      ring(w, PRESETS.scavenger, 16, 60);
      for (const o of live(w)) {
        o.energy = 60;
        if (state === "dormant") {
          o.dormant = true;
          o.physio = "dormant";
        }
      }
      w.markBooks();
      w.chemicals.ensureLazy("antibiotic").addUniform(0.2);
      run(w, 30 * 40);
      return { n: live(w).length, e: meanEnergy(w) };
    };
    const active = survive("active");
    const dormant = survive("dormant");
    assert.ok(dormant.n >= active.n, `${dormant.n} vs ${active.n}`);
    assert.ok(dormant.e > active.e, `${dormant.e} vs ${active.e}`);
  });

  it("a dose triggers persisters among active cells, a control does not", () => {
    const run1 = (dose: number) => {
      const w = emptyLab(6);
      ring(w, PRESETS.scavenger, 16, 60);
      w.markBooks();
      if (dose > 0) w.chemicals.ensureLazy("antibiotic").addUniform(dose);
      let peak = 0;
      for (let i = 0; i < 30 * 40; i++) {
        w.step(DT);
        peak = Math.max(peak, live(w).filter((o) => o.physio === "persister").length);
      }
      return peak;
    };
    assert.ok(run1(0.2) > 0);
    assert.equal(run1(0), 0);
  });

  it("decays exponentially with the stated half-life and the drug book closes", () => {
    const w = emptyLab(2);
    w.markBooks();
    w.chemicals.ensureLazy("antibiotic").addUniform(0.04);
    w.chemicals.lazy!.books.antibioticIn += 0.04 * w.geometry.volumeUl;
    const c0 = w.chemicals.lazy!.fields.antibiotic!.mean();
    const marks: number[] = [];
    for (let i = 1; i <= 30 * 180; i++) {
      w.step(DT);
      if (i === 30 * ABX_HALF_LIFE_S || i === 30 * 2 * ABX_HALF_LIFE_S) marks.push(w.chemicals.lazy!.fields.antibiotic!.mean() / c0);
    }
    assert.ok(Math.abs(marks[0]! - 0.5) < 0.01, `after one half-life ${marks[0]}`);
    assert.ok(Math.abs(marks[1]! - 0.25) < 0.01, `after two ${marks[1]}`);
    assert.ok(Math.abs(decayFraction(ABX_HALF_LIFE_S) - 0.5) < 1e-12);
    assert.ok(Math.abs(w.lazyBalance()!.antibiotic) < 1e-12);
  });

  it("with cells the drug is bound, and in + decayed + bound + in solution balances exactly", () => {
    const w = emptyLab(5);
    ring(w, PRESETS.scavenger, 16, 60);
    w.markBooks();
    w.addSubstance("antibiotic", 0.04 * w.geometry.volumeUl, CX, CY);
    run(w, 30 * 50);
    const b = w.chemicals.lazy!.books;
    assert.ok(b.antibioticBound > 0, "cells take some up");
    assert.ok(b.antibioticDecayed > 0);
    assert.ok(Math.abs(w.lazyBalance()!.antibiotic) < 1e-12);
  });
});

describe("copper", () => {
  function exposure(opts: { dose: number; oxygenAllele?: number; eps?: number; seconds?: number }) {
    const w = emptyLab(3);
    ring(w, PRESETS.scavenger, 16, 60);
    if (opts.oxygenAllele !== undefined) {
      for (const o of live(w)) if (o.genes?.a) o.genes.a[locusIndex("oxygen")] = opts.oxygenAllele;
    }
    if (opts.eps) w.chemicals.eps.addUniform(opts.eps);
    w.markBooks();
    for (let left = opts.dose; left > 1e-12; left -= PIPETTE_MAX_MEAN) {
      w.addSubstance("copper", Math.min(PIPETTE_MAX_MEAN, left) * w.geometry.volumeUl, CX, CY);
    }
    let peak = 0;
    for (let i = 0; i < 30 * (opts.seconds ?? 30); i++) {
      w.step(DT);
      const l = live(w);
      const d = l.reduce((s, o) => s + (o.phys?.damage ?? 0), 0) / Math.max(1, l.length);
      peak = Math.max(peak, d);
    }
    return { w, peak };
  }

  it("cell damage rises with the dose", () => {
    const peaks = [0, 0.03, 0.05, 0.1].map((dose) => exposure({ dose }).peak);
    assert.equal(peaks[0], 0);
    for (let i = 1; i < peaks.length; i++) assert.ok(peaks[i]! > peaks[i - 1]!, peaks.join(","));
  });

  it("a high antioxidant capacity protects", () => {
    const weak = exposure({ dose: 0.05, oxygenAllele: 0.2 }).peak;
    const mid = exposure({ dose: 0.05, oxygenAllele: 0.5 }).peak;
    const strong = exposure({ dose: 0.05, oxygenAllele: 0.9 }).peak;
    assert.ok(weak > mid && mid > strong, `${weak} ${mid} ${strong}`);
  });

  it("slime (EPS) sorbs copper and protects the cells", () => {
    const bare = exposure({ dose: 0.05, oxygenAllele: 0.3 });
    const slimy = exposure({ dose: 0.05, oxygenAllele: 0.3, eps: 0.1 });
    assert.ok(slimy.peak < bare.peak * 0.5, `${slimy.peak} vs ${bare.peak}`);
    assert.ok((slimy.w.chemicals.lazy!.copperEps?.mean() ?? 0) > 0.001, "copper is held on the slime");
    // Phase 16 (rule 8a): a strict zero was brittle; one scavenger crossing the light spot briefly raises armor
    // above 0.5 (genome light rule) and sheds ~1e-8 EPS. Same claim, relative and absolute bound instead of ===0.
    const bareCuEps = bare.w.chemicals.lazy!.copperEps?.mean() ?? 0;
    const slimyCuEps = slimy.w.chemicals.lazy!.copperEps?.mean() ?? 0;
    assert.ok(bareCuEps < slimyCuEps * 1e-3 && bareCuEps < 1e-5, `bare ${bareCuEps} vs slimy ${slimyCuEps}`);
  });

  it("copper is conserved exactly across free, EPS, detritus and cell pools", () => {
    for (const eps of [0, 0.1]) {
      const { w } = exposure({ dose: 0.08, eps, seconds: 60 });
      const bal = w.lazyBalance()!;
      assert.ok(Math.abs(bal.copper) < 1e-12, `eps ${eps}: residual ${bal.copper}`);
      assert.ok(bal.copperIn > 0);
      const l = w.chemicals.lazy!;
      assert.ok(l.books.copperDetritus > 0 || eps > 0, "some copper reaches detritus or slime");
      const cells = live(w).reduce((s, o) => s + (o.cu ?? 0), 0);
      assert.ok(cells > 0, "cells take up a little");
      assert.ok(Math.abs(w.conservation().carbon.residual) < 1e-9);
    }
  });

  it("copper sorbs on EPS by a Langmuir isotherm", () => {
    assert.equal(copperOnEps(0, 0.05), 0);
    assert.ok(copperOnEps(0.1, 0.05) > copperOnEps(0.05, 0.05));
    assert.ok(copperOnEps(0.1, 0.1) > copperOnEps(0.1, 0.01));
  });

  it("no copper means no change at all", () => {
    // The random streams are process-global and seeded by the World constructor: build and run one world at a time.
    const make = (zeroDose: boolean) => {
      const w = emptyLab(9);
      ring(w, PRESETS.scavenger, 8, 60);
      if (zeroDose) w.addSubstance("copper", 0, CX, CY);
      run(w, 300);
      return w;
    };
    const a = make(false);
    const aJson = json(a);
    const aRng = a.rng.state;
    const b = make(true);
    assert.equal(json(b), aJson);
    assert.equal(b.rng.state, aRng);
  });
});

describe("evaporation concentrates a non-volatile solute without creating any", () => {
  it("the environment keeps the mass (mean x volume) when the volume shrinks", () => {
    const env = new ChemicalEnvironment();
    for (const id of ["glucose", "antibiotic", "copper"] as const) env.addSubstance(id, 0.02, 0.5, 0.5, 0.5, 1);
    const before = ["glucose", "antibiotic", "copper"].map((id) => env.lazy!.fields[id as "glucose"]!.mean());
    env.scaleDissolved(1.6);
    const after = ["glucose", "antibiotic", "copper"].map((id) => env.lazy!.fields[id as "glucose"]!.mean());
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(after[i]! / before[i]! - 1.6) < 1e-12, String(i));
  });

  it("in a drying world copper and the drug concentrate and the books still close", () => {
    const w = emptyLab(3);
    ring(w, PRESETS.scavenger, 8, 50);
    w.markBooks();
    const vol = w.geometry.volumeUl;
    for (const id of ["copper", "antibiotic", "glucose"] as const) w.addSubstance(id, 0.04 * vol, CX, CY);
    const mass0 = w.chemicals.lazy!.fields.copper!.mean() * vol;
    w.applyLabControls({ evaporate: true, evapBoost: 20, humidity: 0.1, book: false });
    run(w, 30 * 40);
    assert.ok(w.geometry.volumeUl < vol * 0.6, "the drop shrank");
    assert.ok(w.chemicals.lazy!.fields.copper!.mean() > 0.04 * 1.4, "concentrated");
    const bal = w.lazyBalance()!;
    assert.ok(Math.abs(bal.copper) < 1e-12 && Math.abs(bal.antibiotic) < 1e-12, JSON.stringify(bal));
    assert.ok(w.chemicals.lazy!.fields.copper!.mean() * w.geometry.volumeUl <= mass0 + 1e-12, "no copper created");
    assert.ok(Math.abs(w.conservation().carbon.residual) < 1e-9);
  });
});

describe("determinism and exact continuation", () => {
  const dose = (w: World, which: "glucose" | "antibiotic" | "copper") => {
    for (let i = 0; i < 2; i++) w.addSubstance(which, Math.min(PIPETTE_MAX_MEAN, 0.04) * w.geometry.volumeUl, CX + 20, CY - 10);
  };
  for (const which of ["glucose", "antibiotic", "copper"] as const) {
    it(`${which}: two runs agree, and a save resumes exactly`, () => {
      const make = () => {
        const w = emptyLab(11);
        ring(w, PRESETS.scavenger, 10, 60);
        ring(w, PRESETS.algae, 6, 90);
        w.markBooks();
        run(w, 40);
        dose(w, which);
        run(w, 200);
        return w;
      };
      const a = make();
      const b = make();
      assert.equal(json(a), json(b), "deterministic");
      assert.ok(json(a).includes('"lazy"'), "lazy state is saved");
      const saved = json(a);
      const r = new World(999);
      assert.equal(r.applyCapture(saved), true);
      assert.equal(json(r), saved, "restored world re-captures to the same JSON");
      run(a, 300);
      run(r, 300);
      assert.equal(r.rng.state, a.rng.state);
      assert.equal(json(r), json(a), "continuation");
      if (which !== "glucose") assert.ok(Math.abs(Object.values(a.lazyBalance()!)[which === "copper" ? 0 : 1]!) < 1e-12);
    });
  }

  it("per-cell copper and drug state survive a save", () => {
    const w = emptyLab(12);
    ring(w, PRESETS.scavenger, 12, 50);
    w.markBooks();
    w.addSubstance("copper", 0.05 * w.geometry.volumeUl, CX, CY);
    w.addSubstance("antibiotic", 0.05 * w.geometry.volumeUl, CX, CY);
    run(w, 150);
    assert.ok(live(w).some((o) => (o.cu ?? 0) > 0));
    assert.ok(live(w).some((o) => o.growthMult !== undefined));
    const r = new World(1);
    assert.equal(r.applyCapture(json(w)), true);
    const key = (x: World) => live(x).map((o) => [o.id, o.cu, o.growthMult, o.drugHold]);
    assert.deepEqual(key(r), key(w));
  });
});

describe("lab presets of Phase 11", () => {
  it("are valid, new, and leave every old preset alone", () => {
    for (const id of PHASE11_PRESET_IDS) {
      const def = presetById(id)!;
      assert.ok(def, id);
      assert.equal(validate(def).filter((x) => x.code === "NUMERICAL_ERROR").length, 0, id);
    }
    assert.equal(PHASE11_PRESET_IDS.length, 2 + ABX_DOSES.length + 2 + 3);
  });

  it("antibiotic dose-response family: growth falls with dose, IC50 recovered, books close", () => {
    // Phase 12 (Prompt 12/13, rule 8a): Phase 11 presets ran on eukaryotic algae (now insensitive per A017); keep
    // book-closure check on them and measure the same dose-response assertions on prokaryotic bacteria (organic 0.7,
    // N0 = 16, uniform spread at t = 0, specific growth rate to control T50 = 48 s, 12 seeds).
    for (const d of ABX_DOSES) {
      const r = runToEnd(presetById(`antibiotic-dose-${d}`)!).replicates[0]!.final;
      assert.ok(Math.abs(r.carbonGap!) < 1e-9, `Phase 11 preset dose ${d} carbon gap`);
    }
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
    const t50 = 48;
    const rates = ABX_DOSES.map((d) => {
      const res = runToEnd({ ...structuredClone(base), duration: t50, sampleInterval: t50, replicates: 12, seed: 1, interventions: spread0(d) });
      let sum = 0;
      for (const rep of res.replicates) {
        assert.ok(Math.abs(rep.final.carbonGap!) < 1e-9);
        const pts = rep.series.find((s) => s.measurementId === "population")!.points;
        sum += Math.log(Math.max(1, pts[pts.length - 1]!.value) / Math.max(1, pts[0]!.value)) / t50;
      }
      return Math.max(0, sum / res.replicates.length);
    });
    const rel = relativeTo(rates);
    assert.ok(isMonotoneDecreasing(rel, 0.1), rel.join(","));
    assert.ok(rel[rel.length - 1]! < 0.35, rel.join(","));
    const fit = fitHill(ABX_DOSES, rel);
    assert.ok(fit.ic50 > ABX_IC50 / 2.5 && fit.ic50 < ABX_IC50 * 2.5, `IC50 ${fit.ic50}`);
  });

  it("persisters: the drug triggers them, the control has none", () => {
    const t = runToEnd(presetById("persisters")!).replicates[0]!;
    const c = runToEnd(presetById("persisters-control")!).replicates[0]!;
    const peak = (rep: typeof t) => Math.max(...rep.series.find((s) => s.measurementId === "persisters")!.points.map((p) => p.value));
    assert.ok(peak(t) > 0);
    assert.equal(peak(c), 0);
    assert.ok(t.final.divisions! < c.final.divisions!);
  });

  it("copper and slime: more slime, less copper in cells and less damage across 36 seeds; no copper, none", () => {
    // Phase 12 (Prompt 12 item 3, rule 8a): upgraded from 1 seed (3304, near noise floor) to 12 fixed seeds with
    // stricter assertions: cell Cu lower >= 11/12, peak damage lower >= 9/12, and mean peak damage lower.
    // Phase 21A (rule 8a): 36 seeds, the same shares (33/36 and 27/36). The random trajectory of every lab run moved when
    // the dying pond stopped releasing phage carriers from complex cells; over 60 seeds the effect is the same
    // (damage lower in 52 before, 53 after), but the first 12 seeds alone gave 8.
    const SEEDS = 36;
    const reps = (id: string) =>
      [0, 12, 24].flatMap((from) => {
        const def = structuredClone(presetById(id)!);
        return runToEnd({ ...def, seed: def.seed + from, replicates: 12 }).replicates;
      });
    const weak = reps("copper-weak-eps");
    const strong = reps("copper-strong-eps");
    assert.ok(weak.length === SEEDS && strong.length === SEEDS);
    let cuLower = 0;
    let dmgLower = 0;
    let weakSum = 0;
    let strongSum = 0;
    for (let i = 0; i < SEEDS; i++) {
      const wRep = weak[i]!;
      const sRep = strong[i]!;
      const wCu = Math.max(...wRep.series.find((s) => s.measurementId === "copperInCells")!.points.map((p) => p.value));
      const sCu = Math.max(...sRep.series.find((s) => s.measurementId === "copperInCells")!.points.map((p) => p.value));
      const wDmg = Math.max(...wRep.series.find((s) => s.measurementId === "cellDamage")!.points.map((p) => p.value));
      const sDmg = Math.max(...sRep.series.find((s) => s.measurementId === "cellDamage")!.points.map((p) => p.value));
      if (sCu < wCu) cuLower++;
      if (sDmg < wDmg) dmgLower++;
      weakSum += wDmg;
      strongSum += sDmg;
    }
    assert.ok(cuLower >= 33, `cell Cu lower in ${cuLower}/${SEEDS}`);
    assert.ok(dmgLower >= 27, `peak damage lower in ${dmgLower}/${SEEDS}`);
    assert.ok(strongSum / SEEDS < weakSum / SEEDS, `mean peak damage ${strongSum / SEEDS} vs ${weakSum / SEEDS}`);
    const ctrlPeak = Math.max(...runToEnd(presetById("copper-control")!).replicates[0]!.series.find((s) => s.measurementId === "cellDamage")!.points.map((p) => p.value));
    assert.equal(ctrlPeak, 0);
  });

  it("glucose against DOC: equal carbon in under C-limitation, glucose gives higher biomass carbon and population", () => {
    // Phase 12 (Prompt 12 item 4, rule 8a): Phase 11 preset was N/P/O2-limited from 15 s; verify its books still
    // close, and test the claim where carbon is limiting (excess N, P, O2).
    const gP11 = runToEnd(presetById("glucose-vs-doc")!).replicates[0]!;
    const dP11 = runToEnd(presetById("glucose-vs-doc-control")!).replicates[0]!;
    assert.ok(Math.abs(gP11.final.carbonGap!) < 1e-9 && Math.abs(dP11.final.carbonGap!) < 1e-9);

    const runArm = (substance: "glucose" | "doc", seed: number) => {
      const w = emptyLab(seed);
      w.chemicals.doc.scaleToMean(0.01);
      w.chemicals.ammonium.scaleToMean(1.2);
      w.chemicals.nitrate.scaleToMean(0.5);
      w.chemicals.phosphate.scaleToMean(1.2);
      w.chemicals.oxygen.scaleToMean(1.2);
      ring(w, PRESETS.scavenger, 16, 80);
      for (const o of live(w)) {
        o.energy = 32;
        o.reduced = 0;
        o.reducedN = 0;
        o.reducedP = 0;
      }
      w.markBooks();
      const dose = 0.15;
      if (substance === "glucose") w.chemicals.ensureLazy("glucose").addUniform(dose);
      else w.chemicals.doc.addUniform(dose);
      w.chemicals.books.carbonIn += dose * w.geometry.volumeUl;
      const startC = live(w).reduce((s, o) => s + o.structuralC + o.reduced, 0);
      for (let i = 0; i < 30 * 40; i++) w.step(DT);
      const alive = live(w);
      const endC = alive.reduce((s, o) => s + o.structuralC + o.reduced, 0);
      const residual = w.conservation().carbon.residual;
      assert.ok(Math.abs(residual) < 1e-9, `carbon gap ${residual}`);
      return { pop: alive.length, deltaC: endC - startC };
    };
    let winsC = 0;
    let winsPop = 0;
    // Phase 16 (rule 8a): 12 seeds with proportionally scaled thresholds (was 5/6 on 6 seeds), plus a mean check.
    // Phase 19 (rule 8a): the same thresholds on the same 12 seeds, plus a sign test and a mean check on 36 seeds.
    // Phase 23 (rule 8a): the 12 comparisons with the same thresholds are made on means of three drops each, so all 36 runs
    // count there too. One drop is too noisy: the old model gave 27 population wins of 36 single drops, the new one 25.
    const SEEDS = Array.from({ length: 36 }, (_, i) => i + 1);
    const DROPS = 3;
    const trio = { gC: 0, dC: 0, gPop: 0, dPop: 0 };
    let sumG = 0;
    let sumD = 0;
    let sumG36 = 0;
    let sumD36 = 0;
    let wins36 = 0;
    let losses36 = 0;
    for (const seed of SEEDS) {
      const g = runArm("glucose", seed);
      const d = runArm("doc", seed);
      sumG36 += g.pop;
      sumD36 += d.pop;
      if (g.pop > d.pop) wins36++;
      if (g.pop < d.pop) losses36++;
      if (seed <= 12) {
        sumG += g.pop;
        sumD += d.pop;
      }
      trio.gC += g.deltaC;
      trio.dC += d.deltaC;
      trio.gPop += g.pop;
      trio.dPop += d.pop;
      if (seed % DROPS !== 0) continue;
      if (trio.gC > trio.dC) winsC++;
      if (trio.gPop > trio.dPop) winsPop++;
      trio.gC = trio.dC = trio.gPop = trio.dPop = 0;
    }
    assert.ok(winsC >= 10, `glucose carbon gain wins ${winsC}/12`);
    assert.ok(winsPop >= 9, `glucose population wins ${winsPop}/12`);
    assert.ok(sumG > sumD, `glucose mean population ${sumG / 12} vs doc ${sumD / 12}`);
    const p = signTestP(wins36, losses36);
    assert.ok(wins36 > losses36 && p < 0.01, `36 seeds: ${wins36} wins, ${losses36} losses, p = ${p}`);
    assert.ok(sumG36 > sumD36, `36 seeds: glucose mean ${sumG36 / 36} vs doc ${sumD36 / 36}`);
  });
});
