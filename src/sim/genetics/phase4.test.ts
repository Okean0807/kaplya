import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PRESETS, World, genomeDistance } from "../world.ts";
import { Rng } from "../physics/rng.ts";
import { runEvolution } from "./experiment.ts";
import {
  allele,
  canMate,
  cloneGenome,
  encodeTraits,
  geneticDistance,
  inferMode,
  locusIndex,
  mutate,
  present,
  recombine,
  reproductiveCompatibility,
  type PackedGenome,
} from "./genome.ts";
import { alleleMean, exchangeMigrants, extinctionState, founderMeans, geneDiversity, heterozygosity, locusOn, mobileFrequency, sampleSurvivors } from "./population.ts";
import { NEUTRAL, contextualGrowth, fitnessLandscape, realize, type ExpressionContext } from "./realize.ts";
import { addMobile, conjugateMobile, transduce, transferAllele } from "./transfer.ts";

function rng(seed: number) {
  const r = new Rng(seed);
  return { next: () => r.next(), gauss: () => r.gauss() };
}

function algae(tweaks?: (g: PackedGenome) => void) {
  const g = encodeTraits(PRESETS.algae);
  tweaks?.(g);
  return g;
}

describe("genome is not the phenotype", () => {
  it("keeps hue out of genetic distance", () => {
    const one = algae();
    const twin = cloneGenome(one);
    twin.a[locusIndex("pigment")] = ((one.a[locusIndex("pigment")] ?? 0) + 0.4) % 1;
    assert.equal(geneticDistance(one, twin), 0);
    const bag = { ...PRESETS.algae };
    const painted = { ...bag, hue: (bag.hue + 140) % 360 };
    assert.equal(genomeDistance(bag, painted), 0);
  });

  it("changes the genome when it mutates, and the child stays near the parent", () => {
    const parent = algae();
    const born = mutate(parent, 0.04, rng(4));
    const dist = geneticDistance(parent, born.genome);
    assert.ok(dist > 0.01, `distance ${dist}`);
    assert.ok(dist < 0.45, `distance ${dist}`);
    assert.ok(born.events.some((e) => e.kind === "allele"));
    let close = 0;
    for (let i = 0; i < parent.a.length; i++) {
      if (Math.abs((parent.a[i] ?? 0) - (born.genome.a[i] ?? 0)) < 0.2) close++;
    }
    assert.ok(close >= parent.a.length - 2);
  });

  it("does not invent a better trait when mutation is off", () => {
    const start = algae((g) => {
      g.a[locusIndex("oxygen")] = 0.4;
    });
    const rich: ExpressionContext = { ...NEUTRAL, oxygen: 0.95 };
    const report = runEvolution({ pop: 24, generations: 12, env: rich, mutation: 0, seed: 2, genome: start });
    assert.ok(Math.abs(report.history[0]!.alleles.oxygen - 0.4) < 1e-12);
    assert.ok(Math.abs(report.history.at(-1)!.alleles.oxygen - 0.4) < 1e-12);
    assert.equal(report.events.length, 0);
  });

  it("recombines alleles instead of averaging the whole genome", () => {
    const a = algae();
    const b = algae();
    for (let i = 0; i < a.a.length; i++) {
      a.a[i] = 0.15;
      b.a[i] = 0.85;
    }
    const child = recombine(a, b, 0, rng(1));
    for (let i = 0; i < child.a.length; i++) {
      const v = child.a[i] ?? 0;
      assert.ok(Math.abs(v - 0.15) < 1e-9 || Math.abs(v - 0.85) < 1e-9);
    }
  });

  it("picks a reproduction mode from the traits, and most cells just divide", () => {
    assert.equal(inferMode(PRESETS.algae), "fission");
    assert.equal(inferMode(PRESETS.parasite), "budding");
    assert.equal(inferMode(PRESETS.spore), "spore");
    assert.equal(canMate(encodeTraits(PRESETS.algae)), false);
    assert.equal(canMate(encodeTraits(PRESETS.school)), true);
    const fission = encodeTraits(PRESETS.algae);
    const sexual = cloneGenome(fission);
    sexual.mode = "sexual";
    assert.ok(reproductiveCompatibility(fission, sexual) < reproductiveCompatibility(fission, fission));
  });
});

