/**
 * Phase 19 measurements: toxicant presets over several seeds, one JSON line per preset.
 * node --experimental-strip-types scripts/phase19-probe.ts [preset,preset,…]
 * The causes of death are the ones the model itself records.
 */
import { ExperimentRunner } from "../src/sim/lab/runner.ts";
import { presetById } from "../src/sim/lab/presets.ts";
import { World } from "../src/sim/world.ts";

const SEEDS = 8;
const DEFAULT = [
  "copper-control", "copper-weak-eps", "copper-strong-eps", "edta-control", "edta-half", "edta-copper-only", "copper-hard-water",
  ...[0, 0.1, 0.2, 0.4, 0.6].map((d) => `peroxide-dose-${d}`),
  "catalase-selection-control", "catalase-selection",
  ...[0, 0.01, 0.025, 0.05, 0.1, 0.2].map((d) => `antibiotic-dose-uniform-${d}`),
  "persisters-bacteria-control", "persisters-bacteria",
];

function measure(id: string, shift: number) {
  const found = presetById(id);
  if (!found) throw new Error(`no preset ${id}`);
  const runner = new ExperimentRunner();
  runner.definition = { ...structuredClone(found), replicates: 1, seed: found.seed + shift };
  const world = new World(runner.definition.seed);
  runner.start(world);
  let oxidative = 0;
  let deaths = 0;
  const note = world.note.bind(world);
  world.note = (...args: Parameters<World["note"]>) => {
    if (args[0] === "death") {
      deaths++;
      if (args[1] === "oxidative") oxidative++;
    }
    note(...args);
  };
  let peakDamage = 0;
  let peakPersisters = 0;
  for (let guard = 0; runner.status === "running" && guard < 100_000; guard++) {
    runner.advance(world, 1);
    let persisters = 0;
    for (const o of world.orgs) {
      if (o.dead) continue;
      peakDamage = Math.max(peakDamage, o.phys?.damage ?? 0);
      if (o.physio === "persister") persisters++;
    }
    peakPersisters = Math.max(peakPersisters, persisters);
  }
  let births = 0;
  for (const l of world.lineages.values()) births += l.births;
  const lazy = world.chemicals.lazy;
  const alleles = world.orgs.filter((o) => !o.dead && o.genes.catalase !== undefined).map((o) => o.genes.catalase!);
  return {
    population: world.living(),
    births,
    deaths,
    oxidative,
    peakDamage,
    peakPersisters,
    copperInCells: world.orgs.reduce((s, o) => s + (o.dead ? 0 : (o.cu ?? 0)), 0),
    drugBound: lazy?.books.antibioticBound ?? 0,
    peroxideByCatalase: lazy?.reagentBooks.peroxideCatalase ?? 0,
    catalaseAllele: alleles.length ? alleles.reduce((s, v) => s + v, 0) / alleles.length : 0,
  };
}

for (const id of process.argv[2]?.split(",") ?? DEFAULT) {
  const rows = Array.from({ length: SEEDS }, (_, k) => measure(id, k * 101));
  const keys = Object.keys(rows[0]!) as (keyof (typeof rows)[number])[];
  const mean = Object.fromEntries(keys.map((k) => [k, Number((rows.reduce((s, r) => s + r[k], 0) / SEEDS).toPrecision(4))]));
  console.log(JSON.stringify({ id, seeds: SEEDS, mean, oxidativeBySeed: rows.map((r) => r.oxidative), birthsBySeed: rows.map((r) => r.births), populationBySeed: rows.map((r) => r.population) }));
}
