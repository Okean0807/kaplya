import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeTraits } from "../genetics/genome.ts";
import { ScalarField } from "../physics/diffusion.ts";
import { Rng } from "../physics/rng.ts";
import { PRESETS, World } from "../world.ts";
import { adhesionChance, clusterPatches, detachChance, erodeMatrix, filmDepth, matrixResistance, matrixShelter } from "./biofilm.ts";
import { needsContact } from "./contact.ts";
import { metabolismScale, restPressure, stepPhysio, type RestBody } from "./dormancy.ts";
import { effectiveBurst, infectionProbability, phageDefence, stepPhages, type PhageHost } from "./phage.ts";
import { cheatsSignal, heardLevel, producesSignal, quorumStep, receptorGain, signalCarbon } from "./signals.ts";
import type { PhageGenome } from "./types.ts";

function bridge(seed: number) {
  const rng = new Rng(seed);
  return { next: () => rng.next(), gauss: () => rng.gauss() };
}

function phage(over: Partial<PhageGenome> = {}): PhageGenome {
  return {
    receptor: 0.2,
    breadth: 0.1,
    adsorption: 0.8,
    latent: 1,
    burst: 8,
    decay: 0.02,
    prefers: 1,
    locus: 3,
    snippet: 0.4,
    ...over,
  };
}

function host(over: Partial<PhageHost> = {}): PhageHost {
  return {
    id: 1,
    x: 10,
    y: 10,
    radius: 8,
    lineage: 1,
    dead: false,
    armor: 0.2,
    defence: 0,
    dormant: false,
    toxinStress: 0,
    energy: 30,
    infection: null,
    lysogenic: false,
    ...over,
  };
}

function body(over: Partial<RestBody> = {}): RestBody {
  return {
    spore: 0.7,
    life: 0.6,
    photo: 0.3,
    energy: 24,
    dormant: false,
    physio: "active",
    revivalLeft: 0,
    nutrientStress: 0,
    hypoxia: 0,
    toxinStress: 0,
    osmoticHurt: 0,
    heatHurt: 0,
    phHurt: 0,
    ...over,
  };
}

describe("biofilm", () => {
  it("sticks when the wall, the glue and the neighbours are there", () => {
    const cell = { latch: 0.7, school: 0.4, armor: 0.2, quorumOn: true, attached: false };
    const bare = adhesionChance(cell, false, 0.05, 0, 4);
    const film = adhesionChance(cell, true, 0.05, 0, 4);
    const lonely = adhesionChance(cell, true, 0, 0, 0);
    const sheared = adhesionChance(cell, true, 0.05, 40, 4);
    assert.equal(bare, 0);
    assert.ok(film > lonely);
    assert.ok(film > sheared);
    assert.ok(detachChance({ ...cell, attached: true }, 0, 0.001, 2, 80) > detachChance({ ...cell, attached: true }, 0, 0.05, 2, 0));
  });

  it("slows diffusion inside the matrix and keeps a channel thinner", () => {
    const open = new ScalarField(6, 6, 1, 0, 400);
    const gel = new ScalarField(6, 6, 1, 0, 400);
    open.values[0] = 1;
    gel.values[0] = 1;
    const blocked = new Float64Array(36);
    blocked.fill(0.85);
    open.diffuse(0.5, 15);
    gel.diffuse(0.5, 15, blocked);
    assert.ok((open.values[1] ?? 0) > (gel.values[1] ?? 0));

    const eps = new ScalarField(5, 5, 1, 0.02, 10);
    eps.values[12] = 0.001;
    const resist = matrixResistance(eps);
    assert.ok((resist[12] ?? 1) < (resist[11] ?? 0));
  });

  it("returns eroded matrix carbon to dissolved food", () => {
    const eps = new ScalarField(4, 4, 1, 0.2, 10);
    const doc = new ScalarField(4, 4, 1, 0.1, 10);
    const before = eps.mean() + doc.mean();
    const lost = erodeMatrix(eps, doc, 0.4);
    assert.ok(lost > 0);
    assert.ok(Math.abs(eps.mean() + doc.mean() - before) < 1e-9);
  });

  it("lets several lineages share one patch", () => {
    const cells = [1, 1, 2, 2].map((lineage, i) => ({
      ix: 3,
      iy: 4,
      lineage,
      biomass: 2 + i,
      attached: true,
      z: i < 2 ? 5 : 40,
    }));
    const patches = clusterPatches(cells, () => 0.03, new Map(), 1, 80);
    assert.equal(patches.length, 1);
    assert.equal(patches[0]!.lineages, 2);
    assert.equal(patches[0]!.cells, 4);
    assert.ok(filmDepth(2, 80, 0.6) > filmDepth(70, 80, 0.6));
  });

  it("shelters a cheater only inside someone else's glue", () => {
    const school = encodeTraits(PRESETS.school);
    const parasite = encodeTraits(PRESETS.parasite);
    assert.equal(producesSignal(school, PRESETS.school.school, PRESETS.school.armor), true);
    assert.equal(cheatsSignal(parasite, PRESETS.parasite.school, PRESETS.parasite.armor, PRESETS.parasite.latch), true);
    assert.ok(signalCarbon(true, 1) > 0);
    assert.equal(signalCarbon(false, 1), 0);
    assert.ok(matrixShelter(true, 0.04, 3) > 0);
    assert.equal(matrixShelter(true, 0.04, 0), 0);
    assert.equal(matrixShelter(true, 0, 3), 0);
  });
});