describe("expression, costs and plasticity", () => {
  it("gives the same genes a different phenotype in salt and in glare", () => {
    const g = algae();
    const calm = realize(g, NEUTRAL);
    const salty = realize(g, { ...NEUTRAL, salt: 0.9 });
    const glare = realize(g, { ...NEUTRAL, light: 1.3 });
    assert.ok(salty.osmotolerance > calm.osmotolerance);
    assert.ok(glare.photo < calm.photo);
    assert.ok(glare.armor > calm.armor);
    const child = cloneGenome(g);
    const bornCalm = realize(child, NEUTRAL);
    assert.equal(bornCalm.osmotolerance, calm.osmotolerance);
    assert.ok(bornCalm.osmotolerance < salty.osmotolerance);
  });

  it("charges for speed and lets one gene move more than one trait", () => {
    const slow = algae((g) => {
      g.a[locusIndex("speed")] = 0.15;
    });
    const fast = algae((g) => {
      g.a[locusIndex("speed")] = 0.95;
    });
    const a = realize(slow, NEUTRAL);
    const b = realize(fast, NEUTRAL);
    assert.ok(b.upkeep > a.upkeep);
    assert.ok(b.speed > a.speed);
    assert.ok(b.hunt > a.hunt);
    const weak = algae((g) => {
      g.a[locusIndex("hunt")] = 0.2;
      g.a[locusIndex("speed")] = 0.2;
    });
    const hunter = cloneGenome(weak);
    hunter.a[locusIndex("hunt")] = 0.85;
    const slowHunt = realize(weak, NEUTRAL).hunt;
    const fastWeak = realize({ ...weak, a: weak.a.map((v, i) => (i === locusIndex("speed") ? 0.95 : v)) }, NEUTRAL).hunt;
    const fastHunt = realize({ ...hunter, a: hunter.a.map((v, i) => (i === locusIndex("speed") ? 0.95 : v)) }, NEUTRAL).hunt;
    const boostWeak = fastWeak - slowHunt;
    const boostHunt = fastHunt - realize(hunter, NEUTRAL).hunt;
    assert.ok(boostHunt > boostWeak);
  });

  it("does not rank a trait the same way in every medium", () => {
    const g = algae((genome) => {
      genome.a[locusIndex("oxygen")] = 0.5;
    });
    const rich = fitnessLandscape(g, "oxygen", { ...NEUTRAL, oxygen: 0.95 });
    const poor = fitnessLandscape(g, "oxygen", { ...NEUTRAL, oxygen: 0.1 });
    const at = (points: { allele: number; fitness: number }[], alleleValue: number) =>
      points.find((p) => Math.abs(p.allele - alleleValue) < 1e-9)!.fitness;
    assert.ok(at(rich, 0.9) > at(rich, 0.2));
    assert.ok(at(poor, 0.2) > at(poor, 0.9));
  });
});

