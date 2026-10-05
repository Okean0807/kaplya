import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ChemicalEnvironment } from "../chemistry/environment.ts";
import { PRESETS, World } from "../world.ts";
import { decompMultiplier, oxygenCrashScale } from "./disturbance.ts";
import { biteScore, captureProbability, encounterWeight, partitionMeal, toxinHarm, webEdges } from "./foodweb.ts";
import { competeStep, evenness, moranStep, nicheStep, shannon, simpson } from "./metrics.ts";
import { lightAvoid, oxygenStyle, patchFit, taxisStep } from "./taxis.ts";
import { resourceTrait, strategiesOf, uptakeFactor } from "./trophic.ts";
import { Rng } from "../physics/rng.ts";

function stores(world: World) {
  let c = 0;
  let n = 0;
  let p = 0;
  for (const o of world.orgs) {
    if (o.dead) continue;
    c += (o.structuralC || 0) + (o.reduced || 0);
    n += (o.structuralN || 0) + (o.reducedN || 0);
    p += (o.structuralP || 0) + (o.reducedP || 0);
  }
  for (const s of world.spores) {
    c += s.carbon || 0;
    n += s.n || 0;
    p += s.p || 0;
  }
  return { c, n, p };
}

function park(world: World) {
  const held = stores(world);
  world.chemicals.bury(held.c, held.n, held.p);
  world.orgs = [];
  world.spores = [];
}

describe("trophic strategies and affinity", () => {
  it("lets one cell carry more than one strategy", () => {
    const mix = strategiesOf({ photo: 0.6, graze: 0.5, hunt: 0.1, scavenge: 0.1, filter: 0.1, venom: 0, latch: 0 });
    assert.ok(mix.includes("phototroph"));
    assert.ok(mix.includes("mixotroph"));
    const hunter = strategiesOf(PRESETS.hunter);
    assert.ok(hunter.includes("predator"));
    const scav = strategiesOf(PRESETS.scavenger);
    assert.ok(scav.includes("decomposer") || scav.includes("detritivore"));
  });

  it("is 1 for a reference cell at the reference concentration", () => {
    const factor = uptakeFactor({ size: 0.4, sense: 0.5, filter: 0.2 }, 0.3, 0.3);
    assert.ok(Math.abs(factor - 1) < 1e-9);
    const rich = resourceTrait({ size: 0.7, sense: 0.2, filter: 0.8 });
    const poor = resourceTrait({ size: 0.2, sense: 0.9, filter: 0.05 });
    assert.ok(poor.half < rich.half);
  });
});

describe("food web", () => {
  it("moves a meal into predator carbon and detritus, not free energy", () => {
    const meal = partitionMeal(0.02, 0.5);
    assert.equal(meal.kept + meal.waste, 0.02);
    assert.ok(meal.kept > 0 && meal.waste > 0);
    const hunter = { ...PRESETS.hunter, radius: 14, lineage: 1, dormant: false, favored: false, host: -1 };
    const grazer = { ...PRESETS.grazer, radius: 9, lineage: 2, dormant: false, favored: false, host: -1 };
    assert.ok(biteScore(hunter, grazer) > 0.3);
    assert.ok(captureProbability(hunter, grazer) > 0);
    assert.ok(captureProbability(hunter, { ...grazer, radius: 40, armor: 0.95 }) < captureProbability(hunter, grazer));
    assert.ok(encounterWeight(4, 0.4, 0.1) > encounterWeight(80, 0.4, 0.1));
  });

  it("hurts a susceptible cell more than a tolerant one", () => {
    assert.ok(toxinHarm(0.8, 0.1) > toxinHarm(0.8, 0.85));
    assert.equal(toxinHarm(0, 0), 0);
  });

  it("builds interaction edges from traits", () => {
    const edges = webEdges([
      { id: 1, photo: 0.9, hunt: 0.05, graze: 0.05, scavenge: 0.05, venom: 0, latch: 0 },
      { id: 2, photo: 0.05, hunt: 0.9, graze: 0.1, scavenge: 0.2, venom: 0.1, latch: 0 },
      { id: 3, photo: 0.1, hunt: 0.1, graze: 0.1, scavenge: 0.8, venom: 0, latch: 0 },
    ]);
    assert.ok(edges.some((e) => e.kind === "predation"));
    assert.ok(edges.some((e) => e.kind === "cross-feeding"));
  });
});

