import { CX, CY, PRESETS, World } from "../world.ts";
import { speciesByName } from "../world/species21.ts";
import { substanceOf } from "../chemistry/substances.ts";
import type { DisturbanceKind } from "../ecology/disturbance.ts";
import type { LabControls } from "./controls.ts";
import { hashValue } from "./hash.ts";
import { eventsFromJournal, measurementOf, readWorld, SeriesBuffer, type LabReading } from "./measure.ts";
import {
  ENGINE,
  MODEL_VERSION,
  SCHEMA_VERSION,
  parameterOf,
  type ExperimentDefinition,
  type ExperimentIntervention,
  type ExperimentResult,
  type InitialState,
  type ReplicateResult,
  type ScientificWarning,
  type SimulationCheckpoint,
  type SimulationEvent,
  type SummaryStats,
  type TimeSeries,
} from "./model.ts";
import { runPhysics } from "./physics-run.ts";
import { allPresets, headlineExperiment, presetById, presetList } from "./presets.ts";
import { confidenceInterval, effectSize, summarize } from "./stats.ts";

export type RunStatus = "idle" | "running" | "paused" | "done" | "error";

const MAX_SWEEP = 24;
const CARBON_TOL = 5e-3;
const WATER_TOL = 1e-3;

export function validate(def: ExperimentDefinition): ScientificWarning[] {
  const warnings: ScientificWarning[] = [];
  if (!def.id || !def.name) warnings.push({ code: "NUMERICAL_ERROR", text: "У эксперимента нет имени." });
  if (!(def.duration > 0) || !(def.timestep > 0) || def.timestep > def.duration) {
    warnings.push({ code: "UNSTABLE_TIMESTEP", text: "Шаг или длительность заданы неверно." });
  }
  if (def.timestep > 0.2) warnings.push({ code: "UNSTABLE_TIMESTEP", text: "Шаг больше 0.2 с. Капля может разъехаться." });
  if (def.replicates < 1 || def.replicates > 30) warnings.push({ code: "NUMERICAL_ERROR", text: "Повторов должно быть от 1 до 30." });
  if (def.sampleInterval <= 0) warnings.push({ code: "NUMERICAL_ERROR", text: "Интервал измерений должен быть больше нуля." });
  for (const id of Object.keys(def.parameters)) {
    const spec = parameterOf(id);
    const value = def.parameters[id];
    if (!spec || typeof value !== "number" || value < spec.min || value > spec.max) {
      warnings.push({ code: "NUMERICAL_ERROR", text: `Параметр ${id} вне реестра или вне диапазона.` });
    }
  }
  for (const id of def.measurements) {
    if (!measurementOf(id)) warnings.push({ code: "NUMERICAL_ERROR", text: `Неизвестное измерение ${id}.` });
  }
  const bacteria = def.parameters["population.bacteria"] ?? 0;
  if (bacteria > 520) {
    warnings.push({
      code: "POPULATION_CAP",
      text: "Бактерий больше обычного потолка 520. Они поместятся, но среде будет тесно, и рождения упрутся в запрошенное число.",
    });
  }
  return warnings;
}

export function initialStateOf(def: ExperimentDefinition): InitialState {
  const p = def.parameters;
  const pick = (id: string) => (id in p ? (p[id] ?? 0) : (parameterOf(id)?.defaultValue ?? 0));
  const replace = pick("setup.replace") === 1;
  const populations = replace
    ? [
        { preset: "scavenger", count: pick("population.bacteria") },
        { preset: "algae", count: pick("population.algae") },
        { preset: "hunter", count: pick("population.predator") },
        { preset: "sip", count: pick("population.sip") },
        { preset: "ambush", count: pick("population.ambush") },
        { preset: "parasite", count: pick("population.parasite") },
        { preset: "grazer", count: pick("population.grazer") },
        { preset: "archaeon", count: pick("population.archaea") },
        { preset: "yeast", count: pick("population.yeast") },
      ].filter((row) => row.count > 0)
    : [{ preset: "genesis", count: 0 }];
  return {
    droplet: {
      volumeUl: pick("droplet.volumeUl"),
      temperatureC: pick("atmosphere.temperatureC"),
      contactAngleDeg: pick("droplet.contactAngleDeg"),
      humidity: pick("atmosphere.relativeHumidity"),
    },
    atmosphere: {
      temperatureC: pick("atmosphere.temperatureC"),
      relativeHumidity: pick("atmosphere.relativeHumidity"),
      airflow: pick("atmosphere.airflow"),
    },
    chemistry: {
      salt: pick("initial.salt"),
      organic: pick("initial.organic"),
      mineral: pick("initial.mineral"),
      oxygen: pick("initial.O2"),
      co2: pick("initial.CO2"),
      nitrogen: pick("nutrient.N"),
      phosphorus: pick("nutrient.P"),
    },
    populations,
    substrate: { id: "glass", incline: pick("droplet.incline") },
    phageCount: pick("phage.count"),
    mutation: pick("mutation.rate"),
    isolate: pick("setup.isolate") === 1,
    replace,
  };
}

