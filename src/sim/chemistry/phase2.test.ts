import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ChemicalEnvironment } from "./environment.ts";
import { assimilate, type AssimilationInput } from "./metabolism.ts";
import { oxygenSolubility, phFromCo2, temperatureResponse } from "./rates.ts";
import { evaporateSolute } from "../physics/evaporation.ts";
import { World } from "../world.ts";

function at() {
  return { u: 0.5, v: 0.5, w: 0.7 };
}

function baseInput(over: Partial<AssimilationInput> = {}): AssimilationInput {
  return {
    photo: 0.8,
    scavenge: 0.15,
    filter: 0.1,
    hunt: 0.05,
    speed: 0.4,
    size: 0.4,
    armor: 0.16,
    life: 0.5,
    mutate: 0.3,
    school: 0.1,
    venom: 0.05,
    latch: 0.04,
    graze: 0.1,
    sip: 0.05,
    light: 0.62,
    zUm: 400,
    heightUm: 520,
    turbidity: 0.05,
    mineralFactor: 0.8,
    temperatureC: 20,
    medium: { oxygen: 0.72, co2: 0.3, doc: 0.24, nitrogen: 0.4, phosphorus: 0.3, solids: 0.18, pH: 7.6 },
    favored: false,
    dormant: false,
    weatherSnow: false,
    lightPower: 1,
    headcount: 40,
    latchers: 0,
    venoms: 0,
    toxinCost: 0,
    limitation: "multiplicative",
    ...over,
  };
}

describe("oxygen and carbon dioxide", () => {
  it("photosynthesis raises O₂ and lowers CO₂ while keeping carbon", () => {
    const env = new ChemicalEnvironment();
    const where = at();
    env.mark(1, 0.01, 0, 0);
    const o0 = env.oxygen.mean();
    const c0 = env.carbonDioxide.mean();
    const paid = env.commit({
      ...where,
      photo: 30,
      hetero: 0,
      maintenance: 0,
      dt: 1,
      volumeUl: 1,
      reduced: 0.01,
      reducedN: 0.002,
      reducedP: 0.0004,
      dormant: false,
    });
    assert.ok(paid.photo > 0);
    assert.ok(env.oxygen.mean() > o0);
    assert.ok(env.carbonDioxide.mean() < c0);
    const gap = env.audit(1, paid.reduced, paid.reducedN, paid.reducedP);
    assert.ok(Math.abs(gap.carbon) < 1e-6, `carbon gap ${gap.carbon}`);
    assert.ok(Math.abs(gap.oxygen) < 1e-6, `oxygen gap ${gap.oxygen}`);
  });

  it("respiration lowers O₂ and raises CO₂", () => {
    const env = new ChemicalEnvironment();
    const where = at();
    const o0 = env.oxygen.mean();
    const c0 = env.carbonDioxide.mean();
    env.commit({
      ...where,
      photo: 0,
      hetero: 0,
      maintenance: 80,
      dt: 1,
      volumeUl: 1,
      reduced: 0.05,
      reducedN: 0,
      reducedP: 0,
      dormant: false,
    });
    assert.ok(env.oxygen.mean() < o0);
    assert.ok(env.carbonDioxide.mean() > c0);
  });

  it("refuses photosynthetic growth without phosphorus", () => {
    const env = new ChemicalEnvironment();
    env.phosphate.scale(0);
    const paid = env.commit({
      ...at(),
      photo: 30,
      hetero: 0,
      maintenance: 0,
      dt: 1,
      volumeUl: 1,
      reduced: 0.01,
      reducedN: 0.01,
      reducedP: 0,
      dormant: false,
    });
    assert.equal(paid.photo, 0);
  });
});

describe("C/N/P stoichiometry", () => {
  it("keeps retained carbon, nitrogen and phosphorus at the structural ratio", () => {
    const photo = new ChemicalEnvironment();
    const p = photo.commit({ ...at(), photo: 30, hetero: 0, maintenance: 0, dt: 1, volumeUl: 1, reduced: 0, reducedN: 0, reducedP: 0, dormant: false });
    assert.ok(p.reduced > 0);
    assert.ok(Math.abs(p.reducedN / p.reduced - 0.16) < 1e-12);
    assert.ok(Math.abs(p.reducedP / p.reduced - 0.03) < 1e-12);

    const hetero = new ChemicalEnvironment();
    const h = hetero.commit({ ...at(), photo: 0, hetero: 30, maintenance: 0, dt: 1, volumeUl: 1, reduced: 0, reducedN: 0, reducedP: 0, dormant: false });
    assert.ok(h.reduced > 0);
    assert.ok(Math.abs(h.reducedN / h.reduced - 0.16) < 1e-12);
    assert.ok(Math.abs(h.reducedP / h.reduced - 0.03) < 1e-12);
  });
});

describe("nitrogen transformations", () => {
  it("conserves nitrogen when nitrification converts ammonium to nitrate", () => {
    const env = new ChemicalEnvironment();
    const before = env.ammonium.mean() + env.nitrate.mean();
    env.nitrify(30, 20, 1);
    const after = env.ammonium.mean() + env.nitrate.mean();
    assert.ok(env.ammonium.mean() < before);
    assert.ok(env.nitrate.mean() > 0.18);
    assert.ok(Math.abs(after - before) < 1e-12, `nitrogen drift ${after - before}`);
  });
});