describe("selection, drift and gene loss", () => {
  it("spreads oxygen affinity only where oxygen is plentiful", () => {
    const start = algae((g) => {
      g.a[locusIndex("oxygen")] = 0.45;
      g.a[locusIndex("photo")] = 0.4;
      g.a[locusIndex("scavenge")] = 0.35;
    });
    const high = runEvolution({
      pop: 64,
      generations: 40,
      env: { ...NEUTRAL, oxygen: 0.92, light: 0.75, nutrient: 0.3 },
      mutation: 0.03,
      seed: 7,
      genome: start,
    });
    const low = runEvolution({
      pop: 64,
      generations: 40,
      env: { ...NEUTRAL, oxygen: 0.12, light: 0.75, nutrient: 0.3 },
      mutation: 0.03,
      seed: 7,
      genome: start,
    });
    const hi = high.history.at(-1)!.alleles.oxygen;
    const lo = low.history.at(-1)!.alleles.oxygen;
    assert.ok(hi > lo + 0.1, `high ${hi} low ${lo}`);
    assert.ok(high.history.at(-1)!.meanFitness > 0);
  });

  it("drops a costly heat allele in a mild pond and keeps it when the water is hot", () => {
    const start = algae((g) => {
      g.a[locusIndex("heat")] = 0.55;
    });
    const hot = runEvolution({
      pop: 64,
      generations: 36,
      env: { ...NEUTRAL, temperatureC: 36 },
      mutation: 0.03,
      seed: 3,
      genome: start,
    });
    const mild = runEvolution({
      pop: 64,
      generations: 36,
      env: { ...NEUTRAL, temperatureC: 20 },
      mutation: 0.03,
      seed: 3,
      genome: start,
    });
    assert.ok(hot.history.at(-1)!.alleles.heat > mild.history.at(-1)!.alleles.heat);
  });

  it("lets a useless costly allele and its locus disappear", () => {
    const start = algae((g) => {
      g.a[locusIndex("heat")] = 0.92;
    });
    const loss = runEvolution({ pop: 36, generations: 22, env: NEUTRAL, mutation: 0.28, seed: 6, genome: start });
    assert.ok(alleleMean(loss.final, "heat") < 0.75);
    assert.ok(loss.events.some((e) => e.kind === "deletion" && e.locus === "heat"));
    assert.equal(locusOn(loss.final, "photo"), 1);
    assert.ok(present(loss.final[0]!, locusIndex("size")) || locusOn(loss.final, "size") > 0.5);
  });

  it("drifts more in a small population than in a large one", () => {
    const low = algae((g) => {
      g.a[locusIndex("pigment")] = 0.2;
    });
    const high = cloneGenome(low);
    high.a[locusIndex("pigment")] = 0.8;
    const spread = (n: number) => {
      const means: number[] = [];
      for (let s = 0; s < 16; s++) {
        const report = runEvolution({
          pop: n,
          generations: 18,
          env: NEUTRAL,
          mutation: 0,
          seed: 100 + s,
          genome: low,
          founders: [low, high],
        });
        means.push(alleleMean(report.final, "pigment"));
      }
      const avg = means.reduce((s, v) => s + v, 0) / means.length;
      return means.reduce((s, v) => s + (v - avg) ** 2, 0) / means.length;
    };
    const small = spread(6);
    const large = spread(48);
    assert.ok(small > large * 1.4, `small ${small} large ${large}`);
  });

  it("changes frequencies in a bottleneck and in a founder sample", () => {
    const low = algae((g) => {
      g.a[locusIndex("pigment")] = 0.15;
    });
    const high = cloneGenome(low);
    high.a[locusIndex("pigment")] = 0.85;
    const open = runEvolution({
      pop: 40,
      generations: 3,
      env: NEUTRAL,
      mutation: 0,
      seed: 7,
      genome: low,
      founders: [low, high],
    });
    const crushed = runEvolution({
      pop: 40,
      generations: 3,
      env: NEUTRAL,
      mutation: 0,
      seed: 7,
      genome: low,
      founders: [low, high],
      bottleneck: { generation: 1, keep: 2 },
    });
    const openMean = alleleMean(open.final, "pigment");
    const crushedMean = alleleMean(crushed.final, "pigment");
    assert.ok(Math.abs(crushedMean - openMean) > 0.2, `open ${openMean} crushed ${crushedMean}`);
    const source = [0.1, 0.1, 0.1, 0.9, 0.9, 0.9];
    const draws = [1, 2, 3, 4, 5].map((seed) => founderMeans(source, 2, rng(seed)));
    const odd = draws.filter((v) => Math.abs(v - 0.5) > 0.2);
    assert.ok(odd.length >= 1);
  });

  it("can die out, and a sleeping bank is not an extinction", () => {
    const start = algae();
    const dead = runEvolution({
      pop: 24,
      generations: 12,
      env: { ...NEUTRAL, toxin: 1, salt: 0.95, light: 0.02, nutrient: 0.02, oxygen: 0.05 },
      mutation: 0.02,
      seed: 3,
      genome: start,
      dynamics: "demographic",
      carrying: 40,
    });
    assert.equal(dead.final.length, 0);
    assert.equal(dead.history.at(-1)!.size, 0);
    assert.equal(extinctionState(0, 4, 0, 10), "dormant");
    assert.equal(extinctionState(0, 0, 3, 10), "dormant");
    assert.equal(extinctionState(0, 0, 0, 10), "extinct");
    assert.equal(extinctionState(2, 0, 0, 10), "active");
    assert.equal(extinctionState(0, 0, 0, 2), "none");
  });

  it("repeats the same trajectory from the same seed", () => {
    const start = algae();
    const env = { ...NEUTRAL, oxygen: 0.3, nutrient: 0.5 };
    const a = runEvolution({ pop: 20, generations: 8, env, mutation: 0.04, seed: 9, genome: start });
    const b = runEvolution({ pop: 20, generations: 8, env, mutation: 0.04, seed: 9, genome: start });
    assert.deepEqual(a.history, b.history);
    assert.equal(alleleMean(a.final, "oxygen"), alleleMean(b.final, "oxygen"));
  });
});

