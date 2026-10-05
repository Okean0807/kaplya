import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { coffeeRing, pureWater, saltSolution } from "../physics/experiment.ts";
import { World } from "../world.ts";
import { experimentHash } from "./runner.ts";
import { headlineExperiment } from "./presets.ts";
import { ENGINE } from "./model.ts";
import {
  benchParticles,
  benchWorld,
  compareGroups,
  dashboard,
  ExperimentRunner,
  fromJSON,
  localSensitivity,
  parameterSweep,
  runToEnd,
  shortWorld,
  toCSV,
  toJSON,
} from "./runner.ts";
import { histogram, summarize } from "./stats.ts";

describe("experiment identity", () => {
  it("hashes the same protocol the same way and rejects a foreign engine", () => {
    const def = headlineExperiment();
    assert.equal(def.parameters["droplet.volumeUl"], 5);
    assert.equal(def.parameters["atmosphere.temperatureC"], 20);
    assert.equal(def.parameters["atmosphere.relativeHumidity"], 0.6);
    assert.equal(def.parameters["population.bacteria"], 1000);
    assert.equal(def.replicates, 10);
    assert.equal(def.duration, 48);
    assert.ok(Math.abs(def.sampleInterval - 1 / 3) < 1e-9);
    assert.deepEqual(def.measurements, ["volume", "oxygen", "pH", "biomass", "population"]);
    assert.equal(experimentHash(def), experimentHash(headlineExperiment()));
    const result = runToEnd({ ...headlineExperiment(), engine: "physics", physics: "evaporation", duration: 2, replicates: 2, sampleInterval: 0.5 });
    const raw = toJSON(result);
    assert.ok(toCSV(result).startsWith("time,"));
    const back = fromJSON(raw);
    assert.equal(back.ok, true);
    const bad = fromJSON(raw.replaceAll(`"${ENGINE}"`, '"kaplya-6"'));
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.equal(bad.code, "INCOMPATIBLE");
  });

  it("refuses to change a parameter after the run has started", () => {
    const runner = new ExperimentRunner();
    runner.definition = shortWorld({ id: "lock", parameters: { "atmosphere.temperatureC": 20 }, replicates: 1, duration: 1 });
    const world = new World(4);
    assert.equal(runner.start(world).ok, true);
    const denied = runner.setParameter("atmosphere.temperatureC", 30);
    assert.equal(denied.ok, false);
    runner.stop();
  });
});

