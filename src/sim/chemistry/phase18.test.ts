import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { encodeTraits, mutate, recombine } from "../genetics/genome.ts";
import { PHASE18_PRESET_IDS } from "../lab/presets-phase18.ts";
import { experimentHash, presetList, runToEnd, validate } from "../lab/runner.ts";
import { Rng } from "../physics/rng.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import { catalaseShield, catalaseUpkeep } from "./phase18.ts";
import type { SubstanceId } from "./substances.ts";

const DT = 1 / 10;
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step(DT);
};
const json = (w: World) => JSON.stringify(w.capture());
const near = (got: number, want: number, tol: number, what: string) =>
  assert.ok(Math.abs(got - want) <= tol, `${what}: ${got}, expected ${want} ± ${tol}`);
const dose = (w: World, id: SubstanceId, mean: number) => w.addSubstanceUniform(id, mean * w.geometry.volumeUl);

/** Closed laboratory drop with n bacteria on a Vogel spiral, rich in organic carbon. */
function lab(seed: number, n = 40) {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  for (const o of w.orgs) o.dead = true;
  w.recount();
  w.microbes.clear();
  w.chemicals.doc.values.fill(0.6);
  w.chemicals.doc.touch();
  for (let i = 0; i < n; i++) {
    const a = i * 2.399;
    const r = 170 * Math.sqrt((i + 0.5) / n);
    w.sow(PRESETS.scavenger, CX + Math.cos(a) * r, CY + Math.sin(a) * r);
  }
  w.markBooks();
  return w;
}
const alleles = (w: World) => w.orgs.filter((o) => !o.dead).map((o) => o.genes.catalase ?? Number.NaN);
const mean = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Horizontal mean per layer, bottom first. Independent of the number of layers. */
function layers(w: World, values: ArrayLike<number>) {
  const { nx, ny, nz } = w.chemicals;
  return Array.from({ length: nz }, (_, k) => {
    let s = 0;
    for (let i = 0; i < nx * ny; i++) s += values[k * nx * ny + i] ?? 0;
    return s / (nx * ny);
  });
}

describe("Phase 18: acid rain by layers (any GRID_NZ)", () => {
  it("lies on the surface first, sinks from the top down and ends uniform, with the acid ledger closed", () => {
    const w = lab(3, 0);
    w.addSubstanceSurface("acid", 0.6 * w.geometry.volumeUl);
    const acid = () => layers(w, w.chemicals.lazy!.fields.acid!.values);
    const start = acid();
    near(start.at(-1)!, 0.6 * w.chemicals.nz, 1e-9, "all acid is in the top layer");
    assert.ok(start.slice(0, -1).every((x) => x === 0));
    run(w, 50);
    const [mid, pH] = [acid(), layers(w, w.chemicals.pH)];
    for (let k = 1; k < mid.length; k++) {
      assert.ok(mid[k]! > mid[k - 1]!, `acid grows upward: ${mid}`);
      assert.ok(pH[k]! < pH[k - 1]!, `pH falls upward: ${pH}`);
    }
    assert.ok(pH[0]! - pH.at(-1)! > 2, `gradient after 5 s: ${pH}`);
    run(w, 1150);
    const end = acid();
    near(Math.max(...end) - Math.min(...end), 0, 1e-3, "uniform after 2 min");
    assert.ok(Math.max(...layers(w, w.chemicals.pH)) < 4.2);
    near(w.reagentBalance()!.acid, 0, 1e-12, "acid ledger");
  });
});

