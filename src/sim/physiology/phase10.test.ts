import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ChemicalEnvironment } from "../chemistry/environment.ts";
import { encodeTraits, geneticDistance, mutate, type TraitBag } from "../genetics/genome.ts";
import { NEUTRAL, realize } from "../genetics/realize.ts";
import { metabolismScale, stepPhysio, type RestBody } from "../microbial/dormancy.ts";
import { Rng } from "../physics/rng.ts";
import { SCIENCE_FINGERPRINT } from "../perf/baselines.ts";
import { hashValue } from "../lab/hash.ts";
import { World } from "../world.ts";
import { presetById } from "../lab/presets.ts";
import {
  acceptorYield,
  advanceSwitch,
  antioxidantCapacity,
  defaultPhys,
  distribution,
  epsShedMass,
  liebig,
  limitationsOf,
  motilityDraw,
  nicheScore,
  planPhysiology,
  preparedUptake,
  pulseLedger,
  repairStep,
  materialRepairStep,
  resistanceDraw,
  reserveCanBuild,
  reserveReadiness,
  sensingDraw,
  splitBudget,
  strategyOf,
  SWITCH_SECONDS,
  toxinUpkeep,
  transportYield,
  type LocalMedium,
  type PhysioInput,
  type TraitSketch,
} from "./model.ts";

function bag(over: Partial<TraitBag> = {}): TraitBag {
  return {
    photo: 0.2,
    graze: 0.1,
    hunt: 0.1,
    scavenge: 0.2,
    filter: 0.1,
    sip: 0.05,
    venom: 0.05,
    school: 0.1,
    spore: 0.1,
    latch: 0.05,
    speed: 0.4,
    sense: 0.4,
    size: 0.4,
    armor: 0.2,
    life: 0.5,
    mutate: 0.3,
    hue: 90,
    ...over,
  };
}

function sketch(over: Partial<TraitSketch> = {}): TraitSketch {
  return {
    photo: 0.2,
    scavenge: 0.7,
    filter: 0.3,
    graze: 0.1,
    hunt: 0.05,
    sip: 0.05,
    spore: 0.1,
    speed: 0.5,
    sense: 0.5,
    armor: 0.2,
    venom: 0.05,
    latch: 0.05,
    school: 0.1,
    oxygenAllele: 0.6,
    heatAllele: 0.3,
    resistant: false,
    ...over,
  };
}

function local(over: Partial<LocalMedium> = {}): LocalMedium {
  return {
    oxygen: 0.72,
    co2: 0.3,
    doc: 0.24,
    nitrogen: 0.4,
    phosphorus: 0.3,
    light: 0.7,
    pH: 7.6,
    temperature: 20,
    osmolarity: 0.18,
    ...over,
  };
}

function plan(over: Partial<PhysioInput> = {}) {
  const traits = sketch();
  return planPhysiology({
    ...traits,
    persister: false,
    energy: 30,
    carbonReserve: 1e-4,
    nitrogenReserve: 0,
    phosphorusReserve: 0,
    structuralCarbon: 1e-6,
    local: local(),
    velocity: 0,
    seeking: false,
    producingToxin: false,
    quorum: false,
    photoRate: 1,
    heteroRate: 1,
    phys: defaultPhys(),
    dt: 0.2,
    ...over,
  });
}

function rest(over: Partial<RestBody> = {}): RestBody {
  return {
    spore: 0.2,
    life: 0.4,
    photo: 0.2,
    energy: 16,
    dormant: false,
    physio: "active",
    revivalLeft: 0,
    nutrientStress: 0.2,
    hypoxia: 0.1,
    toxinStress: 0.1,
    osmoticHurt: 0.1,
    heatHurt: 0.1,
    phHurt: 0.1,
    ...over,
  };
}

