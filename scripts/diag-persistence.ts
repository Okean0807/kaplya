// node --experimental-strip-types scripts/diag-persistence.ts [after]
// Compares the full internal state of a world and of its capture -> new World -> applyCapture copy
// over several scenarios, before stepping (after = 0) or after `after` further steps of both.
import { World, PRESETS } from "../src/sim/world.ts";
import { DISTURBANCES } from "../src/sim/ecology/disturbance.ts";
import { diffState, summarise } from "../src/sim/testing/state-diff.ts";

const after = Number(process.argv[2] ?? 0);
const DT = 1 / 30;
const EXCLUDE = ["meter"];

const interventions: Record<number, (w: World) => void> = {
  20: (w) => w.sow(PRESETS.hunter, 420, 470),
  40: (w) => w.sow(PRESETS.parasite, 560, 520),
  60: (w) => w.sow(PRESETS.symbiont, 500, 430),
  80: (w) => w.sow(PRESETS.spore, 470, 560),
  120: (w) => w.dropNutrients(430, 520),
  160: (w) => w.dropToxin(520, 480),
  200: (w) => w.stir(),
  240: (w) => w.disturb(DISTURBANCES[0]),
  280: (w) => w.disturb(DISTURBANCES[DISTURBANCES.length - 1]),
  320: (w) => w.beginDrying(),
  420: (w) => w.pourFresh(0.5),
  480: (w) => w.sow(PRESETS.scavenger, 540, 500),
};

type Scenario = { name: string; make: () => World; steps: number; hooks?: Record<number, (w: World) => void> };
const lab = (seed: number) => () => {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  return w;
};
const scenarios: Scenario[] = [];
for (const seed of [1, 7, 42]) for (const steps of [1, 50, 200, 600]) scenarios.push({ name: `sandbox-${seed}@${steps}`, make: () => new World(seed), steps });
scenarios.push({ name: "lab-7@300", make: lab(7), steps: 300 });
scenarios.push({ name: "interv-7@150", make: () => new World(7), steps: 150, hooks: interventions });
scenarios.push({ name: "interv-7@300", make: () => new World(7), steps: 300, hooks: interventions });
scenarios.push({ name: "interv-7@600", make: () => new World(7), steps: 600, hooks: interventions });

const agg = new Map<string, { count: number; scen: Set<string>; a: string; b: string }>();
for (const s of scenarios) {
  const w = s.make();
  for (let i = 0; i < s.steps; i++) {
    s.hooks?.[i]?.(w);
    w.step(DT);
  }
  const copy = new World(999);
  if (!copy.applyCapture(JSON.stringify(w.capture()))) throw new Error(`applyCapture failed: ${s.name}`);
  for (let i = 0; i < after; i++) {
    w.step(DT);
    copy.step(DT);
  }
  for (const r of summarise(diffState(w, copy, { exclude: EXCLUDE }))) {
    const e = agg.get(r.path) ?? { count: 0, scen: new Set<string>(), a: r.a, b: r.b };
    e.count += r.count;
    e.scen.add(s.name);
    agg.set(r.path, e);
  }
}
console.log(`+${after} steps after restore, ${scenarios.length} scenarios, ${agg.size} distinct paths`);
for (const [path, e] of agg) console.log(`${path}\tscenarios=${e.scen.size}\t${e.a}\t|\t${e.b}`);