describe("chemotaxis", () => {
  it("keeps a good heading and tumbles when the cue gets worse", () => {
    const toward = taxisStep(0.42, 0.1, true);
    const away = taxisStep(0.05, 0.4, true);
    assert.ok(toward.bias > 0);
    assert.ok(away.bias < 0);
    assert.ok(toward.tumble < away.tumble);
    const fleeOxygen = taxisStep(0.9, 0.2, false);
    assert.ok(fleeOxygen.bias < 0);
    assert.equal(lightAvoid(1.3), true);
    assert.equal(lightAvoid(0.4), false);
  });

  it("sorts oxygen styles onto different patches", () => {
    assert.equal(oxygenStyle({ photo: 0.05, hunt: 0.08, scavenge: 0.8, filter: 0.1, spore: 0.6 }), "anaerobe");
    assert.equal(oxygenStyle(PRESETS.algae), "microaerophile");
    assert.equal(oxygenStyle(PRESETS.hunter), "aerobe");
    assert.ok(patchFit(0.9, "aerobe") > patchFit(0.05, "aerobe"));
    assert.ok(patchFit(0.05, "anaerobe") > patchFit(0.9, "anaerobe"));
    assert.ok(patchFit(0.35, "microaerophile") > patchFit(0.95, "microaerophile"));
  });
});

describe("population dynamics", () => {
  it("can exclude an identical competitor without a scripted winner", () => {
    const rng = new Rng(7);
    let a = 6;
    let b = 6;
    for (let i = 0; i < 800; i++) {
      const next = moranStep(a, b, () => rng.next());
      a = next.a;
      b = next.b;
    }
    assert.ok(a === 0 || b === 0);
    assert.equal(a + b, 12);
  });

  it("lets two niches share two resources", () => {
    let na = 8;
    let nb = 8;
    let ra = 0.4;
    let rb = 0.4;
    for (let i = 0; i < 80; i++) {
      const step = nicheStep(na, nb, ra, rb);
      na = step.na;
      nb = step.nb;
      ra = step.ra;
      rb = step.rb;
    }
    assert.ok(na > 1 && nb > 1);
  });

  it("lets an advantage on one resource push the other population down", () => {
    let fairA = 10;
    let fairB = 10;
    let advA = 10;
    let advB = 10;
    let food = 0.5;
    let pile = 0.5;
    for (let i = 0; i < 80; i++) {
      const fair = competeStep(fairA, fairB, food, 1);
      fairA = fair.na;
      fairB = fair.nb;
      food = fair.resource;
      const adv = competeStep(advA, advB, pile, 2.4);
      advA = adv.na;
      advB = adv.nb;
      pile = adv.resource;
    }
    assert.ok(advB < fairB);
    assert.ok(advA > advB);
  });

  it("measures biomass diversity", () => {
    assert.equal(shannon([0, 0]), 0);
    assert.ok(shannon([1, 1, 1]) > shannon([9, 0.1, 0.1]));
    assert.ok(simpson([1, 1]) > simpson([10, 0.1]));
    assert.ok(evenness([1, 1, 1]) > 0.99);
  });
});