describe("strategy and electrons", () => {
  it("reads a strategy from traits, not from a species name", () => {
    const aerobe = strategyOf(sketch({ photo: 0.1, scavenge: 0.05, filter: 0.05, graze: 0.05, sip: 0.05, oxygenAllele: 0.8, spore: 0.05 }));
    const both = strategyOf(sketch({ photo: 0.2, scavenge: 0.7, oxygenAllele: 0.5 }));
    const dark = strategyOf(sketch({ photo: 0.05, scavenge: 0.8, spore: 0.6, oxygenAllele: 0.15 }));
    assert.equal(aerobe.mode, "aerobic");
    assert.equal(both.mode, "facultative");
    assert.equal(dark.mode, "anaerobic");
    assert.ok(aerobe.energy.includes("organic") || both.carbon.includes("organic"));
    assert.ok(strategyOf(sketch({ photo: 0.9, scavenge: 0.05, filter: 0.05, graze: 0.05, sip: 0.05, oxygenAllele: 0.7 })).energy.includes("light"));
  });

  it("pays oxygen and photosynthetic CO₂, and refuses unvalidated acceptors", () => {
    assert.equal(acceptorYield("nitrate", true), 0);
    assert.equal(acceptorYield("sulfate", true), 0);
    assert.equal(transportYield("organic", "nitrate", true), 0);
    assert.ok(transportYield("organic", "oxygen", true) > 0);
    assert.equal(transportYield("organic", "oxygen", false), 0);
    assert.ok(transportYield("light", "co2", true) > 0);
    assert.equal(transportYield("light", "co2", false), 0);
  });
});

describe("limits, budget, switch", () => {
  it("requires C/N/P reserve for material repair", () => {
    const fixed = materialRepairStep(0.4, 0.5, 20, 1, 0.16, 0.03, 1, 1);
    assert.ok(fixed.damage < 0.4);
    assert.ok(fixed.carbon > 0);
    assert.ok(Math.abs(fixed.nitrogen - fixed.carbon * 0.16) < 1e-12);
    assert.ok(Math.abs(fixed.phosphorus - fixed.carbon * 0.03) < 1e-12);

    const noN = materialRepairStep(0.4, 0.5, 20, 1, 0, 0.03, 1, 1);
    assert.equal(noN.carbon, 0);
    assert.equal(noN.damage, 0.4);
  });

  it("keeps shortage apart from damage", () => {
    const starved = limitationsOf(local({ nitrogen: 0, phosphorus: 0, doc: 0 }), "aerobic", 0.8);
    const fed = limitationsOf(local(), "aerobic", 0.8);
    assert.ok(liebig(starved) < liebig(fed));
    assert.equal(starved.oxygen > 0, true);
    const hurt = plan({ local: local({ nitrogen: 0.01 }) });
    assert.ok(hurt.phys.damage < 0.05);
    assert.ok(hurt.phys.limitN < 0.5);
  });

  it("stops growth before reproduction when energy is gone", () => {
    const poor = splitBudget(6, 0, false);
    const mid = splitBudget(16, 0, false);
    const rich = splitBudget(40, 0, false);
    assert.equal(poor.growth, 0);
    assert.equal(poor.reproduction, 0);
    assert.equal(mid.reproduction, 0);
    assert.ok(mid.growth > 0);
    assert.equal(rich.reproduction, 1);
    assert.equal(splitBudget(40, 0, true).reproduction, 0);
  });

  it("does not switch in one instant", () => {
    const first = advanceSwitch("facultative", "aerobic", 0, 0.1, 0.2);
    assert.equal(first.pathway, "aerobic");
    assert.ok(first.switchLeft > SWITCH_SECONDS - 0.3);
    assert.ok(first.cost > 0);
    assert.equal(first.ferment, 0);
    let left = 0;
    let pathway: "aerobic" | "alternative" = "aerobic";
    for (let i = 0; i < 20; i++) {
      const step = advanceSwitch("facultative", pathway, left, 0.1, 0.2);
      pathway = step.pathway;
      left = step.switchLeft;
    }
    assert.equal(pathway, "alternative");
    assert.equal(advanceSwitch("aerobic", "aerobic", 0, 0.05, 5).ferment, 0);
    assert.ok(advanceSwitch("anaerobic", "aerobic", 0, 0.9, 0.2).ferment > 0);
  });

  it("repairs only by spending energy, and oxidation follows work", () => {
    const fixed = repairStep(0.4, 0.5, 20, 1);
    assert.ok(fixed.damage < 0.4);
    assert.ok(fixed.energyCost > 0);
    assert.equal(repairStep(0.4, 0.5, 2, 1).energyCost, 0);
    const bare = plan({ photoRate: 6, heteroRate: 4, oxygenAllele: 0.05, armor: 0.02, heatAllele: 0.02, local: local({ oxygen: 0.95 }) });
    const shielded = plan({ photoRate: 6, heteroRate: 4, oxygenAllele: 0.9, armor: 0.8, heatAllele: 0.8, local: local({ oxygen: 0.95 }) });
    assert.ok(bare.phys.ros > shielded.phys.ros);
    assert.ok(antioxidantCapacity(0.9, 0.8, 0.8) > antioxidantCapacity(0.05, 0.02, 0.02));
  });
});