export function controlsFrom(def: ExperimentDefinition): LabControls {
  const p = def.parameters;
  const c: LabControls = { orbit: false, book: true };
  const has = (id: string) => id in p;
  if (has("atmosphere.temperatureC")) c.temperatureC = p["atmosphere.temperatureC"];
  if (has("atmosphere.relativeHumidity")) c.humidity = p["atmosphere.relativeHumidity"];
  if (has("atmosphere.airflow")) c.airflow = p["atmosphere.airflow"];
  if (has("light.intensity")) c.light = p["light.intensity"];
  if (has("mutation.rate")) c.mutation = p["mutation.rate"];
  if (has("droplet.volumeUl")) c.volumeUl = p["droplet.volumeUl"];
  if (has("droplet.contactAngleDeg")) c.contactAngleDeg = p["droplet.contactAngleDeg"];
  if (has("droplet.incline")) c.incline = p["droplet.incline"];
  if (has("droplet.evapBoost")) c.evapBoost = p["droplet.evapBoost"];
  if (p["droplet.evaporate"] === 1) c.evaporate = true;
  if (has("initial.salt")) c.salt = p["initial.salt"];
  if (has("initial.organic")) c.organic = p["initial.organic"];
  if (has("initial.mineral")) c.mineral = p["initial.mineral"];
  if (has("nutrient.N")) c.nitrogen = p["nutrient.N"];
  if (has("nutrient.P")) c.phosphorus = p["nutrient.P"];
  if (has("initial.eps")) c.eps = p["initial.eps"];
  if (has("initial.O2")) c.oxygen = p["initial.O2"];
  if (has("initial.CO2")) c.co2 = p["initial.CO2"];
  if (p["setup.isolate"] === 1) c.isolate = true;
  if (has("phage.count")) c.phageCount = p["phage.count"];
  if (has("virus.enveloped")) c.envelopedCount = p["virus.enveloped"];
  if (has("virus.giant")) c.giantCount = p["virus.giant"];
  if (p["setup.replace"] === 1) {
    const populations = initialStateOf(def).populations.filter((row) => row.preset !== "genesis");
    c.populations = populations;
    const n = populations.reduce((s, row) => s + row.count, 0);
    c.birthCap = Math.max(520, Math.min(1200, n));
  }
  return c;
}

export function experimentHash(def: ExperimentDefinition): string {
  return hashValue({
    engine: ENGINE,
    model: MODEL_VERSION,
    schema: SCHEMA_VERSION,
    seed: def.seed,
    initial: initialStateOf(def),
    parameters: def.parameters,
    interventions: def.interventions,
    duration: def.duration,
    timestep: def.timestep,
    measurements: def.measurements,
    replicates: def.replicates,
    physics: def.physics ?? "",
    engineKind: def.engine,
    ...(def.performanceMode && def.performanceMode !== "full" ? { performanceMode: def.performanceMode } : {}),
  });
}

function readingWarnings(reading: LabReading, numerics: string[]): ScientificWarning[] {
  const out: ScientificWarning[] = [];
  if (Math.abs(reading.carbonGap) > CARBON_TOL) out.push({ code: "MASS_CARBON", text: `Углерод не сходится: ${reading.carbonGap.toExponential(2)}.` });
  if (Math.abs(reading.nitrogenGap) > CARBON_TOL) out.push({ code: "MASS_NITROGEN", text: `Азот не сходится: ${reading.nitrogenGap.toExponential(2)}.` });
  if (Math.abs(reading.phosphorusGap) > CARBON_TOL) out.push({ code: "MASS_PHOSPHORUS", text: `Фосфор не сходится: ${reading.phosphorusGap.toExponential(2)}.` });
  if (Math.abs(reading.oxygenGap) > 0.05) out.push({ code: "MASS_OXYGEN", text: `Кислород не сходится: ${reading.oxygenGap.toExponential(2)}.` });
  if (Math.abs(reading.waterGap) > WATER_TOL) out.push({ code: "MASS_WATER", text: `Вода не сходится: ${reading.waterGap.toExponential(2)}.` });
  for (const issue of numerics) {
    if (issue.includes("concentration")) out.push({ code: "NEGATIVE_CONCENTRATION", text: issue });
    else if (issue.includes("biomass")) out.push({ code: "NEGATIVE_BIOMASS", text: issue });
    else if (issue.includes("volume")) out.push({ code: "NEGATIVE_VOLUME", text: issue });
    else if (issue.includes("explosion")) out.push({ code: "POPULATION_EXPLOSION", text: issue });
    else out.push({ code: "NUMERICAL_ERROR", text: issue });
  }
  return out;
}

