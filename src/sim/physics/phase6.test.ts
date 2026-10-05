import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { geometryFromRadiusScale, geometryFromVolumeUl, CONTACT_ANGLE } from "./droplet.ts";
import { EvaporationModel } from "./evaporation.ts";
import { coffeeRing, dryThenWet, particleSort, pureWater, saltSolution, temperatureGradient } from "./experiment.ts";
import { fluidDensityKgM3 } from "./sediment.ts";
import {
  advectOutward,
  depositionChance,
  dropletPhase,
  livingAngle,
  resuspensionRate,
  slopeDrift,
  substrateOf,
  surfaceTension,
  waterGap,
} from "./surface.ts";
import { World } from "../world.ts";

describe("geometry", () => {
  it("keeps volume when the contact angle changes the footprint", () => {
    const volume = geometryFromRadiusScale(1).volumeUl;
    const flat = geometryFromVolumeUl(volume, (40 * Math.PI) / 180);
    const tall = geometryFromVolumeUl(volume, (110 * Math.PI) / 180);
    assert.ok(Math.abs(flat.volumeUl - volume) / volume < 1e-6);
    assert.ok(Math.abs(tall.volumeUl - volume) / volume < 1e-6);
    assert.ok(flat.footprintRadiusUm > tall.footprintRadiusUm);
    assert.ok(tall.heightUm > flat.heightUm);
    assert.ok(flat.baseAreaUm2 > tall.baseAreaUm2);
    assert.ok(flat.surfaceAreaUm2 !== tall.surfaceAreaUm2);
    assert.ok(Math.abs(geometryFromRadiusScale(1).contactAngle - CONTACT_ANGLE) < 1e-9);
  });
});

describe("evaporation", () => {
  it("follows heat, humidity, area and salt, and stops in saturated air", () => {
    const model = new EvaporationModel();
    const base = {
      temperatureC: 20,
      humidity: 0.4,
      surfaceAreaUm2: 2e6,
      volumeUl: 0.5,
    };
    const warm = model.lossUlPerSec({ ...base, temperatureC: 32 });
    const cool = model.lossUlPerSec(base);
    const wet = model.lossUlPerSec({ ...base, humidity: 0.95 });
    const wide = model.lossUlPerSec({ ...base, surfaceAreaUm2: 4e6 });
    const salty = model.lossUlPerSec({ ...base, solute: 0.8 });
    const wind = model.lossUlPerSec({ ...base, airflow: 1 });
    const still = model.lossUlPerSec({ ...base, humidity: 1 });
    assert.ok(warm > cool);
    assert.ok(cool > wet);
    assert.ok(wide > cool);
    assert.ok(salty < cool);
    assert.ok(wind > cool);
    assert.equal(still, 0);
  });

  it("cools the surface and does not invent water", () => {
    const dry = pureWater(40, 0.2, 0.2, 26);
    const humid = pureWater(40, 0.2, 0.95, 26);
    assert.ok(dry.volume < humid.volume);
    assert.ok(dry.surface < 26);
    assert.ok(dry.surface > 0);
    assert.ok(dry.bulk > 0);
    assert.ok(Math.abs(dry.gap) < 1e-6);
    assert.ok(Math.abs(humid.gap) < 1e-6);
  });
});

describe("solutes and particles", () => {
  it("concentrates salt without making more of it, and salt slows drying", () => {
    const salt = saltSolution(30, 0.25);
    assert.ok(salt.concentration > salt.start);
    assert.ok(salt.saltyLoss < salt.humidLoss);
    const mass = salt.concentration * salt.volume;
    const startMass = salt.start * geometryFromRadiusScale(1).volumeUl;
    assert.ok(Math.abs(mass - startMass) / startMass < 1e-6);
  });

  it("lets a light cell rise in brine and a dense one sink", () => {
    const sort = particleSort();
    assert.ok(sort.sinks > 0);
    assert.ok(sort.floats < 0);
    assert.ok(sort.sinks > sort.small);
    assert.ok(fluidDensityKgM3(0.8, 0, 0) > fluidDensityKgM3(0, 0, 0));
  });

  it("carries particles outward and never in one jump", () => {
    const ring = coffeeRing(60, 0.05);
    assert.ok(ring.mean1 > ring.mean0 + 4);
    assert.ok(ring.bins[3]! + ring.bins[2]! > 0);
    assert.ok(ring.maxStep <= 9 * ring.dt + 1e-9);
    assert.ok(ring.stuck > ring.mid);
    const hop = advectOutward(10, 0, 0, 0, 100, 0.05);
    assert.ok(Math.hypot(hop.x - 10, hop.y) <= 9 * 0.05 + 1e-9);
  });
});