describe("costs and niches", () => {
  it("charges motion, sensing, toxin, resistance and slime", () => {
    assert.ok(motilityDraw(0.8, 40) > motilityDraw(0.8, 0));
    assert.equal(motilityDraw(0, 40), 0);
    assert.ok(sensingDraw(0.7, true) > sensingDraw(0.7, false));
    assert.ok(toxinUpkeep(0.8, true) > toxinUpkeep(0.8, false));
    assert.ok(resistanceDraw(true) > resistanceDraw(false));
    const slime = epsShedMass(0.8, 0.6, 0.5, true, 0.01, 1);
    const cheater = epsShedMass(0.05, 0.05, 0.05, false, 0.01, 1);
    assert.ok(slime > 0);
    assert.equal(cheater, 0);
    const plain = plan({ velocity: 0, speed: 0.8, seeking: false });
    const moving = plan({ velocity: 40, speed: 0.8, seeking: true, sense: 0.8 });
    assert.ok(moving.energyDelta < plain.energyDelta);
  });

  it("sorts strategies by the local drop, not by a surface label", () => {
    const green = strategyOf(sketch({ photo: 0.9, scavenge: 0.05, filter: 0.05, graze: 0.05, sip: 0.05, oxygenAllele: 0.7, spore: 0.05 }));
    const bottom = strategyOf(sketch({ photo: 0.04, scavenge: 0.85, spore: 0.7, oxygenAllele: 0.12 }));
    const surface = local({ oxygen: 0.9, light: 1, doc: 0.2 });
    const deep = local({ oxygen: 0.08, light: 0.05, doc: 0.45 });
    assert.ok(nicheScore(green, surface) > nicheScore(green, deep));
    assert.ok(nicheScore(bottom, deep) > nicheScore(bottom, surface));
  });

  it("lets waste in the field feed someone else", () => {
    const where = { u: 0.5, v: 0.5, w: 0.6 };
    const producer = new ChemicalEnvironment();
    producer.mark(1, 0.01, 0, 0);
    const before = producer.doc.mean();
    const made = producer.commit({
      ...where,
      photo: 40,
      hetero: 0,
      maintenance: 0,
      dt: 1,
      volumeUl: 1,
      reduced: 0.01,
      reducedN: 0.002,
      reducedP: 0.0004,
      dormant: false,
    });
    assert.ok(producer.doc.mean() > before);
    const gap = producer.audit(1, made.reduced, made.reducedN, made.reducedP);
    assert.ok(Math.abs(gap.carbon) < 5e-3);
    const eater = new ChemicalEnvironment();
    eater.doc.scaleToMean(0.4);
    eater.oxygen.scaleToMean(0.05);
    eater.mark(1, 0.002, 0, 0);
    const air = eater.commit({
      ...where,
      photo: 0,
      hetero: 30,
      maintenance: 0,
      dt: 1,
      volumeUl: 1,
      reduced: 0.002,
      reducedN: 0,
      reducedP: 0,
      dormant: false,
      ferment: 0,
    });
    const ferm = new ChemicalEnvironment();
    ferm.doc.scaleToMean(0.4);
    ferm.oxygen.scaleToMean(0.05);
    ferm.mark(1, 0.002, 0, 0);
    const alt = ferm.commit({
      ...where,
      photo: 0,
      hetero: 30,
      maintenance: 0,
      dt: 1,
      volumeUl: 1,
      reduced: 0.002,
      reducedN: 0,
      reducedP: 0,
      dormant: false,
      ferment: 1,
    });
    assert.ok(alt.reduced > air.reduced);
    const book = ferm.audit(1, alt.reduced, alt.reducedN, alt.reducedP);
    assert.ok(Math.abs(book.carbon) < 5e-3);
  });

  it("stores a pulse and spends it after the food is gone", () => {
    const run = pulseLedger([
      { nutrient: 0.1, dt: 1 },
      { nutrient: 0.1, dt: 1 },
      { nutrient: 0.9, dt: 1 },
      { nutrient: 0.9, dt: 1 },
      { nutrient: 0.05, dt: 1 },
      { nutrient: 0.05, dt: 1 },
      { nutrient: 0.05, dt: 1 },
    ]);
    assert.ok(run.energy > run.emptyEnergy);
    assert.ok(run.stored >= 0);
    assert.ok(preparedUptake(0.1, 0.7) > preparedUptake(0.5, 0.7));
  });
});