function applyIntervention(world: World, iv: ExperimentIntervention) {
  const p = iv.parameters;
  const num = (key: string, fallback: number) => (typeof p[key] === "number" ? (p[key] as number) : fallback);
  if (iv.type === "ADD_WATER") world.pourFresh(num("fraction", 0.5));
  else if (iv.type === "REMOVE_WATER") world.beginDrying();
  else if (iv.type === "ADD_NUTRIENT") world.disturb("nutrientPulse");
  else if (iv.type === "ADD_ORGANISMS") {
    const name = typeof p.preset === "string" ? p.preset : "algae";
    world.introduce(speciesByName(name) ?? PRESETS.algae);
  } else if (iv.type === "REMOVE_ORGANISMS") world.bottleneck(num("keep", 8));
  else if (iv.type === "CHANGE_TEMPERATURE") world.applyLabControls({ temperatureC: num("celsius", 20), book: false });
  else if (iv.type === "CHANGE_HUMIDITY") world.applyLabControls({ humidity: num("humidity", 0.5), book: false });
  else if (iv.type === "CHANGE_LIGHT") world.applyLabControls({ light: num("light", 1), book: false });
  else if (iv.type === "CHANGE_AIRFLOW") world.applyLabControls({ airflow: num("airflow", 1), book: false });
  else if (iv.type === "CHANGE_GRAVITY_ORIENTATION") world.nudge("tilt");
  else if (iv.type === "DISTURBANCE") world.disturb((typeof p.kind === "string" ? p.kind : "dilution") as DisturbanceKind);
  else if (iv.type === "CHANGE_SUBSTRATE") world.applyLabControls({ substrate: typeof p.substrate === "string" ? p.substrate : "plastic", book: false });
  else if (iv.type === "ADD_SUBSTANCE") {
    const id = typeof p.substance === "string" ? substanceOf(p.substance) : undefined;
    if (id) {
      const mass = num("amount", 0.015) * Math.max(1e-6, world.geometry.volumeUl);
      if (num("uniform", 0) >= 1) world.addSubstanceUniform(id.id, mass);
      else {
        const z = typeof p.z === "number" && Number.isFinite(p.z) ? p.z : undefined;
        world.addSubstance(id.id, mass, num("x", CX), num("y", CY), z);
      }
    }
  }
  world.logLab("intervention", iv.type);
}

function finalOf(series: TimeSeries[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of series) {
    const last = row.points[row.points.length - 1];
    out[row.measurementId] = last?.value ?? Number.NaN;
  }
  return out;
}

function aggregateOf(reps: ReplicateResult[]): Record<string, SummaryStats> {
  const ids = new Set<string>();
  for (const rep of reps) for (const id of Object.keys(rep.final)) ids.add(id);
  const out: Record<string, SummaryStats> = {};
  for (const id of ids) out[id] = summarize(reps.map((rep) => rep.final[id] ?? 0));
  return out;
}

function packResult(def: ExperimentDefinition, reps: ReplicateResult[], extra: ScientificWarning[]): ExperimentResult {
  const result: ExperimentResult = {
    schemaVersion: SCHEMA_VERSION,
    engine: ENGINE,
    model: MODEL_VERSION,
    definition: def,
    initialState: initialStateOf(def),
    experimentHash: experimentHash(def),
    resultHash: "",
    replicates: reps,
    aggregate: aggregateOf(reps),
    warnings: [...validate(def), ...extra, ...reps.flatMap((rep) => rep.warnings)],
  };
  result.resultHash = hashValue(reps.map((rep) => ({ seed: rep.seed, final: rep.final, state: rep.stateHash, series: rep.series })));
  return result;
}

type Live = {
  world: World;
  buffer: SeriesBuffer;
  events: SimulationEvent[];
  checkpoints: SimulationCheckpoint[];
  warnings: ScientificWarning[];
  nextSample: number;
  nextCheckpoint: number;
  applied: number;
  status: "ok" | "numerical-error";
  owned: boolean;
};