describe("determinism", () => {
  it("repeats a world experiment exactly and lets a new seed diverge", () => {
    const def = shortWorld({
      id: "det",
      seed: 11,
      replicates: 1,
      duration: 0.4,
      timestep: 0.1,
      sampleInterval: 0.2,
      checkpointEvery: 0.2,
      parameters: { "atmosphere.temperatureC": 22, "light.intensity": 1 },
    });
    const a = runToEnd(def);
    const b = runToEnd(def);
    assert.equal(a.resultHash, b.resultHash);
    assert.equal(a.replicates[0]?.stateHash, b.replicates[0]?.stateHash);
    assert.deepEqual(a.replicates[0]?.series, b.replicates[0]?.series);
    const other = runToEnd({ ...def, seed: 12 });
    assert.notEqual(a.replicates[0]?.stateHash, other.replicates[0]?.stateHash);
  });

  it("keeps a checkpoint and the rest of the path", () => {
    const def = shortWorld({
      id: "cp",
      seed: 9,
      replicates: 1,
      duration: 0.5,
      timestep: 0.1,
      sampleInterval: 0.5,
      checkpointEvery: 0,
      parameters: { "atmosphere.temperatureC": 18 },
    });
    const runner = new ExperimentRunner();
    runner.definition = def;
    const world = new World(1);
    runner.start(world);
    runner.advance(world, 2);
    const cp = runner.checkpoint();
    assert.ok(cp);
    runner.advance(world, 2);
    const oxygen = world.snapshot().medium.oxygen;
    const rng = world.rng.state;
    const count = world.snapshot().counts.total;
    const copy = new ExperimentRunner();
    copy.definition = def;
    const restored = new World(1);
    assert.equal(copy.restore(cp!, restored), true);
    copy.resume();
    copy.advance(restored, 2);
    assert.equal(restored.rng.state, rng);
    assert.equal(restored.snapshot().counts.total, count);
    assert.equal(restored.snapshot().medium.oxygen, oxygen);
  });

  it("gives brownian walks a spread and evaporation a single curve", () => {
    const brown = (seed: number) =>
      runToEnd({
        ...shortWorld({ id: "br", parameters: { "atmosphere.temperatureC": 25 }, replicates: 1, duration: 4, timestep: 0.2, sampleInterval: 0.4 }),
        engine: "physics",
        physics: "brownian",
        seed,
        measurements: ["flow"],
      });
    const hot = brown(3);
    const coldSeed = brown(4);
    assert.notDeepEqual(hot.replicates[0]?.series[0]?.points, coldSeed.replicates[0]?.series[0]?.points);
    const dry = runToEnd({
      ...shortWorld({ id: "ev", parameters: { "atmosphere.relativeHumidity": 0.2, "atmosphere.temperatureC": 20 }, replicates: 2, duration: 4, sampleInterval: 1 }),
      engine: "physics",
      physics: "evaporation",
      measurements: ["volume"],
    });
    assert.deepEqual(dry.replicates[0]?.series, dry.replicates[1]?.series);
    const stats = summarize(dry.replicates.map((rep) => rep.final.volume ?? 0));
    assert.equal(stats.variance, 0);
    assert.ok(histogram([1, 1, 2, 3], 2).length >= 1);
  });
});

describe("laboratory physics and life", () => {
  it("loses water in dry air, keeps it when the air is saturated, and thickens salt", () => {
    const wet = pureWater(40, 0.2, 1, 20);
    const dry = pureWater(40, 0.2, 0.2, 20);
    assert.ok(dry.volume < wet.volume);
    assert.ok(Math.abs(wet.gap) < 1e-6);
    const salt = saltSolution(30, 0.2);
    assert.ok(salt.concentration > salt.start);
    assert.ok(salt.saltyLoss < salt.humidLoss);
    const ring = coffeeRing(20, 0.05);
    assert.ok(ring.mean1 > ring.mean0);
  });

  it("overrides temperature without opening the pond, and keeps carbon and water", () => {
    const world = new World(6);
    world.setMode("laboratory");
    world.setProtocolLock(true);
    world.applyLabControls({ temperatureC: 28, humidity: 0.3, evaporate: true, evapBoost: 6, orbit: false });
    assert.equal(world.mode, "laboratory");
    assert.ok(Math.abs(world.temperatureC - 28) < 0.2);
    const before = world.snapshot().counts.total;
    for (let i = 0; i < 8; i++) world.step(0.1);
    const books = world.conservation();
    assert.ok(Math.abs(books.carbon.residual) < 5e-3);
    assert.ok(Math.abs(books.water.residual) < 1e-3);
    assert.ok(world.snapshot().physics.lossUlPerSec > 0);
    assert.equal(world.numerics().length, 0);
    assert.ok(world.snapshot().counts.total <= before + 40);
    assert.equal(world.exchange, "closed");
  });

  it("places a declared population and does not invent phages", () => {
    const result = runToEnd(
      shortWorld({
        id: "pop",
        seed: 21,
        replicates: 1,
        duration: 0.3,
        timestep: 0.1,
        sampleInterval: 0.3,
        parameters: {
          "population.bacteria": 12,
          "setup.replace": 1,
          "setup.isolate": 1,
          "phage.count": 0,
          "atmosphere.temperatureC": 20,
        },
        measurements: ["population", "phages", "biomass", "carbonGap"],
      }),
    );
    const start = result.replicates[0]?.series.find((row) => row.measurementId === "population")?.points[0]?.value;
    assert.equal(start, 12);
    const phages = result.replicates[0]?.series.find((row) => row.measurementId === "phages")?.points[0]?.value;
    assert.equal(phages, 0);
    assert.ok(Math.abs(result.replicates[0]?.final.carbonGap ?? 1) < 5e-3);
  });

  it("dries, then accepts water as an intervention", () => {
    const result = runToEnd(
      shortWorld({
        id: "dry",
        seed: 15,
        replicates: 1,
        duration: 1.2,
        timestep: 0.1,
        sampleInterval: 0.3,
        parameters: {
          "atmosphere.relativeHumidity": 0.15,
          "droplet.evaporate": 1,
          "droplet.evapBoost": 8,
          "atmosphere.temperatureC": 26,
        },
        interventions: [
          { time: 0, type: "REMOVE_WATER", parameters: {} },
          { time: 0.6, type: "ADD_WATER", parameters: { fraction: 0.5 } },
        ],
        measurements: ["volume", "waterGap"],
      }),
    );
    const volume = result.replicates[0]?.series.find((row) => row.measurementId === "volume")?.points.map((p) => p.value) ?? [];
    assert.ok(volume.length >= 3);
    assert.ok((volume[1] ?? 1) < (volume[0] ?? 0));
    assert.ok((volume[volume.length - 1] ?? 0) > (volume[1] ?? 1));
    assert.ok(result.replicates[0]?.events.some((event) => event.type === "REHYDRATION" || event.type === "INTERVENTION"));
    assert.ok(Math.abs(result.replicates[0]?.final.waterGap ?? 1) < 1e-2);
  });
});