describe("horizontal transfer", () => {
  it("moves one locus and refuses a copy of the same allele", () => {
    const recipient = encodeTraits(PRESETS.grazer);
    const before = recipient.a.slice();
    const moved = transferAllele(recipient, "photo", 0.95, "transform");
    assert.equal(moved.ok, true);
    if (!moved.ok) return;
    assert.ok(Math.abs(moved.next - before[locusIndex("photo")]!) > 0.04);
    for (let i = 0; i < before.length; i++) {
      if (i === locusIndex("photo")) continue;
      assert.equal(moved.genome.a[i], before[i]);
    }
    const same = transferAllele(recipient, "photo", before[locusIndex("photo")] ?? 0, "vesicle");
    assert.equal(same.ok, false);
    const phage = transduce(recipient, { locus: "armor", allele: 0.9, phageTag: "foundation" });
    assert.equal(phage.ok, true);
    if (phage.ok) assert.notEqual(phage.genome.a[locusIndex("armor")], before[locusIndex("armor")]);
  });

  it("makes a mobile element costly unless the toxin is actually there", () => {
    const host = algae();
    const loaded = addMobile(host, { id: "resist", locus: locusIndex("armor"), allele: 0.3, cost: 0.08, transfer: 0.7 });
    const calm = contextualGrowth(realize(host, NEUTRAL), NEUTRAL);
    const burden = contextualGrowth(realize(loaded, NEUTRAL), NEUTRAL);
    assert.ok(burden < calm);
    const poisoned: ExpressionContext = { ...NEUTRAL, toxin: 0.8 };
    assert.ok(contextualGrowth(realize(loaded, poisoned), poisoned) > contextualGrowth(realize(host, poisoned), poisoned));
    const plain = algae();
    const resist = addMobile(plain, { id: "resist", locus: locusIndex("armor"), allele: 0.2, cost: 0.08, transfer: 0.6 });
    const founders = [plain, resist];
    const withToxin = runEvolution({
      pop: 48,
      generations: 24,
      env: poisoned,
      mutation: 0.02,
      seed: 1,
      genome: plain,
      founders,
    });
    const without = runEvolution({
      pop: 48,
      generations: 24,
      env: NEUTRAL,
      mutation: 0.02,
      seed: 1,
      genome: plain,
      founders,
    });
    assert.ok(mobileFrequency(withToxin.final, "resist") > mobileFrequency(without.final, "resist") + 0.4);
    const donor = addMobile(host, { id: "selfish", locus: 1, allele: 0.4, cost: 0.15, transfer: 1 });
    const recip = conjugateMobile(host, donor, { next: () => 0, gauss: () => 0 });
    assert.ok(recip.mobile.some((m) => m.id === "selfish"));
    assert.ok(realize(recip, NEUTRAL).upkeep > realize(host, NEUTRAL).upkeep);
  });
});