describe("heterotrophic nutrient uptake", () => {
  it("moves inorganic N/P into reserve during DOC uptake", () => {
    const env = new ChemicalEnvironment();
    env.ammonium.scaleToMean(1);
    env.phosphate.scaleToMean(1);
    env.doc.scaleToMean(1);
    const beforeN = env.ammonium.mean() + env.nitrate.mean();
    const beforeP = env.phosphate.mean();
    const paid = env.commit({ u: 0.5, v: 0.5, w: 0.5, photo: 0, hetero: 500_000, maintenance: 0, dt: 1, volumeUl: 1000, reduced: 0, reducedN: 0, reducedP: 0, dormant: false });
    assert.ok(paid.reduced > 0);
    assert.ok(paid.reducedN > 0);
    assert.ok(paid.reducedP > 0);
    assert.ok(env.ammonium.mean() + env.nitrate.mean() < beforeN);
    assert.ok(env.phosphate.mean() < beforeP);
  });
});

describe("expression and a crowd", () => {
  it("acclimates without changing the genes", () => {
    const genes = encodeTraits(bag({ scavenge: 0.45, photo: 0.3 }));
    const low = realize(genes, { ...NEUTRAL, oxygen: 0.1 });
    const high = realize(genes, { ...NEUTRAL, oxygen: 0.9 });
    assert.ok(low.scavenge !== high.scavenge);
    assert.equal(geneticDistance(genes, genes), 0);
    const rng = new Rng(3);
    const changed = mutate(genes, 0.4, { next: () => rng.next(), gauss: () => rng.gauss() }, 0.4);
    assert.ok(changed.events.length > 0);
    assert.ok(geneticDistance(genes, changed.genome) >= 0);
  });

  it("keeps two cells of one genome from sharing one state", () => {
    const spread = distribution([10, 40, 22]);
    assert.equal(spread.n, 3);
    assert.ok(spread.variance > 0);
    assert.ok(spread.median === 22);
    const asleep = metabolismScale("persister");
    assert.ok(asleep > 0);
    assert.ok(asleep < metabolismScale("dormant"));
    const quiet = rest();
    const calls = { n: 0 };
    stepPhysio(quiet, false, 0.2, () => {
      calls.n++;
      return 0;
    });
    assert.equal(calls.n, 0);
    const tired = rest({ ros: 0.8, energy: 14, phys: { ros: 0.8 } });
    const entered = stepPhysio(tired, false, 1, () => 0);
    assert.equal(entered, "slept");
    assert.equal(tired.physio, "persister");
    assert.equal(tired.dormant, false);
  });
});

const STEP_LIMIT_MS = 10;