export class ExperimentRunner {
  status: RunStatus = "idle";
  definition: ExperimentDefinition | null = null;
  error = "";
  tookPond = false;
  stepsPerFrame = 4;
  seriesId = "volume";
  result: ExperimentResult | null = null;
  replicateIndex = 0;
  private done: ReplicateResult[] = [];
  private live: Live | null = null;

  selectPreset(id: string): { ok: boolean; reason?: string } {
    if (this.status === "running" || this.status === "paused") return { ok: false, reason: "Сначала остановите текущий опыт." };
    const found = presetById(id);
    if (!found) return { ok: false, reason: "Такого опыта нет." };
    this.definition = structuredClone(found);
    this.result = null;
    this.error = "";
    this.status = "idle";
    this.seriesId = found.measurements[0] ?? "volume";
    return { ok: true };
  }

  /** Refuses to rewrite a run that has already started. */
  setParameter(id: string, value: number): { ok: boolean; reason?: string } {
    if (this.status === "running" || this.status === "paused") {
      return { ok: false, reason: "Параметр посреди опыта не меняется. Это был бы другой опыт." };
    }
    if (!this.definition) this.definition = presetById("evaporation") ?? null;
    if (!this.definition) return { ok: false, reason: "Нет черновика." };
    const spec = parameterOf(id);
    if (!spec || value < spec.min || value > spec.max) return { ok: false, reason: `${id} вне диапазона.` };
    this.definition = { ...this.definition, id: `${this.definition.id}-edit`, parameters: { ...this.definition.parameters, [id]: value } };
    this.result = null;
    this.status = "idle";
    return { ok: true };
  }

  setSeed(seed: number): { ok: boolean; reason?: string } {
    if (this.status === "running" || this.status === "paused") return { ok: false, reason: "Зерно посреди опыта не меняется." };
    if (!this.definition) return { ok: false, reason: "Сначала выберите опыт." };
    this.definition = { ...this.definition, seed: seed >>> 0 };
    return { ok: true };
  }

  start(world: World | null): { ok: boolean; reason?: string } {
    const def = this.definition;
    if (!def) return { ok: false, reason: "Сначала выберите опыт." };
    const problems = validate(def).filter((w) => w.code === "NUMERICAL_ERROR" || w.code === "UNSTABLE_TIMESTEP");
    if (problems.length > 0) return { ok: false, reason: problems.map((w) => w.text).join(" ") };
    this.done = [];
    this.replicateIndex = 0;
    this.result = null;
    this.error = "";
    if (def.engine === "physics") {
      this.live = null;
      this.tookPond = false;
      this.done = physicsReplicates(def);
      this.result = packResult(def, this.done, []);
      this.status = "done";
      return { ok: true };
    }
    if (!world) return { ok: false, reason: "Нет капли для опыта." };
    this.tookPond = true;
    this.boot(world, def.seed, true);
    this.status = "running";
    return { ok: true };
  }

  pause() {
    if (this.status === "running") this.status = "paused";
  }

  resume() {
    if (this.status === "paused") this.status = "running";
  }

  step(world: World | null) {
    const was = this.status;
    if (was === "idle" || was === "done" || was === "error") return;
    this.status = "running";
    this.advance(world, 1);
    if (this.status === "running") this.status = "paused";
  }

  /** Fixed timesteps, not frames. `budget` is how many steps to take now. */
  advance(world: World | null, budget: number) {
    if (this.status !== "running" || !this.definition) return;
    if (this.definition.engine === "physics") return;
    let left = Math.max(0, budget);
    while (left > 0 && this.status === "running") {
      if (!this.live) {
        if (this.replicateIndex >= this.definition.replicates) {
          this.finishAll();
          return;
        }
        const seed = (this.definition.seed + this.replicateIndex) >>> 0;
        const host = this.replicateIndex === 0 && world ? world : new World(1);
        this.boot(host, seed, this.replicateIndex === 0);
      }
      const live = this.live;
      if (!live) return;
      this.tickOne(live);
      left--;
      if (live.world.time >= this.definition.duration - 1e-9 || live.status === "numerical-error") {
        this.closeReplicate();
      }
    }
  }

  stop() {
    if (this.live && this.definition && this.definition.engine === "world") this.closeReplicate();
    if (this.definition && this.done.length > 0) this.result = packResult(this.definition, this.done, []);
    this.live = null;
    this.status = this.done.length > 0 ? "done" : "idle";
  }