describe("diffusion and gas laws", () => {
  it("smooths a DOC peak", () => {
    const env = new ChemicalEnvironment();
    env.doc.values[20] = 6;
    const before = env.doc.values[20] ?? 0;
    env.diffuse(1.5, 30, 0);
    assert.ok((env.doc.values[20] ?? 0) < before);
  });

  it("holds less oxygen in warm salty water", () => {
    assert.ok(oxygenSolubility(30, 0.4) < oxygenSolubility(10, 0));
  });

  it("derives pH from CO₂ on a real log scale", () => {
    const fresh = phFromCo2(0.3, 1);
    const rich = phFromCo2(0.9, 1);
    assert.ok(Math.abs(fresh - 7.6) < 1e-6);
    assert.ok(rich < fresh);
    assert.ok(fresh > 6 && fresh < 9);
  });
});

describe("physiology", () => {
  it("speeds metabolism as temperature rises", () => {
    const cold = assimilate(baseInput({ temperatureC: 8 }), 1, 30);
    const warm = assimilate(baseInput({ temperatureC: 26 }), 1, 30);
    assert.ok(temperatureResponse(26) > temperatureResponse(8));
    assert.ok(warm.photosynthesis > cold.photosynthesis);
  });

  it("cuts aerobic heterotrophy when oxygen is gone", () => {
    const air = assimilate(baseInput(), 1, 30);
    const thin = assimilate(
      baseInput({ medium: { oxygen: 0, co2: 0.3, doc: 0.24, nitrogen: 0.4, phosphorus: 0.3, solids: 0.18, pH: 7.6 } }),
      1,
      30,
    );
    assert.ok(thin.heterotrophy < air.heterotrophy * 0.2);
    assert.ok(thin.state.oxygenStress > 0.5);
  });

  it("slows a cell in brine", () => {
    const fresh = assimilate(baseInput(), 1, 30);
    const brine = assimilate(
      baseInput({ medium: { oxygen: 0.72, co2: 0.3, doc: 0.24, nitrogen: 0.4, phosphorus: 0.3, solids: 0.9, pH: 7.6 } }),
      1,
      30,
    );
    assert.ok(brine.state.osmoticStress > fresh.state.osmoticStress);
    assert.ok(brine.photosynthesis < fresh.photosynthesis);
  });

  it("stops photosynthetic energy when nitrogen is missing", () => {
    const starved = assimilate(
      baseInput({
        favored: false,
        medium: { oxygen: 0.72, co2: 0.3, doc: 0.24, nitrogen: 0, phosphorus: 0.3, solids: 0.18, pH: 7.6 },
      }),
      1,
      30,
    );
    assert.equal(starved.photosynthesis, 0);
    assert.ok(starved.state.nutrientStress > 0.9);
  });
});

describe("evaporation", () => {
  it("shrinks volume and raises concentration", () => {
    const step = evaporateSolute(0.6, 0.12, 0.05);
    assert.ok(step.volumeUl < 0.6);
    assert.ok(step.concentration > 0.2);
    assert.equal(step.soluteMass, 0.12);
  });
});

describe("matter ledger reset", () => {
  it("resets all C/N/P flux books when a new conservation window starts", () => {
    const env = new ChemicalEnvironment();
    env.mark(1, 0, 0, 0);
    env.bury(0.01, 0.02, 0.03);
    env.mark(1, 0.01, 0.02, 0.03);
    const gap = env.audit(1, 0.01, 0.02, 0.03);
    assert.ok(Math.abs(gap.carbon) < 1e-12);
    assert.ok(Math.abs(gap.nitrogen) < 1e-12);
    assert.ok(Math.abs(gap.phosphorus) < 1e-12);
  });
});

describe("closed world", () => {
  it("keeps carbon when nothing crosses the boundary", () => {
    const world = new World(3);
    world.setMode("laboratory");
    for (let i = 0; i < 20; i++) world.step(1 / 30);
    const stores = {
      c: world.orgs.reduce((s, o) => s + (o.dead ? 0 : o.structuralC + o.reduced), 0) + world.spores.reduce((s, sp) => s + (sp.carbon || 0), 0),
      n: world.orgs.reduce((s, o) => s + (o.dead ? 0 : o.structuralN + o.reducedN), 0) + world.spores.reduce((s, sp) => s + (sp.n || 0), 0),
      p: world.orgs.reduce((s, o) => s + (o.dead ? 0 : o.structuralP + o.reducedP), 0) + world.spores.reduce((s, sp) => s + (sp.p || 0), 0),
    };
    const gap = world.chemicals.audit(world.droplet.volumeUl, stores.c, stores.n, stores.p);
    assert.ok(Math.abs(gap.carbon) < 5e-3, `carbon ${gap.carbon}`);
    assert.ok(Math.abs(gap.nitrogen) < 5e-3, `nitrogen ${gap.nitrogen}`);
    assert.ok(Math.abs(gap.phosphorus) < 5e-3, `phosphorus ${gap.phosphorus}`);
    assert.equal(world.simulationAssist, false);
    assert.equal(world.exchange, "closed");
  });

  it("continues from the same seed", () => {
    const a = new World(11);
    const b = new World(11);
    for (let i = 0; i < 8; i++) {
      a.step(1 / 30);
      b.step(1 / 30);
    }
    assert.equal(a.chemicals.oxygen.mean(), b.chemicals.oxygen.mean());
    assert.equal(a.orgs.length, b.orgs.length);
    assert.equal(a.rng.state, b.rng.state);
  });

  it("loads an older save without chemical grids", () => {
    const world = new World(4);
    const raw = world.capture();
    const legacy = { ...raw, v: 2, chem: undefined };
    const next = new World(1);
    assert.equal(next.applyCapture(JSON.stringify(legacy)), true);
    assert.ok(next.chemicals.oxygen.mean() > 0);
    assert.ok(next.snapshot().medium.pH > 6);
  });
});
