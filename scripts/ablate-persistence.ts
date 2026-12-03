// node --experimental-strip-types scripts/ablate-persistence.ts [after=100]
// For every piece of saved state: drop it from the save, restore, step `after` more steps and compare the capture
// with the uninterrupted run. Two readings per piece:
//   TRAJ  = the capture WITHOUT the `exact` block (the format pinned by the golden master) diverges: the piece changes the path
//   block = only the new `exact` block differs afterwards (the piece is bookkeeping, or a decayed transient)
import { World, PRESETS } from "../src/sim/world.ts";
import { DISTURBANCES } from "../src/sim/ecology/disturbance.ts";
import { fnv1a } from "../src/sim/lab/hash.ts";

const after = Number(process.argv[2] ?? 100);
const DT = 1 / 30;
type Hooks = Record<number, (w: World) => void>;
const iv: Hooks = {
  20: (w) => w.sow(PRESETS.hunter, 420, 470), 40: (w) => w.sow(PRESETS.parasite, 560, 520), 60: (w) => w.sow(PRESETS.symbiont, 500, 430),
  80: (w) => w.sow(PRESETS.spore, 470, 560), 120: (w) => w.dropNutrients(430, 520), 160: (w) => w.dropToxin(520, 480), 200: (w) => w.stir(),
  240: (w) => w.disturb(DISTURBANCES[0]), 280: (w) => w.disturb(DISTURBANCES[DISTURBANCES.length - 1]), 320: (w) => w.beginDrying(),
  420: (w) => w.pourFresh(0.5), 480: (w) => w.sow(PRESETS.scavenger, 540, 500),
};
const lab = (seed: number) => () => {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  return w;
};
const scenarios: { name: string; make: () => World; steps: number; hooks?: Hooks }[] = [
  { name: "sandbox-1", make: () => new World(1), steps: 600 },
  { name: "sandbox-7", make: () => new World(7), steps: 600 },
  { name: "sandbox-42", make: () => new World(42), steps: 600 },
  { name: "lab-7", make: lab(7), steps: 600 },
  { name: "interv-7", make: () => new World(7), steps: 600, hooks: iv },
  { name: "interv-7@330", make: () => new World(7), steps: 330, hooks: iv },
];
const hash = (w: World) => fnv1a(JSON.stringify(w.capture()));
const traj = (w: World) => {
  const { exact: _e, ...rest } = w.capture();
  void _e;
  return fnv1a(JSON.stringify(rest));
};

type Saved = { raw: string; cont: string; contTraj: string };
const saved = scenarios.map((s): Saved => {
  const w = s.make();
  for (let i = 0; i < s.steps; i++) {
    s.hooks?.[i]?.(w);
    w.step(DT);
  }
  const raw = JSON.stringify(w.capture());
  for (let i = 0; i < after; i++) w.step(DT);
  return { raw, cont: hash(w), contTraj: traj(w) };
});

const sample = JSON.parse(saved[4]!.raw) as { exact: { fields: Record<string, unknown>; phage: Record<string, unknown>; books: Record<string, unknown> } };
const ablations: [string, (d: any) => void][] = [["(nothing dropped)", () => {}]];
for (const k of Object.keys(sample.exact.fields)) ablations.push([`exact.fields.${k}`, (d) => delete d.exact.fields[k]]);
ablations.push(["exact.shade", (d) => delete d.exact.shade], ["exact.geometry", (d) => delete d.exact.geometry]);
for (const k of Object.keys(sample.exact.books)) ablations.push([`exact.books.${k}`, (d) => delete d.exact.books[k]]);
for (const k of Object.keys(sample.exact.phage)) ablations.push([`exact.phage.${k}`, (d) => delete d.exact.phage[k]]);
ablations.push(
  ["orgs[].dormant (old revive: false)", (d) => d.orgs.forEach((o: any) => (o.dormant = false))],
  ["orgs[].hostX/hostY (old revive: 0)", (d) => d.orgs.forEach((o: any) => ((o.hostX = 0), (o.hostY = 0)))],
  ["orgs[].radius/biomass (recomputed)", (d) => d.orgs.forEach((o: any) => (delete o.radius, delete o.biomass))],
  ["rngState (not restored)", (d) => (d.rngState = 12345)],
);

console.log(`drop one piece of saved state, +${after} steps; diverged in N of ${scenarios.length} scenarios`);
for (const [name, fn] of ablations) {
  let bad = 0;
  let badTraj = 0;
  const which: string[] = [];
  scenarios.forEach((s, i) => {
    const d = JSON.parse(saved[i]!.raw);
    fn(d);
    const w = new World(999);
    if (!w.applyCapture(JSON.stringify(d))) throw new Error("load failed");
    for (let j = 0; j < after; j++) w.step(DT);
    if (traj(w) !== saved[i]!.contTraj) badTraj++;
    if (hash(w) !== saved[i]!.cont) {
      bad++;
      which.push(s.name);
    }
  });
  console.log(`${badTraj > 0 ? "TRAJ " : bad > 0 ? "block" : "none "}\t${name}\ttraj ${badTraj}/${scenarios.length}\tfull ${bad}/${scenarios.length}\t${which.join(",")}`);
}