describe("sweeps and sensitivity", () => {
  it("sweeps humidity and reports a local slope", () => {
    const base = {
      ...shortWorld({ id: "sw", parameters: { "atmosphere.relativeHumidity": 0.5, "atmosphere.temperatureC": 20 }, replicates: 1, duration: 2, sampleInterval: 1 }),
      engine: "physics" as const,
      physics: "evaporation" as const,
      measurements: ["volume", "evaporation"],
    };
    const sweep = parameterSweep(base, { parameterId: "atmosphere.relativeHumidity", values: [0.2, 0.8], replicates: 2 });
    assert.equal(sweep.ok, true);
    assert.equal(sweep.results.length, 2);
    const dry = sweep.results[0]?.aggregate.volume?.mean ?? 0;
    const wet = sweep.results[1]?.aggregate.volume?.mean ?? 0;
    assert.ok(dry < wet);
    const slope = localSensitivity("atmosphere.relativeHumidity", { "atmosphere.relativeHumidity": 0.4, "atmosphere.temperatureC": 20 }, 0.05);
    assert.ok(!("error" in slope));
    if (!("error" in slope)) assert.ok(slope.outputChange < 0);
    const tooBig = parameterSweep(base, { parameterId: "atmosphere.temperatureC", values: [10, 15, 20, 25, 30, 35], replicates: 5 });
    assert.equal(tooBig.ok, false);
    const control = sweep.results[1]!;
    const treatment = sweep.results[0]!;
    const compared = compareGroups(control, treatment, "volume");
    assert.ok(compared.effect < 0);
  });
});

describe("bench", () => {
  it("steps the pond and a particle batch without hanging", () => {
    const pond = benchWorld(40);
    assert.ok(pond.ms < 8000);
    const parts = benchParticles([100, 1000, 5000]);
    assert.ok((parts[2]?.ms ?? 1e9) < 2000);
    const runner = new ExperimentRunner();
    runner.selectPreset("evaporation");
    const view = dashboard(runner, null);
    assert.equal(view.name.includes("Влажность"), true);
    assert.ok(view.presets.length >= 10);
  });
});