describe("quorum", () => {
  it("does not flicker when the signal wobbles between the two thresholds", () => {
    assert.equal(quorumStep(false, 0.04), false);
    assert.equal(quorumStep(false, 0.08), true);
    assert.equal(quorumStep(true, 0.04), true);
    assert.equal(quorumStep(true, 0.01), false);
  });

  it("hears its own signal and only a whisper of another species", () => {
    assert.equal(receptorGain(0, 0, 0.2), 1);
    assert.ok(receptorGain(0, 1, 0.2) < 0.2);
    assert.ok(receptorGain(0, 1, 0.8) > receptorGain(0, 1, 0.2));
    const own = heardLevel(0, [0.1, 0, 0], 0.3);
    const foreign = heardLevel(0, [0, 0.1, 0], 0.3);
    assert.ok(own > foreign);
    assert.equal(needsContact("signal"), false);
    assert.equal(needsContact("conjugate"), true);
    assert.equal(needsContact("adhesion"), true);
  });
});

describe("phages", () => {
  it("infects a matching host and misses a wrong receptor", () => {
    const g = phage();
    const good = host();
    const wrong = host({ armor: 0.95, lineage: 7, defence: 0 });
    const guarded = host({ defence: 0.85 });
    const close = infectionProbability(g, good, 0.05);
    assert.ok(close > 0);
    assert.ok(close < 0.5);
    assert.ok(infectionProbability(g, good, 1) > infectionProbability({ ...g, prefers: 1, breadth: 0 }, wrong, 1));
    assert.ok(infectionProbability(g, good, 1) > infectionProbability(g, guarded, 1));
    assert.ok(phageDefence(0.3, true) > phageDefence(0.3, false));
    assert.ok(effectiveBurst(phage({ breadth: 0.9, burst: 10 })) < effectiveBurst(phage({ breadth: 0, burst: 10 })));
  });

  it("waits out the latent period and then bursts", () => {
    const genome = phage({ latent: 1, burst: 6, decay: 0 });
    const cell = host({
      infection: { genome, elapsed: 0.9, lysogenic: false },
    });
    const rng = bridge(4);
    const result = stepPhages({ phages: [], hosts: [cell], dt: 0.2, rng, nextId: 3 });
    assert.equal(result.lysis.length, 1);
    assert.equal(cell.dead, true);
    assert.ok(result.phages.length >= 2);
    assert.ok(result.phages.length < 20);
  });

  it("keeps a lysogen intact until something wakes the phage", () => {
    const genome = phage({ latent: 0.2 });
    const cell = host({
      dormant: true,
      energy: 8,
      infection: { genome, elapsed: 5, lysogenic: true },
      lysogenic: true,
    });
    const result = stepPhages({ phages: [], hosts: [cell], dt: 1, rng: bridge(2), nextId: 1 });
    assert.equal(result.lysis.length, 0);
    assert.equal(cell.dead, false);
    assert.equal(cell.infection?.lysogenic, true);
  });

  it("loses free phages when no host is around", () => {
    const genome = phage({ decay: 1.4, adsorption: 0 });
    const phages = Array.from({ length: 50 }, (_, id) => ({
      id,
      x: id * 80,
      y: -40,
      vx: 0,
      vy: 0,
      age: 0,
      genome,
    }));
    const result = stepPhages({ phages, hosts: [], dt: 1, rng: bridge(8), nextId: 50 });
    assert.ok(result.phages.length < 30);
    assert.ok(result.phages.length > 0);
  });
});