  checkpoint(): SimulationCheckpoint | null {
    if (!this.live) return null;
    return this.takeCheckpoint(this.live);
  }

  restore(checkpoint: SimulationCheckpoint, world: World): boolean {
    const def = this.definition;
    if (!def) return false;
    const ok = world.applyCapture(checkpoint.state);
    if (!ok) return false;
    world.setProtocolLock(true);
    world.paused = true;
    const buffer = new SeriesBuffer(def.measurements);
    buffer.push(world.time, readWorld(world));
    let applied = 0;
    while (applied < def.interventions.length && (def.interventions[applied]?.time ?? Infinity) <= world.time + 1e-9) applied++;
    this.live = {
      world,
      buffer,
      events: eventsFromJournal(world.labJournal()),
      checkpoints: [checkpoint],
      warnings: [],
      nextSample: world.time + def.sampleInterval,
      nextCheckpoint: def.checkpointEvery > 0 ? world.time + def.checkpointEvery : Infinity,
      applied,
      status: "ok",
      owned: true,
    };
    this.tookPond = true;
    this.replicateIndex = 0;
    this.done = [];
    this.status = "paused";
    return true;
  }

  private boot(world: World, seed: number, ownedVisible: boolean) {
    const def = this.definition;
    if (!def) return;
    world.reseed(seed);
    world.setMode("laboratory");
    world.setProtocolLock(true);
    world.paused = true;
    world.applyLabControls(controlsFrom(def));
    const buffer = new SeriesBuffer(def.measurements);
    const reading = readWorld(world);
    buffer.push(0, reading);
    const warnings = [...validate(def), ...readingWarnings(reading, world.numerics())];
    this.live = {
      world,
      buffer,
      events: eventsFromJournal(world.labJournal()),
      checkpoints: [],
      warnings,
      nextSample: def.sampleInterval,
      nextCheckpoint: def.checkpointEvery > 0 ? def.checkpointEvery : Infinity,
      applied: 0,
      status: warnings.some((w) => w.code === "NUMERICAL_ERROR") ? "numerical-error" : "ok",
      owned: ownedVisible,
    };
    if (def.checkpointEvery > 0) this.takeCheckpoint(this.live);
  }

  private tickOne(live: Live) {
    const def = this.definition;
    if (!def) return;
    const world = live.world;
    while (live.applied < def.interventions.length && (def.interventions[live.applied]?.time ?? Infinity) <= world.time + 1e-9) {
      const iv = def.interventions[live.applied];
      if (iv) applyIntervention(world, iv);
      live.applied++;
    }
    world.step(def.timestep);
    const issues = world.numerics();
    if (issues.length > 0) {
      live.warnings.push(...readingWarnings(readWorld(world), issues));
      live.status = "numerical-error";
    }
    if (world.time + 1e-9 >= live.nextSample) {
      const reading = readWorld(world);
      live.buffer.push(world.time, reading);
      live.warnings.push(...readingWarnings(reading, []));
      live.nextSample += def.sampleInterval;
    }
    if (world.time + 1e-9 >= live.nextCheckpoint) {
      this.takeCheckpoint(live);
      live.nextCheckpoint += def.checkpointEvery;
    }
    live.events = eventsFromJournal(world.labJournal());
  }

  private takeCheckpoint(live: Live): SimulationCheckpoint {
    const reading = readWorld(live.world);
    const cp: SimulationCheckpoint = {
      time: live.world.time,
      stateHash: hashValue({ rng: reading.rng, t: reading.time, n: reading.population, v: reading.volumeUl, o: reading.oxygen }),
      state: JSON.stringify(live.world.capture()),
    };
    live.checkpoints.push(cp);
    if (live.checkpoints.length > 8) live.checkpoints.shift();
    return cp;
  }

  private closeReplicate() {
    const live = this.live;
    const def = this.definition;
    if (!live || !def) return;
    const reading = readWorld(live.world);
    const series = live.buffer.series();
    const stateHash = hashValue({
      rng: reading.rng,
      t: reading.time,
      n: reading.population,
      v: reading.volumeUl,
      o: reading.oxygen,
      b: reading.biomassPg,
    });
    this.done.push({
      seed: (def.seed + this.replicateIndex) >>> 0,
      series,
      events: live.events,
      checkpoints: live.checkpoints,
      final: finalOf(series),
      warnings: dedupe(live.warnings),
      stateHash,
      status: live.status,
    });
    this.replicateIndex++;
    this.live = null;
    if (this.replicateIndex >= def.replicates) this.finishAll();
  }