describe("the pond still closes", () => {
  it("names the six physiology experiments", () => {
    for (const id of ["oxygen-gradient", "nutrient-pulse", "motility-tradeoff", "eps-tradeoff", "phage-resistance", "cross-feeding"]) {
      assert.ok(presetById(id), id);
    }
  });

  it("keeps the short laboratory fingerprint and a finite budget", () => {
    const run = () => {
      const world = new World(7);
      world.setMode("laboratory");
      world.setProtocolLock(true);
      const t0 = performance.now();
      for (let i = 0; i < 8; i++) world.step(0.15);
      return { world, stepMs: (performance.now() - t0) / 8 };
    };
    const { world, stepMs: cold } = run();
    // The first run measures the cold JIT, and CI machines differ in speed: the best of three runs counts.
    const stepMs = Math.min(cold, run().stepMs, run().stepMs);
    const snap = world.snapshot();
    let ex = 0;
    let ey = 0;
    let living = 0;
    for (const o of world.orgs) {
      if (o.dead) continue;
      living++;
      ex += o.x;
      ey += o.y;
      assert.ok(Number.isFinite(o.energy));
      assert.ok(Number.isFinite(o.phys.ros));
      assert.ok(o.phys.mode === "aerobic" || o.phys.mode === "facultative" || o.phys.mode === "anaerobic");
    }
    assert.ok(living > 0);
    const books = world.conservation();
    const hash = hashValue({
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
    assert.equal(hash, SCIENCE_FINGERPRINT);
    assert.ok(stepMs < STEP_LIMIT_MS, `step ${stepMs.toFixed(2)} ms, cold ${cold.toFixed(2)} ms`);
    const picked = world.orgs.find((o) => !o.dead);
    assert.ok(picked);
    world.selectedId = picked.id;
    const card = world.snapshot().selected?.physiology;
    assert.ok(card && card.strategy.length > 0);
    assert.ok(card.spread.length > 0);
  });
});


describe("phase 10.4 reserve stress and nutrient pulse", () => {
  it("runs depletion -> damage -> nutrient pulse -> recovery without material creation", () => {
    // Controlled chronic damage is the stressor. It is deliberately outside the
    // chemistry model so this test isolates the C/N/P repair budget.
    let carbon = 1;
    let nitrogen = 0.16;
    let phosphorus = 0.03;
    let damage = 0.5;
    const initialCarbon = carbon;
    const initialNitrogen = nitrogen;
    const initialPhosphorus = phosphorus;

    for (let i = 0; i < 50_000; i++) {
      damage += 0.0015;
      const repair = materialRepairStep(damage, 0.9, 40, carbon, nitrogen, phosphorus, 1, 1);
      damage = repair.damage;
      carbon = Math.max(0, carbon - repair.carbon);
      nitrogen = Math.max(0, nitrogen - repair.nitrogen);
      phosphorus = Math.max(0, phosphorus - repair.phosphorus);
    }

    assert.ok(carbon < initialCarbon * 0.12, `C reserve ${carbon}`);
    assert.ok(nitrogen < initialNitrogen * 0.12, `N reserve ${nitrogen}`);
    assert.ok(phosphorus < initialPhosphorus * 0.12, `P reserve ${phosphorus}`);
    assert.ok(damage > 0, `damage ${damage}`);

    // Nutrient pulse: obtain new C/N/P through the same chemistry assimilation path.
    const environment = new ChemicalEnvironment();
    environment.carbonDioxide.scaleToMean(1);
    environment.ammonium.scaleToMean(1);
    environment.nitrate.scaleToMean(1);
    environment.phosphate.scaleToMean(1);
    environment.mark(1000, 0, 0, 0);
    const beforePulse = environment.audit(1000, 0, 0, 0);
    const pulse = environment.commit({
      u: 0.5,
      v: 0.5,
      w: 0.5,
      photo: 500_000,
      hetero: 0,
      maintenance: 0,
      dt: 1,
      volumeUl: 1000,
      reduced: 0,
      reducedN: 0,
      reducedP: 0,
      dormant: false,
    });
    const afterPulse = environment.audit(1000, pulse.reduced, pulse.reducedN, pulse.reducedP);
    assert.ok(Math.abs(afterPulse.carbon - beforePulse.carbon) < 1e-8);
    assert.ok(Math.abs(afterPulse.nitrogen - beforePulse.nitrogen) < 1e-8);
    assert.ok(Math.abs(afterPulse.phosphorus - beforePulse.phosphorus) < 1e-8);
    assert.ok(pulse.reduced > 0 && pulse.reducedN > 0 && pulse.reducedP > 0);

    const postStressCarbon = carbon;
    const postStressNitrogen = nitrogen;
    const postStressPhosphorus = phosphorus;
    carbon += pulse.reduced;
    nitrogen += pulse.reducedN;
    phosphorus += pulse.reducedP;
    const damageBeforeRecovery = damage;
    for (let i = 0; i < 1_000; i++) {
      const repair = materialRepairStep(damage, 0.9, 40, carbon, nitrogen, phosphorus, 1, 1);
      damage = repair.damage;
      carbon = Math.max(0, carbon - repair.carbon);
      nitrogen = Math.max(0, nitrogen - repair.nitrogen);
      phosphorus = Math.max(0, phosphorus - repair.phosphorus);
    }

    assert.ok(damage < damageBeforeRecovery);
    assert.ok(carbon < postStressCarbon + pulse.reduced);
    assert.ok(nitrogen < postStressNitrogen + pulse.reducedN);
    assert.ok(phosphorus < postStressPhosphorus + pulse.reducedP);
    assert.ok(carbon >= 0 && nitrogen >= 0 && phosphorus >= 0);
  });

  it("cannot repair indefinitely when any required elemental reserve is exhausted", () => {
    const base = {
      ...sketch(),
      persister: false,
      velocity: 0,
      seeking: false,
      producingToxin: false,
      quorum: false,
      energy: 40,
      carbonReserve: 1,
      nitrogenReserve: 0,
      phosphorusReserve: 1,
      structuralCarbon: 1,
      local: local({ nitrogen: 0.9, phosphorus: 0.9 }),
      photoRate: 0,
      heteroRate: 0,
      phys: { ...defaultPhys(), damage: 0.6 },
      dt: 1,
    };
    const plan = planPhysiology(base);
    assert.equal(plan.repair.carbon, 0);
    assert.equal(plan.repair.nitrogen, 0);
    assert.equal(plan.repair.phosphorus, 0);
    assert.equal(plan.phys.damage, 0.6);
  });
});


describe("phase 10 material timing", () => {
  it("scales material repair linearly with dt before the damage cap", () => {
    const a = materialRepairStep(0.9, 0.8, 40, 1, 0.16, 0.03, 0.1, 1);
    const b = materialRepairStep(0.9, 0.8, 40, 1, 0.16, 0.03, 0.05, 1);
    assert.ok(Math.abs(a.carbon - b.carbon * 2) < 1e-12);
    assert.ok(Math.abs(a.nitrogen - b.nitrogen * 2) < 1e-12);
    assert.ok(Math.abs(a.phosphorus - b.phosphorus * 2) < 1e-12);
  });

  it("uses the same C/N/P reserve threshold for 0.5S, S and above", () => {
    assert.equal(reserveCanBuild(0.5, 0.5, 0.08, 0.015, 1), true);
    assert.equal(reserveCanBuild(1, 1, 0.16, 0.03, 1), true);
    assert.equal(reserveCanBuild(1, 3, 0.48, 0.09, 1), true);
    assert.equal(reserveCanBuild(0.5, 0.49, 0.08, 0.015, 1), false);
  });
});

describe("phase 10.2 internal C/N/P reserves", () => {
  it("uses structural stoichiometry as a material reserve, not an energy conversion", () => {
    assert.equal(reserveReadiness(1, 0.16, 0.03, 1), 1);
    assert.equal(reserveReadiness(0.5, 0.08, 0.015, 1), 0.5);
    assert.equal(reserveReadiness(1, 0.08, 0.03, 1), 0.5);
    assert.equal(reserveReadiness(1, 0.16, 0.015, 1), 0.5);
  });

  it("requires enough internal material for the actual daughter-body share", () => {
    assert.equal(reserveCanBuild(0.34, 1, 0.16, 0.03, 1), true);
    assert.equal(reserveCanBuild(0.46, 1, 0.16, 0.03, 1), true);
    assert.equal(reserveCanBuild(0.46, 0.45, 0.16, 0.03, 1), false);
    assert.equal(reserveCanBuild(0.34, 1, 0.04, 0.03, 1), false);
  });
});