describe("dormancy", () => {
  it("is more likely under a toxin and never fully stops", () => {
    const calm = restPressure(body(), false);
    const hit = restPressure(body({ toxinStress: 0.8 }), false);
    assert.ok(hit > calm);
    assert.ok(metabolismScale("dormant") > 0);
    assert.ok(metabolismScale("dormant") < metabolismScale("reviving"));
    assert.ok(metabolismScale("reviving") < 1);
  });

  it("wakes only after a delay, and a failed wake stays asleep", () => {
    const o = body({ dormant: true, physio: "dormant", energy: 20 });
    stepPhysio(o, false, 0.2, () => 0);
    assert.equal(o.physio, "reviving");
    assert.equal(o.dormant, true);
    o.revivalLeft = 0.05;
    stepPhysio(o, false, 0.1, () => 0);
    assert.equal(o.physio, "active");
    assert.equal(o.dormant, false);

    const poor = body({ dormant: true, physio: "reviving", revivalLeft: 0.05, energy: 3.4 });
    stepPhysio(poor, false, 0.1, () => 0);
    assert.equal(poor.physio, "dormant");
  });
});

describe("the drop", () => {
  it("repeats phage and film state from the same seed", () => {
    const a = new World(6);
    const b = new World(6);
    for (let i = 0; i < 8; i++) {
      a.step(1 / 30);
      b.step(1 / 30);
    }
    const left = a.snapshot().microbial;
    const right = b.snapshot().microbial;
    assert.equal(left.phages, right.phages);
    assert.equal(left.eps, right.eps);
    assert.equal(left.signal, right.signal);
    assert.equal(left.dormant, right.dormant);
    assert.equal(left.quorum, right.quorum);
    assert.equal(a.microbes.phages.length, b.microbes.phages.length);
    assert.ok(a.microbes.phages.length > 0);
  });

  it("loads a save that has no phages and still balances carbon", () => {
    const world = new World(4);
    world.setMode("laboratory");
    const raw = world.capture() as { phages?: unknown; orgs: { physio?: string; infection?: unknown }[] };
    delete raw.phages;
    for (const org of raw.orgs) {
      delete org.physio;
      delete org.infection;
    }
    const next = new World(1);
    assert.equal(next.applyCapture(JSON.stringify(raw)), true);
    assert.equal(next.microbes.phages.length, 0);
    assert.equal(next.orgs.every((o) => o.physio === "active" || o.physio === "stressed" || o.physio === "dormant" || o.physio === "reviving"), true);
    next.setMode("laboratory");
    for (let i = 0; i < 12; i++) next.step(1 / 30);
    let c = 0;
    let n = 0;
    let p = 0;
    for (const o of next.orgs) {
      if (o.dead) continue;
      c += (o.structuralC || 0) + (o.reduced || 0);
      n += (o.structuralN || 0) + (o.reducedN || 0);
      p += (o.structuralP || 0) + (o.reducedP || 0);
    }
    for (const s of next.spores) {
      c += s.carbon || 0;
      n += s.n || 0;
      p += s.p || 0;
    }
    const gap = next.chemicals.audit(next.droplet.volumeUl, c, n, p);
    assert.ok(Math.abs(gap.carbon) < 5e-3, `carbon ${gap.carbon}`);
    const view = next.snapshot().microbial;
    assert.ok(Number.isFinite(view.eps));
    assert.ok(Number.isFinite(view.signal));
    assert.equal(next.simulationAssist, false);
  });
});