describe("Phase 18: catalase gene (A027)", () => {
  it("is neutral at the ancestral level and trades shield for upkeep above it", () => {
    assert.ok(ASSUMPTIONS.some((a) => a.id === "A027"));
    for (const x of [0, 0.3, 1]) {
      assert.equal(catalaseShield(x, x), 1);
      assert.equal(catalaseUpkeep(x, x, 0.2), 0);
    }
    assert.ok(catalaseShield(0.8, 0.3) < 0.5 && catalaseShield(0.1, 0.3) > 1.5);
    assert.ok(catalaseUpkeep(0.8, 0.3, 0.5) > catalaseUpkeep(0.8, 0.3, 0) && catalaseUpkeep(0.8, 0.3, 0) > 0);
  });

  it("does not exist without H₂O₂, and mutation then draws the same random numbers", () => {
    const w = lab(1);
    dose(w, "copper", 0.02);
    run(w, 50);
    assert.ok(!json(w).includes('"catalase"'));
    const g = encodeTraits(PRESETS.scavenger!);
    const [a, b] = [new Rng(5), new Rng(5)];
    const plain = mutate(g, 0.05, a).genome;
    const { catalase, ...rest } = mutate({ ...g, catalase: 0.4 }, 0.05, b).genome;
    assert.deepEqual(rest, plain);
    assert.ok(catalase !== undefined && catalase !== 0.4 && Math.abs(catalase - 0.4) < 0.3);
  });

  it("is inherited by fission and by recombination, also when one parent has no allele", () => {
    const g = encodeTraits(PRESETS.scavenger!);
    const rng = new Rng(9);
    const kids = Array.from({ length: 200 }, () => mutate({ ...g, catalase: 0.7 }, 0.03, rng).genome.catalase!);
    near(mean(kids), 0.7, 0.02, "children stay near the parent");
    for (const [p, q] of [[{ ...g, catalase: 0.7 }, g], [g, { ...g, catalase: 0.7 }]] as const) near(recombine(p, q, 0, rng).catalase!, 0.7, 1e-12, "child");
    assert.equal(recombine(g, g, 0.05, rng).catalase, undefined);
  });

  it("repeated H₂O₂ selects for it on every seed; a trace on the same schedule does not", () => {
    const shift = (seed: number, amount: number) => {
      const w = lab(seed);
      let founders = Number.NaN;
      for (let t = 0; t < 4; t++) {
        dose(w, "peroxide", amount);
        run(w, 10);
        if (t === 0) founders = mean(alleles(w));
        run(w, 140);
      }
      assert.ok(w.living() > 0, `seed ${seed}: survivors`);
      return mean(alleles(w)) - founders;
    };
    for (const seed of [1, 2, 3, 4]) {
      const [stress, trace] = [shift(seed, 0.2), shift(seed, 1e-9)];
      assert.ok(stress > 0.05, `seed ${seed}: ${stress}`);
      assert.ok(trace < 0.03, `seed ${seed}, trace: ${trace}`);
    }
  });

  it("keeps the oxygen book closed and is saved and continued exactly", () => {
    const a = lab(6);
    dose(a, "peroxide", 0.15);
    run(a, 200);
    near(a.conservation().oxygen.residual, 0, 1e-9, "O2");
    near(a.reagentBalance()!.peroxide, 0, 1e-12, "H2O2 ledger");
    const b = new World(999);
    assert.equal(b.applyCapture(json(a)), true);
    run(a, 200);
    run(b, 200);
    assert.ok(alleles(a).every(Number.isFinite));
    assert.equal(json(b), json(a));
  });
});

describe("Phase 18: lab presets", () => {
  const all = new Map(presetList().map((p) => [p.id, p]));
  const final = (id: string) => runToEnd(all.get(id)!).replicates[0]!.final;

  it("adds its presets and keeps the experimentHash of all 57 earlier ones", () => {
    const pinned = JSON.parse(readFileSync(new URL("../lab/preset-hashes-57.fixture.json", import.meta.url), "utf8")) as Record<string, string>;
    assert.equal(Object.keys(pinned).length, 57);
    for (const [id, hash] of Object.entries(pinned)) assert.equal(experimentHash(all.get(id)!), hash, id);
    assert.equal(all.size, 57 + PHASE18_PRESET_IDS.length);
    for (const id of PHASE18_PRESET_IDS) {
      assert.ok(!(id in pinned), id);
      assert.deepEqual(validate(all.get(id)!).filter((x) => x.code === "NUMERICAL_ERROR"), [], id);
    }
  });

  it("pH: acid kills, bicarbonate saves, base raises pH", () => {
    const [control, acid, buffered, base] = ["ph-control", "ph-acid", "ph-acid-buffered", "ph-base"].map(final);
    assert.ok(acid!.pH! < 5 && acid!.population! < control!.population!);
    assert.ok(buffered!.pH! > 7 && buffered!.population! >= 0.8 * control!.population!);
    assert.ok(base!.pH! > 9);
  });

  it("H₂O₂: high doses kill, and the selection pair separates", () => {
    const n = [0, 0.2, 0.6].map((d) => final(`peroxide-dose-${d}`).population!);
    assert.ok(n[0]! > n[1]! && n[1]! > n[2]!, `${n}`);
    const [stress, trace] = [final("catalase-selection"), final("catalase-selection-control")];
    assert.ok(stress.catalase! > trace.catalase! + 0.05 && stress.population! < trace.population!);
  });

  it("EDTA: full dose restores the control, half a dose leaves copper and damage, no EDTA kills", () => {
    const [full, half, none, control] = ["edta-rescue", "edta-half", "edta-copper-only", "edta-control"].map(final);
    assert.ok(full!.copper! < 1e-3 && full!.population! >= 0.8 * control!.population!);
    assert.ok(half!.copper! > 0.01 && half!.cellDamage! > full!.cellDamage! + 0.1);
    near(half!.copperChelated!, 0.15, 0.01, "1 : 1");
    assert.ok(none!.population! <= 0.25 * control!.population!);
  });
});