describe("isolated populations", () => {
  it("diverges when the light and the food are not the same", () => {
    const start = algae((g) => {
      g.a[locusIndex("photo")] = 0.45;
      g.a[locusIndex("scavenge")] = 0.45;
      g.a[locusIndex("oxygen")] = 0.5;
    });
    const lit = runEvolution({
      pop: 40,
      generations: 40,
      env: { ...NEUTRAL, light: 1.25, nutrient: 0.12, oxygen: 0.75 },
      mutation: 0.035,
      seed: 5,
      genome: start,
    });
    const dark = runEvolution({
      pop: 40,
      generations: 40,
      env: { ...NEUTRAL, light: 0.12, nutrient: 0.9, oxygen: 0.35 },
      mutation: 0.035,
      seed: 5,
      genome: start,
    });
    assert.ok(alleleMean(lit.final, "photo") > alleleMean(dark.final, "photo") + 0.08);
    let between = 0;
    let n = 0;
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        between += geneticDistance(lit.final[i]!, dark.final[j]!);
        n++;
      }
    }
    between /= n;
    const within = Math.max(geneDiversity(lit.final), geneDiversity(dark.final));
    assert.ok(between > within, `between ${between} within ${within}`);
    const pair = reproductiveCompatibility(lit.final[0]!, dark.final[0]!);
    assert.ok(pair < 0.75);
  });
});

describe("the pond keeps the old rules", () => {
  it("loads a save that has no genes and does not invent a species every birth", () => {
    const world = new World(6);
    world.setMode("laboratory");
    const raw = world.capture() as {
      orgs: { genes?: unknown }[];
      lineages: { anchor?: unknown }[];
    };
    for (const org of raw.orgs) delete org.genes;
    for (const line of raw.lineages) delete line.anchor;
    const next = new World(1);
    assert.equal(next.applyCapture(JSON.stringify(raw)), true);
    assert.ok(next.orgs.every((o) => Array.isArray(o.genes.a) && o.genes.a.length > 10));
    assert.equal(next.simulationAssist, false);
    const lines = new Set(next.orgs.map((o) => o.lineage)).size;
    for (let i = 0; i < 30; i++) next.step(1 / 30);
    const later = new Set(next.orgs.filter((o) => !o.dead).map((o) => o.lineage)).size;
    assert.ok(later < lines + 3, `lineages ${lines} → ${later}`);
    const genetics = next.snapshot().genetics;
    assert.ok(Number.isFinite(genetics.diversity));
    assert.ok(Number.isFinite(genetics.heterozygosity));
    assert.ok(genetics.effectiveN > 0);
    assert.ok(genetics.genomeSize > 10);
  });

  it("bottlenecks without choosing a winner, and two seeds still match", () => {
    const world = new World(5);
    const before = world.orgs.filter((o) => !o.dead).length;
    assert.ok(before > 8);
    world.bottleneck(4);
    assert.ok(world.orgs.filter((o) => !o.dead).length <= 4);
    const a = new World(12);
    const b = new World(12);
    for (let i = 0; i < 6; i++) {
      a.step(1 / 30);
      b.step(1 / 30);
    }
    assert.equal(a.snapshot().genetics.diversity, b.snapshot().genetics.diversity);
    assert.equal(a.snapshot().genetics.oxygenAffinity, b.snapshot().genetics.oxygenAffinity);
    assert.equal(a.orgs.length, b.orgs.length);
  });

  it("samples survivors and migrants without creating bodies", () => {
    const bag = [1, 2, 3, 4, 5, 6, 7, 8];
    const kept = sampleSurvivors(bag, 3, rng(2));
    assert.equal(kept.length, 3);
    assert.ok(kept.every((n) => bag.includes(n)));
    const a = [encodeTraits(PRESETS.algae), encodeTraits(PRESETS.hunter)];
    const b = [encodeTraits(PRESETS.grazer)];
    const moved = exchangeMigrants(a, b, 0, rng(1));
    assert.equal(moved.a.length, 2);
    assert.equal(moved.b.length, 1);
    const mixed = exchangeMigrants(a, b, 0.5, rng(3));
    assert.equal(mixed.a.length + mixed.b.length, 3);
  });
});

describe("heterozygosity", () => {
  it("is zero when every allele is the same bin", () => {
    const pop = [algae(), algae(), algae()];
    assert.equal(heterozygosity(pop, "oxygen"), 0);
    assert.equal(allele(pop[0]!, "photo") > 0, true);
  });
});
