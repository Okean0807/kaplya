import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { biomassPg } from "./biomass.ts";
import { brownianSigmaWorld, stokesEinsteinUm2PerSec } from "./brownian.ts";
import { geometryFromRadiusScale, geometryFromVolumeUl } from "./droplet.ts";
import { evaporateSolute, EvaporationModel } from "./evaporation.ts";
import { ScalarField } from "./diffusion.ts";
import { settlingVelocityUmPerSec } from "./sediment.ts";
import { legacyTempFromC, temperatureCFromLegacy } from "./units.ts";
import { mobilityFactor, waterViscosity } from "./viscosity.ts";
import { World, genomeDistance } from "../world.ts";

function fingerprint(world: World) {
  let s = world.rng.state;
  s += world.droplet.volumeUl;
  s += world.salt;
  for (const o of world.orgs) s += o.x + o.y * 0.01 + o.z * 0.001 + o.energy;
  return s;
}

describe("droplet geometry", () => {
  it("grows volume with the cube of the radius scale", () => {
    const a = geometryFromRadiusScale(1);
    const b = geometryFromRadiusScale(2);
    assert.ok(Math.abs(b.volumeUl / a.volumeUl - 8) < 1e-6);
    assert.ok(Math.abs(b.footprintRadiusUm / a.footprintRadiusUm - 2) < 1e-6);
    assert.ok(b.surfaceAreaUm2 > a.surfaceAreaUm2 * 3);
    const back = geometryFromVolumeUl(a.volumeUl);
    assert.ok(Math.abs(back.radiusScale - 1) < 1e-6);
  });
});

describe("temperature and viscosity", () => {
  it("maps 20 °C to the legacy factor of 1", () => {
    assert.equal(temperatureCFromLegacy(1), 20);
    assert.ok(Math.abs(legacyTempFromC(20) - 1) < 1e-9);
  });

  it("cold water is more viscous and slows diffusion", () => {
    const cold = waterViscosity(5, 0);
    const mild = waterViscosity(20, 0);
    const hot = waterViscosity(30, 0);
    assert.ok(cold > mild);
    assert.ok(mild > hot);
    assert.ok(mobilityFactor(5, 0) < mobilityFactor(30, 0));
    const dCold = stokesEinsteinUm2PerSec(5, cold, 4);
    const dHot = stokesEinsteinUm2PerSec(30, hot, 4);
    assert.ok(dHot > dCold);
  });
});

describe("brownian motion", () => {
  it("is stronger for smaller particles", () => {
    const eta = waterViscosity(20, 0);
    const small = stokesEinsteinUm2PerSec(20, eta, 1);
    const large = stokesEinsteinUm2PerSec(20, eta, 4);
    assert.ok(small > large * 3);
    assert.ok(brownianSigmaWorld(20, eta, 1, 1) > brownianSigmaWorld(20, eta, 8, 1));
  });
});

describe("diffusion conservation", () => {
  it("conserves a closed scalar field on multiple grid sizes", () => {
    for (const n of [3, 10, 20]) {
      const field = new ScalarField(n, n, n, 0, 5000);
      for (let i = 0; i < field.values.length; i++) field.values[i] = (i % 17) * 0.013;
      const before = field.values.reduce((sum, value) => sum + value, 0);
      field.diffuse(2.5, 20);
      const after = field.values.reduce((sum, value) => sum + value, 0);
      assert.ok(Math.abs(after - before) < 1e-11, `grid ${n} drift ${after - before}`);
      assert.ok(Array.from(field.values).every(Number.isFinite));
    }
  });
});

describe("diffusion", () => {
  it("smooths a sharp peak", () => {
    const field = new ScalarField(8, 8, 1, 0, 5000);
    field.values[8 * 3 + 3] = 8;
    const before = field.values[8 * 3 + 3] ?? 0;
    field.diffuse(2, 20);
    const after = field.values[8 * 3 + 3] ?? 0;
    const neighbor = field.values[8 * 3 + 4] ?? 0;
    assert.ok(after < before);
    assert.ok(neighbor > 0);
  });
});

describe("evaporation", () => {
  it("shrinks the drop and concentrates a conserved solute", () => {
    const model = new EvaporationModel();
    const mild = model.lossUlPerSec({
      temperatureC: 20,
      humidity: 0.8,
      surfaceAreaUm2: 2e6,
      volumeUl: 0.6,
    });
    const dry = model.lossUlPerSec({
      temperatureC: 32,
      humidity: 0.3,
      surfaceAreaUm2: 2e6,
      volumeUl: 0.6,
    });
    assert.ok(dry > mild);
    const step = evaporateSolute(0.6, 0.6 * 0.2, dry);
    assert.ok(step.volumeUl < 0.6);
    assert.ok(step.concentration > 0.2);
    assert.equal(step.soluteMass, 0.12);
  });
});

describe("settling", () => {
  it("sinks dense particles faster than light ones", () => {
    const eta = waterViscosity(20, 0);
    const dense = settlingVelocityUmPerSec(6, 1200, eta);
    const light = settlingVelocityUmPerSec(6, 1010, eta);
    const tiny = settlingVelocityUmPerSec(1, 1200, eta);
    assert.ok(dense > light);
    assert.ok(dense > tiny);
  });
});

describe("biomass", () => {
  it("scales with the cube of radius", () => {
    assert.ok(Math.abs(biomassPg(10) / biomassPg(5) - 8) < 1e-6);
  });
});

describe("deterministic world", () => {
  it("repeats from the same seed", () => {
    const a = new World(42);
    const b = new World(42);
    for (let i = 0; i < 25; i++) {
      a.step(1 / 30);
      b.step(1 / 30);
    }
    assert.equal(fingerprint(a), fingerprint(b));
    assert.equal(a.orgs.length, b.orgs.length);
    const c = new World(99);
    for (let i = 0; i < 25; i++) c.step(1 / 30);
    assert.notEqual(fingerprint(a), fingerprint(c));
  });

  it("continues identically after save and load", () => {
    const origin = new World(7);
    for (let i = 0; i < 12; i++) origin.step(1 / 30);
    const raw = JSON.stringify(origin.capture());
    const a = new World(1);
    const b = new World(2);
    assert.equal(a.applyCapture(raw), true);
    assert.equal(b.applyCapture(raw), true);
    a.step(1 / 30);
    b.step(1 / 30);
    assert.equal(fingerprint(a), fingerprint(b));
    assert.equal(a.rng.state, b.rng.state);
  });

  it("does not treat hue as a gene", () => {
    const world = new World(1);
    const [one] = world.orgs;
    assert.ok(one);
    const twin = { ...one, hue: (one.hue + 140) % 360 };
    assert.equal(genomeDistance(one, twin), 0);
    assert.notEqual(one.hue, twin.hue);
  });
});