  private finishAll() {
    if (!this.definition) return;
    this.result = packResult(this.definition, this.done, []);
    this.live = null;
    this.status = "done";
  }

  progress(): number {
    if (!this.definition) return 0;
    if (this.status === "done") return 1;
    const rep = this.replicateIndex + (this.live ? Math.min(1, this.live.world.time / this.definition.duration) : 0);
    return Math.max(0, Math.min(1, rep / this.definition.replicates));
  }
}

function dedupe(rows: ScientificWarning[]): ScientificWarning[] {
  const seen = new Set<string>();
  const out: ScientificWarning[] = [];
  for (const row of rows) {
    const key = `${row.code}:${row.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
    if (out.length >= 24) break;
  }
  return out;
}

function physicsReplicates(def: ExperimentDefinition): ReplicateResult[] {
  const reps: ReplicateResult[] = [];
  for (let i = 0; i < def.replicates; i++) {
    const one = { ...def, seed: (def.seed + i) >>> 0 };
    const series = runPhysics(one);
    const final = finalOf(series);
    reps.push({
      seed: one.seed,
      series,
      events: [],
      checkpoints: [],
      final,
      warnings: [],
      stateHash: hashValue({ seed: one.seed, final }),
      status: "ok",
    });
  }
  return reps;
}

export function runToEnd(def: ExperimentDefinition): ExperimentResult {
  const runner = new ExperimentRunner();
  runner.definition = structuredClone(def);
  if (def.engine === "physics") {
    runner.start(null);
    return runner.result ?? packResult(def, [], []);
  }
  const world = new World(def.seed);
  runner.start(world);
  let guard = 0;
  while (runner.status === "running" && guard < 100000) {
    runner.advance(world, 32);
    guard++;
  }
  return runner.result ?? packResult(def, [], []);
}

export type SweepSpec = { parameterId: string; values: number[]; replicates: number };

export function parameterSweep(base: ExperimentDefinition, sweep: SweepSpec): { ok: boolean; reason?: string; results: ExperimentResult[] } {
  const n = sweep.values.length * Math.max(1, sweep.replicates);
  if (n > MAX_SWEEP) return { ok: false, reason: `Сетка из ${n} прогонов больше предела ${MAX_SWEEP}.`, results: [] };
  const spec = parameterOf(sweep.parameterId);
  if (!spec) return { ok: false, reason: "Параметра нет в реестре.", results: [] };
  const results: ExperimentResult[] = [];
  for (const value of sweep.values) {
    if (value < spec.min || value > spec.max) return { ok: false, reason: `${value} вне диапазона ${spec.label}.`, results: [] };
    const def: ExperimentDefinition = {
      ...structuredClone(base),
      id: `${base.id}@${sweep.parameterId}=${value}`,
      replicates: sweep.replicates,
      parameters: { ...base.parameters, [sweep.parameterId]: value },
    };
    results.push(runToEnd(def));
  }
  return { ok: true, results };
}

/** One-at-a-time change of the evaporation rate. A zero means this knob does not move that output. */
export function localSensitivity(parameterId: string, base: Record<string, number>, fraction = 0.01): { parameterId: string; base: number; perturbed: number; outputChange: number } | { error: string } {
  const spec = parameterOf(parameterId);
  if (!spec) return { error: "Параметра нет в реестре." };
  const baseValue = base[parameterId] ?? spec.defaultValue;
  const delta = Math.max(1e-6, Math.abs(baseValue) * fraction);
  const y0 = evaporationProbe({ ...base, [parameterId]: baseValue });
  const y1 = evaporationProbe({ ...base, [parameterId]: Math.min(spec.max, baseValue + delta) });
  const outputChange = Math.abs(y0) < 1e-18 ? y1 - y0 : (y1 - y0) / Math.abs(y0);
  return { parameterId, base: y0, perturbed: y1, outputChange };
}

function evaporationProbe(p: Record<string, number>): number {
  const def: ExperimentDefinition = {
    id: "probe",
    name: "probe",
    seed: 1,
    duration: 1,
    timestep: 1,
    sampleInterval: 1,
    checkpointEvery: 0,
    replicates: 1,
    group: "single",
    parameters: p,
    interventions: [],
    measurements: ["evaporation"],
    engine: "physics",
    physics: "evaporation",
  };
  const series = runPhysics(def);
  return series.find((row) => row.measurementId === "evaporation")?.points[0]?.value ?? 0;
}

export function compareGroups(control: ExperimentResult, treatment: ExperimentResult, measurementId: string) {
  const a = control.replicates.map((rep) => rep.final[measurementId] ?? 0);
  const b = treatment.replicates.map((rep) => rep.final[measurementId] ?? 0);
  return {
    measurementId,
    control: summarize(a),
    treatment: summarize(b),
    effect: effectSize(a, b),
    controlInterval: confidenceInterval(a),
    treatmentInterval: confidenceInterval(b),
  };
}

export function toJSON(result: ExperimentResult): string {
  return JSON.stringify(result);
}

export function toCSV(result: ExperimentResult): string {
  const rep = result.replicates[0];
  if (!rep) return "time\n";
  const ids = rep.series.map((row) => row.measurementId);
  const times = rep.series[0]?.points.map((point) => point.experimentTime) ?? [];
  const lines = [`time,${ids.join(",")}`];
  for (let i = 0; i < times.length; i++) {
    const cells = ids.map((id) => {
      const value = rep.series.find((row) => row.measurementId === id)?.points[i]?.value;
      return value == null || Number.isNaN(value) ? "" : String(value);
    });
    lines.push(`${times[i]},${cells.join(",")}`);
  }
  return lines.join("\n");
}

export function fromJSON(raw: string): { ok: true; result: ExperimentResult } | { ok: false; code: "INCOMPATIBLE" | "INVALID"; text: string } {
  let data: ExperimentResult;
  try {
    data = JSON.parse(raw) as ExperimentResult;
  } catch {
    return { ok: false, code: "INVALID", text: "Это не JSON." };
  }
  if (!data || data.schemaVersion !== SCHEMA_VERSION || data.engine !== ENGINE) {
    return { ok: false, code: "INCOMPATIBLE", text: "Версия модели не совпадает. Опыт не запущен." };
  }
  if (!data.definition || experimentHash(data.definition) !== data.experimentHash) {
    return { ok: false, code: "INCOMPATIBLE", text: "Хеш опыта не сошёлся. Файл описывает не те условия." };
  }
  return { ok: true, result: data };
}

export function reproducibilityLines(result: ExperimentResult): string[] {
  return [
    `Опыт ${result.definition.id}`,
    `Движок ${result.engine}, схема ${result.schemaVersion}`,
    `Физика ${result.model.physicsVersion}, химия ${result.model.chemistryVersion}, биология ${result.model.biologyVersion}`,
    `Зерно ${result.definition.seed}, повторов ${result.replicates.length}`,
    `Длительность ${result.definition.duration} с, шаг ${result.definition.timestep} с`,
    `Хеш условий ${result.experimentHash}`,
    `Хеш результата ${result.resultHash}`,
    result.warnings.length > 0 ? `Предупреждения: ${result.warnings.map((w) => w.text).join(" ")}` : "Предупреждений нет.",
  ];
}

export type BenchRow = { label: string; n: number; ms: number };

export function benchParticles(counts: number[]): BenchRow[] {
  const rows: BenchRow[] = [];
  for (const n of counts) {
    const pts = Array.from({ length: n }, (_, i) => ({ x: (i % 100) + 1, y: ((i * 7) % 100) + 1 }));
    const t0 = performance.now();
    for (let s = 0; s < 20; s++) {
      for (const p of pts) {
        p.x += 0.15;
        p.y += 0.04 * ((s + p.x) % 3);
      }
    }
    rows.push({ label: "частицы", n, ms: performance.now() - t0 });
  }
  return rows;
}

export function benchWorld(steps: number): BenchRow {
  const world = new World(3);
  world.setMode("laboratory");
  world.setProtocolLock(true);
  const t0 = performance.now();
  for (let i = 0; i < steps; i++) world.step(1 / 30);
  return { label: "капля", n: world.snapshot().counts.total, ms: performance.now() - t0 };
}

export { allPresets, headlineExperiment, presetList };

export type LabDashboard = {
  status: RunStatus;
  error: string;
  name: string;
  hypothesis: string;
  seed: number;
  progress: number;
  replicateLabel: string;
  stepsPerFrame: number;
  parameters: { id: string; label: string; value: number; unit: string }[];
  warnings: ScientificWarning[];
  series: TimeSeries[];
  activeSeries: string;
  stats: SummaryStats | null;
  conservation: ReturnType<World["conservation"]> | null;
  populations: { name: string; count: number; biomass: number; dormant: number }[];
  pedigree: { name: string; depth: number; alive: number }[];
  trophic: { label: string; biomass: number }[];
  edges: { from: number; to: number; kind: string }[];
  fluxes: { label: string; value: string }[];
  energy: { label: string; value: string }[];
  biomassNote: string;
  report: string[];
  presets: { id: string; name: string }[];
  tookPond: boolean;
};

export function dashboard(runner: ExperimentRunner, world: World | null): LabDashboard {
  const def = runner.definition;
  const result = runner.result;
  const snap = world && runner.tookPond ? world.snapshot() : null;
  const books = world && runner.tookPond ? world.conservation() : null;
  const series = result?.replicates[0]?.series ?? [];
  const active = series.find((row) => row.measurementId === runner.seriesId) ?? series[0];
  const finals = result ? result.replicates.map((rep) => rep.final[active?.measurementId ?? ""] ?? 0) : [];
  return {
    status: runner.status,
    error: runner.error,
    name: def?.name ?? "Опыт не выбран",
    hypothesis: def?.hypothesis?.statement ?? "",
    seed: def?.seed ?? 0,
    progress: runner.progress(),
    replicateLabel: def ? `${Math.min(def.replicates, Math.max(1, runner.replicateIndex || 1))}/${def.replicates}` : "0/0",
    stepsPerFrame: runner.stepsPerFrame,
    parameters: def
      ? Object.keys(def.parameters).map((id) => {
          const spec = parameterOf(id);
          return { id, label: spec?.label ?? id, value: def.parameters[id] ?? 0, unit: spec?.unit ?? "" };
        })
      : [],
    warnings: result?.warnings ?? (def ? validate(def) : []),
    series,
    activeSeries: active?.measurementId ?? runner.seriesId,
    stats: finals.length > 0 ? summarize(finals) : null,
    conservation: books,
    populations:
      snap?.ecology.populations.map((row) => ({
        name: snap.lineages.find((line) => line.id === row.lineageId)?.name ?? String(row.lineageId),
        count: row.individuals,
        biomass: row.biomass,
        dormant: 0,
      })) ?? [],
    pedigree: snap?.pedigree.slice(0, 12).map((node) => ({ name: node.name, depth: node.depth, alive: node.alive })) ?? [],
    trophic: snap
      ? [
          { label: "Фототрофы", biomass: snap.ecology.trophic.phototroph },
          { label: "Гетеротрофы", biomass: snap.ecology.trophic.heterotroph },
          { label: "Хищники", biomass: snap.ecology.trophic.predator },
          { label: "Разложение", biomass: snap.ecology.trophic.decomposer },
        ]
      : [],
    edges: snap?.ecology.edges.slice(0, 8) ?? [],
    fluxes: snap
      ? [
          { label: "Фотосинтез", value: snap.medium.photosynthesisRate.toFixed(3) },
          { label: "Дыхание", value: snap.medium.respirationRate.toFixed(3) },
          { label: "Углерод внутрь", value: (books?.carbon.input ?? 0).toExponential(2) },
          { label: "Углерод наружу", value: (books?.carbon.output ?? 0).toExponential(2) },
        ]
      : [],
    energy: snap
      ? [
          { label: "Приход (фотосинтез)", value: snap.medium.photosynthesisRate.toFixed(3) },
          { label: "Содержание", value: snap.medium.respirationRate.toFixed(3) },
          { label: "Рост (рождения)", value: snap.medium.birthRate.toFixed(3) },
          { label: "Потери (смерти)", value: snap.medium.deathRate.toFixed(3) },
        ]
      : [],
    biomassNote: snap
      ? `Биомасса сейчас ${snap.medium.biomassPg.toFixed(0)} пг. Число рождений и смертей не равно массе: масса клетки в журнал не пишется.`
      : "",
    report: result ? reproducibilityLines(result) : [],
    presets: allPresets().map((item) => ({ id: item.id, name: item.name })),
    tookPond: runner.tookPond,
  };
}

export function shortWorld(partial: Partial<ExperimentDefinition> & Pick<ExperimentDefinition, "id" | "parameters">): ExperimentDefinition {
  return {
    id: partial.id,
    name: partial.name ?? partial.id,
    seed: partial.seed ?? 7,
    duration: partial.duration ?? 0.4,
    timestep: partial.timestep ?? 0.1,
    sampleInterval: partial.sampleInterval ?? 0.2,
    checkpointEvery: partial.checkpointEvery ?? 0.2,
    replicates: partial.replicates ?? 2,
    group: partial.group ?? "single",
    parameters: partial.parameters,
    interventions: partial.interventions ?? [],
    measurements: partial.measurements ?? ["volume", "oxygen", "pH", "biomass", "population"],
    engine: partial.engine ?? "world",
    physics: partial.physics,
    hypothesis: partial.hypothesis,
    description: partial.description,
  };
}