describe("microbial loop", () => {
  it("turns a death into detritus", () => {
    const world = new World(4);
    world.setMode("laboratory");
    const victim = world.orgs[0];
    assert.ok(victim);
    world.selectedId = victim.id;
    const before = world.chemicals.detritusC;
    const body = victim.reduced;
    world.removeSelected();
    assert.ok(world.chemicals.detritusC > before);
    assert.ok(world.chemicals.detritusC + world.spores.reduce((s, sp) => s + (sp.carbon || 0), 0) >= before + body * 0.7);
  });

  it("decomposes faster when decomposer biomass is present and returns DOC", () => {
    const bare = new ChemicalEnvironment();
    const rich = new ChemicalEnvironment();
    bare.detritusC = 0.08;
    rich.detritusC = 0.08;
    const doc0 = rich.doc.mean();
    const slow = bare.decompose(2, 20, 1, 1);
    const fast = rich.decompose(2, 20, 1, decompMultiplier(180000));
    assert.ok(fast > slow);
    assert.ok(rich.doc.mean() > doc0);
    assert.ok(rich.carbonDioxide.mean() > bare.carbonDioxide.mean() * 0.5);
    bare.mark(1, 0, 0, 0);
    bare.detritusC = 0.04;
    bare.mark(1, 0, 0, 0);
    bare.decompose(1, 20, 1, decompMultiplier(40000));
    const gap = bare.audit(1, 0, 0, 0);
    assert.ok(Math.abs(gap.carbon) < 1e-6, `carbon ${gap.carbon}`);
  });

  it("lets a heterotroph gain more when DOC is abundant", () => {
    const hungry = new ChemicalEnvironment();
    const fed = new ChemicalEnvironment();
    hungry.doc.scaleToMean(0.02);
    fed.doc.scaleToMean(0.55);
    const where = { u: 0.5, v: 0.5, w: 0.6 };
    const low = hungry.commit({
      ...where,
      photo: 0,
      hetero: 25,
      maintenance: 0,
      dt: 1,
      volumeUl: 1,
      reduced: 0.001,
      reducedN: 0,
      reducedP: 0,
      dormant: false,
    });
    const high = fed.commit({
      ...where,
      photo: 0,
      hetero: 25,
      maintenance: 0,
      dt: 1,
      volumeUl: 1,
      reduced: 0.001,
      reducedN: 0,
      reducedP: 0,
      dormant: false,
    });
    assert.ok(high.hetero > low.hetero);
    assert.ok(high.reduced > low.reduced);
  });

  it("transfers prey biomass to the grazer and keeps carbon in the drop", () => {
    const overlapped = new World(21);
    const apart = new World(21);
    for (const world of [overlapped, apart]) {
      park(world);
      world.sow(PRESETS.algae, 500, 500);
      world.sow(PRESETS.grazer, 500, 500);
      world.setMode("laboratory");
    }
    const algaeOf = (world: World) => world.orgs.find((o) => o.photo > 0.7);
    const grazerOf = (world: World) => world.orgs.find((o) => o.graze > 0.7);
    for (let i = 0; i < 18; i++) {
      for (const world of [overlapped, apart]) {
        const algae = algaeOf(world);
        const grazer = grazerOf(world);
        assert.ok(algae && grazer);
        algae.x = 500;
        algae.y = 500;
        algae.vx = 0;
        algae.vy = 0;
        algae.energy = 60;
        algae.sated = 0;
        grazer.energy = 18;
        grazer.sated = 0;
        grazer.vx = 0;
        grazer.vy = 0;
        grazer.x = world === overlapped ? 500 : 180;
        grazer.y = world === overlapped ? 500 : 180;
      }
      overlapped.step(1 / 30);
      apart.step(1 / 30);
    }
    const eaten = algaeOf(overlapped);
    const spared = algaeOf(apart);
    assert.ok(eaten && spared);
    assert.ok(eaten.reduced < spared.reduced, `prey ${eaten.reduced} vs ${spared.reduced}`);
    assert.ok(overlapped.chemicals.detritusC > apart.chemicals.detritusC);
    const held = stores(overlapped);
    const gap = overlapped.chemicals.audit(overlapped.droplet.volumeUl, held.c, held.n, held.p);
    assert.ok(Math.abs(gap.carbon) < 5e-3, `carbon ${gap.carbon}`);
  });
});