describe("surface forces", () => {
  it("sends Marangoni flow toward higher tension and nowhere on a flat film", () => {
    const g = temperatureGradient();
    assert.ok(g.cold > g.hot);
    assert.ok(g.towardCold > 0);
    assert.equal(g.flat, 0);
    assert.ok(surfaceTension(20, 0.2, 0) > surfaceTension(20, 0.2, 0.4));
    const level = slopeDrift(0, 0, 1);
    const tilt = slopeDrift(0.2, 0, 1);
    assert.equal(level.x, 0);
    assert.ok(tilt.x > 0);
  });

  it("sticks at the rim and lets shear lift a weak hold", () => {
    const rim = depositionChance({ radial: 0.92, heightFrac: 0.05, speed: 1, adhesion: 0.7, eps: 0.03, shear: 1 });
    const water = depositionChance({ radial: 0.2, heightFrac: 0.8, speed: 1, adhesion: 0.7, eps: 0, shear: 0 });
    assert.ok(rim > 0.2);
    assert.equal(water, 0);
    assert.ok(resuspensionRate(40, 0.2) > resuspensionRate(40, 0.8));
    const glass = substrateOf("glass").contactAngle;
    const film = livingAngle(glass, 0.08);
    assert.ok(film < glass);
    assert.equal(livingAngle(glass, 0), glass);
  });
});

describe("drying and rehydration", () => {
  it("walks from liquid water to a dry film and then thins the brine", () => {
    const run = dryThenWet();
    assert.equal(run.sawFilm, true);
    assert.equal(run.sawDry, true);
    assert.equal(run.dryPhase, "dry");
    assert.ok(run.dryConc > run.wetConc * 2);
    assert.equal(run.wetPhase, "rehydrating");
    assert.equal(dropletPhase(1, 0), "liquid");
    assert.equal(dropletPhase(0.5, -0.01), "thin_film");
  });
});

describe("the drop dries and drinks", () => {
  it("loses water, cools, concentrates, and balances the books", () => {
    const world = new World(4);
    world.setMode("laboratory");
    world.beginDrying();
    const volume = world.droplet.volumeUl;
    const salt = world.chemicals.dissolvedSolids.mean();
    const skin = world.snapshot().physics.surfaceC;
    for (let i = 0; i < 24; i++) world.step(0.3);
    assert.ok(world.droplet.volumeUl < volume * 0.92);
    assert.ok(world.chemicals.dissolvedSolids.mean() > salt);
    assert.ok(world.snapshot().physics.surfaceC < skin);
    assert.ok(world.snapshot().physics.surfaceC > 0);
    assert.ok(Math.abs(world.waterAudit()) < 1e-3, `water ${world.waterAudit()}`);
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
    const gap = world.chemicals.audit(world.droplet.volumeUl, c, n, p);
    assert.ok(Math.abs(gap.carbon) < 5e-3, `carbon ${gap.carbon}`);
    const phase = world.snapshot().physics.phase;
    assert.ok(phase === "concentrating" || phase === "thin_film" || phase === "near_dry" || phase === "dry");
  });

  it("dilutes on a pour and does not wake a poisoned cyst", () => {
    const world = new World(5);
    world.setMode("laboratory");
    world.beginDrying();
    for (let i = 0; i < 10; i++) world.step(0.3);
    const sleeper = world.orgs.find((o) => !o.dead);
    assert.ok(sleeper);
    sleeper.dormant = true;
    sleeper.physio = "dormant";
    sleeper.energy = 5;
    sleeper.toxinStress = 0.95;
    const salty = world.chemicals.dissolvedSolids.mean();
    const volume = world.droplet.volumeUl;
    world.pourFresh(0.6);
    assert.ok(world.droplet.volumeUl > volume);
    assert.ok(world.chemicals.dissolvedSolids.mean() < salty);
    for (let i = 0; i < 6; i++) world.step(0.1);
    assert.equal(sleeper.dormant, true);
    assert.ok(sleeper.energy < 12);
    assert.equal(world.snapshot().physics.drying, false);
  });

  it("repeats a drying run and still opens an old save", () => {
    const a = new World(8);
    const b = new World(8);
    a.beginDrying();
    b.beginDrying();
    a.nudge("tilt");
    b.nudge("tilt");
    for (let i = 0; i < 6; i++) {
      a.step(0.2);
      b.step(0.2);
    }
    assert.equal(a.droplet.volumeUl, b.droplet.volumeUl);
    assert.equal(a.snapshot().physics.surfaceC, b.snapshot().physics.surfaceC);
    assert.equal(a.orgs.length, b.orgs.length);
    const raw = a.capture() as { substrate?: string; contactAngle?: number; dryLock?: boolean };
    delete raw.substrate;
    delete raw.contactAngle;
    delete raw.dryLock;
    const next = new World(1);
    assert.equal(next.applyCapture(JSON.stringify(raw)), true);
    assert.equal(next.snapshot().physics.substrate, "glass");
    assert.ok(Math.abs(next.waterAudit()) < 1e-6);
  });
});

describe("ledger", () => {
  it("closes when input, vapour and overflow are booked", () => {
    const gap = waterGap({ initial: 1, input: 0.4, evaporated: 0.25, overflow: 0.05 }, 1.1);
    assert.ok(Math.abs(gap) < 1e-12);
  });
});