describe("disturbance, invasion, save", () => {
  it("books the oxygen removed by a crash", () => {
    const world = new World(2);
    world.setMode("laboratory");
    const before = world.chemicals.oxygen.mean();
    world.disturb("oxygenCrash");
    assert.ok(world.chemicals.oxygen.mean() <= before * oxygenCrashScale() + 1e-9);
    const held = stores(world);
    const gap = world.chemicals.audit(world.droplet.volumeUl, held.c, held.n, held.p);
    assert.ok(Math.abs(gap.oxygen) < 1e-4, `oxygen ${gap.oxygen}`);
  });

  it("adds a nutrient pulse without inventing carbon", () => {
    const world = new World(2);
    world.setMode("laboratory");
    const before = world.chemicals.doc.mean();
    world.disturb("nutrientPulse");
    assert.ok(world.chemicals.doc.mean() > before);
    const held = stores(world);
    const gap = world.chemicals.audit(world.droplet.volumeUl, held.c, held.n, held.p);
    assert.ok(Math.abs(gap.carbon) < 1e-4, `carbon ${gap.carbon}`);
    assert.ok(Math.abs(gap.nitrogen) < 1e-4);
  });

  it("does not invent species in a closed laboratory", () => {
    const world = new World(8);
    world.setMode("laboratory");
    const keep = world.orgs[0]?.lineage;
    assert.ok(keep != null);
    const stay = world.orgs.filter((o) => o.lineage === keep).slice(0, 3);
    const held = stores(world);
    let keptC = 0;
    let keptN = 0;
    let keptP = 0;
    for (const o of stay) {
      keptC += o.reduced;
      keptN += o.reducedN;
      keptP += o.reducedP;
    }
    world.chemicals.bury(held.c - keptC, held.n - keptN, held.p - keptP);
    world.orgs = stay;
    world.spores = [];
    const lines = new Set(stay.map((o) => o.lineage));
    for (let i = 0; i < 24; i++) world.step(1 / 30);
    assert.equal(world.simulationAssist, false);
    assert.equal(world.exchange, "closed");
    for (const o of world.orgs) assert.ok(lines.has(o.lineage));
    const id = world.introduce(PRESETS.hunter, 500, 460);
    assert.ok(id > 0);
    assert.ok(world.orgs.some((o) => o.lineage === id));
  });

  it("loads a save that has no EPS, attachment or birth counters", () => {
    const world = new World(9);
    world.introduce(PRESETS.filter, 500, 430);
    const raw = world.capture() as {
      chem?: { eps?: number[] };
      lineages: { births?: number; deaths?: number }[];
      orgs: { attached?: boolean; cue?: number }[];
    };
    if (raw.chem) delete raw.chem.eps;
    for (const line of raw.lineages) {
      delete line.births;
      delete line.deaths;
    }
    for (const org of raw.orgs) {
      delete org.attached;
      delete org.cue;
    }
    const next = new World(1);
    assert.equal(next.applyCapture(JSON.stringify(raw)), true);
    assert.equal(next.chemicals.eps.mean(), 0);
    assert.equal(next.orgs.every((o) => o.attached === false), true);
    const eco = next.snapshot().ecology;
    assert.ok(eco.richness >= 1);
    assert.ok(Number.isFinite(eco.shannon));
    assert.ok(eco.totalBiomass > 0);
  });

  it("repeats an ecological trajectory from the same seed", () => {
    const a = new World(11);
    const b = new World(11);
    for (let i = 0; i < 12; i++) {
      a.step(1 / 30);
      b.step(1 / 30);
    }
    assert.equal(a.snapshot().ecology.shannon, b.snapshot().ecology.shannon);
    assert.equal(a.snapshot().ecology.richness, b.snapshot().ecology.richness);
    assert.equal(a.chemicals.doc.mean(), b.chemicals.doc.mean());
    assert.equal(a.chemicals.eps.mean(), b.chemicals.eps.mean());
    assert.equal(a.orgs.length, b.orgs.length);
  });
});
