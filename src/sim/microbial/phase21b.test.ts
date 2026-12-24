import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ARCHAEA_TOLERANCE, toleranceOf, YEAST_TOLERANCE, type Tolerance } from "../chemistry/phase21.ts";
import { assimilate, type AssimilationInput } from "../chemistry/metabolism.ts";
import { allPresets, presetById, presetList } from "../lab/presets.ts";
import { PHASE21B_PRESET_IDS } from "../lab/presets-phase21.ts";
import { runToEnd, validate } from "../lab/runner.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import { inferDomain } from "../world/shared.ts";
import { NEW_SPECIES } from "../world/species21.ts";
import { hostsVirus } from "./euk-virus.ts";

type Name = "scavenger" | "algae" | "archaeon" | "yeast";
type Controls = Parameters<World["applyLabControls"]>[0];

const BASE: Controls = { temperatureC: 20, salt: 0.18, organic: 0.7, nitrogen: 0.6, phosphorus: 0.4, oxygen: 0.72, evaporate: false, phageCount: 0, isolate: true, populations: [] };
const live = (w: World) => w.orgs.filter((o) => !o.dead);

/** 16 cells of one kind alone in a closed drop. */
function drop(name: Name, seed = 1, controls: Partial<Controls> = {}) {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  w.applyLabControls({ ...BASE, populations: [{ preset: name, count: 16 }], ...controls });
  return w;
}

function run(w: World, seconds: number) {
  for (let i = 0; i < seconds * 10; i++) w.step(0.1);
  return w;
}

/** How many of the first 16 cells are alive and awake, over three seeds. */
function awake(name: Name, seconds: number, controls: Partial<Controls>, dose?: [Parameters<World["addSubstanceUniform"]>[0], number]) {
  let n = 0;
  for (const seed of [1, 2, 3]) {
    const w = drop(name, seed, controls);
    if (dose) w.addSubstanceUniform(...dose);
    const first = [...w.orgs];
    run(w, seconds);
    n += first.filter((o) => !o.dead && !o.dormant).length;
  }
  return n;
}

const cell = (tolerance?: Tolerance, over: { solids?: number; pH?: number; temperatureC?: number } = {}): AssimilationInput => ({
  photo: 0.02, scavenge: 0.7, filter: 0.06, hunt: 0.06, speed: 0.3, size: 0.3, armor: 0.5, life: 0.6, mutate: 0.3, school: 0.1, venom: 0.04, latch: 0.04, graze: 0.08, sip: 0.05,
  light: 0.5, zUm: 200, heightUm: 600, turbidity: 0, mineralFactor: 1, temperatureC: over.temperatureC ?? 20,
  medium: { oxygen: 0.72, co2: 0.3, doc: 0.4, nitrogen: 0.4, phosphorus: 0.3, solids: over.solids ?? 0.1, pH: over.pH ?? 7.6 },
  favored: false, dormant: false, weatherSnow: false, lightPower: 1, headcount: 20, latchers: 0, venoms: 0, toxinCost: 0, limitation: "multiplicative",
  ...(tolerance ? { tolerance } : {}),
});

describe("Phase 21B: the older worlds know nothing of the new species", () => {
  it("they are not in PRESETS, not in the starting pond and leave no key in a save", () => {
    assert.ok(!("archaeon" in PRESETS) && !("yeast" in PRESETS));
    const w = new World(7);
    run(w, 5);
    assert.ok(w.orgs.every((o) => o.domain !== "archaea" && !("form" in o)));
    assert.ok(!JSON.stringify(w.capture()).includes('"form"'));
    assert.equal(toleranceOf("prokaryote"), undefined);
    assert.equal(toleranceOf("eukaryote"), undefined);
  });

  it("an old save without domains never turns a cell into an archaeon", () => {
    for (const s of Object.values(NEW_SPECIES)) assert.notEqual(inferDomain(s.genome), "archaea");
  });
});

describe("Phase 21B: tolerance and its price (A034, A035)", () => {
  it("both species feel salt and acid less than a common cell; only archaea do not feel 40 °C", () => {
    const stress = (t: Tolerance | undefined, over: Parameters<typeof cell>[1]) => assimilate(cell(t, over), 1, 30).state;
    for (const t of [ARCHAEA_TOLERANCE, YEAST_TOLERANCE]) {
      assert.ok(stress(t, { solids: 0.8 }).osmoticStress < stress(undefined, { solids: 0.8 }).osmoticStress);
      assert.ok(stress(t, { pH: 4.2 }).pHStress < stress(undefined, { pH: 4.2 }).pHStress);
    }
    assert.ok(stress(ARCHAEA_TOLERANCE, { solids: 0.8 }).osmoticStress < stress(YEAST_TOLERANCE, { solids: 0.8 }).osmoticStress);
    assert.equal(stress(ARCHAEA_TOLERANCE, { temperatureC: 40 }).temperatureStress, 0);
    assert.equal(stress(YEAST_TOLERANCE, { temperatureC: 40 }).temperatureStress, stress(undefined, { temperatureC: 40 }).temperatureStress);
  });

  it("in ordinary water the same cell with a tolerance earns less", () => {
    const rate = (t?: Tolerance) => assimilate(cell(t), 1, 30).energyRate;
    assert.ok(rate(ARCHAEA_TOLERANCE) < rate(YEAST_TOLERANCE) && rate(YEAST_TOLERANCE) < rate());
  });
});

describe("Phase 21B: who lives where, three seeds of 16 cells", () => {
  it("salt 0.6: archaea and yeast outlive bacteria", () => {
    const bacteria = awake("scavenger", 40, { salt: 0.6 });
    for (const name of ["archaeon", "yeast"] as const) assert.ok(awake(name, 40, { salt: 0.6 }) > bacteria, name);
  });

  it("salt 1: archaea stay awake, all the others are at rest", () => {
    assert.ok(awake("archaeon", 40, { salt: 1 }) > 0);
    for (const name of ["scavenger", "yeast", "algae"] as const) assert.equal(awake(name, 40, { salt: 1 }), 0, name);
  });

  it("acid water: archaea and yeast outlive bacteria and algae", () => {
    const acid: ["acid", number] = ["acid", 0.6];
    const common = Math.max(awake("scavenger", 40, {}, acid), awake("algae", 40, {}, acid));
    for (const name of ["archaeon", "yeast"] as const) assert.ok(awake(name, 40, {}, acid) > common, name);
  });

  it("40 °C for 15 s: only archaea are unhurt, and later they still die of age", () => {
    const hot = { temperatureC: 40 };
    const archaea = awake("archaeon", 15, hot);
    for (const name of ["scavenger", "yeast", "algae"] as const) assert.ok(archaea > awake(name, 15, hot), name);
    const w = drop("archaeon", 1, hot);
    const first = [...w.orgs];
    run(w, 40);
    assert.ok(first.every((o) => o.heatHurt === 0) && first.some((o) => o.dead));
  });
});

describe("Phase 21B: yeast", () => {
  it("every daughter is yeast, made by budding, and starts smaller than the mother", () => {
    const w = drop("yeast");
    w.addSubstanceUniform("glucose", 0.5);
    const known = new Set(w.orgs.map((o) => o.id));
    let born = 0;
    for (let i = 0; i < 400; i++) {
      w.step(0.1);
      for (const o of w.orgs) {
        if (known.has(o.id)) continue;
        known.add(o.id);
        born++;
        assert.ok(o.form === "yeast" && o.domain === "eukaryote" && o.genes.mode === "budding");
        const mother = w.find(o.parentId);
        if (mother && !mother.dead) assert.ok(o.structuralC < mother.structuralC);
      }
    }
    assert.ok(born > 0);
  });

  it("without oxygen it ferments: the pathway switches, carbon dioxide rises, energy is lower than in air", () => {
    const air = run(drop("yeast"), 15);
    const none = drop("yeast", 1, { oxygen: 0.02 });
    const before = none.snapshot().medium.co2;
    run(none, 15);
    assert.ok(live(none).length > 0 && live(none).every((o) => o.phys.pathway === "alternative"));
    assert.ok(none.snapshot().medium.co2 > before);
    const energy = (w: World) => live(w).reduce((a, o) => a + o.energy, 0) / live(w).length;
    assert.ok(energy(none) < energy(air));
  });
});

describe("Phase 21B: kinds do not mix", () => {
  it("neither species is a host for phages or for the viruses of complex cells", () => {
    for (const kind of ["enveloped", "giant"] as const) {
      assert.ok(hostsVirus(kind, { domain: "eukaryote", engulf: 1 }));
      assert.ok(!hostsVirus(kind, { domain: "eukaryote", engulf: 1, walled: true }));
      assert.ok(!hostsVirus(kind, { domain: "archaea", engulf: 1 }));
    }
    for (const name of ["archaeon", "yeast"] as const) {
      const w = drop(name);
      w.releasePhages(40, CX, CY);
      assert.equal(w.releaseViruses("enveloped", 20, CX, CY), 0, name);
      for (let i = 0; i < 100; i++) {
        w.step(0.1);
        assert.ok(w.orgs.every((o) => !o.infection), name);
      }
    }
  });

  it("descendants of a mixed drop keep the kind of their founder", () => {
    const w = drop("yeast", 2, { populations: [{ preset: "yeast", count: 8 }, { preset: "archaeon", count: 8 }, { preset: "algae", count: 8 }] });
    w.addSubstanceUniform("glucose", 0.5);
    const kind = new Map(w.orgs.map((o) => [o.id, `${o.domain}/${o.form ?? ""}`]));
    let born = 0;
    for (let i = 0; i < 400; i++) {
      w.step(0.1);
      for (const o of w.orgs) {
        if (kind.has(o.id)) continue;
        kind.set(o.id, `${o.domain}/${o.form ?? ""}`);
        born++;
        assert.equal(kind.get(o.id), kind.get(o.parentId));
      }
    }
    assert.ok(born > 0);
  });
});

describe("Phase 21B: save and matter", () => {
  it("a saved drop with both species goes on exactly, and an unknown form is dropped", () => {
    const w = drop("yeast", 3, { populations: [{ preset: "yeast", count: 8 }, { preset: "archaeon", count: 8 }] });
    w.addSubstanceUniform("glucose", 0.5);
    run(w, 10);
    const copy = new World(1);
    assert.ok(copy.applyCapture(JSON.stringify(w.capture())));
    assert.equal(JSON.stringify(copy.capture()), JSON.stringify(w.capture()));
    run(w, 10);
    run(copy, 10);
    assert.equal(JSON.stringify(copy.capture()), JSON.stringify(w.capture()));
    const raw = JSON.parse(JSON.stringify(w.capture())) as { orgs: { form?: string }[] };
    for (const o of raw.orgs) if (o.form) o.form = "mould";
    const other = new World(1);
    assert.ok(other.applyCapture(JSON.stringify(raw)));
    assert.ok(other.orgs.every((o) => o.form === undefined));
  });

  it("carbon, nitrogen, phosphorus and oxygen close to 1e-9 in salt, heat and without oxygen", () => {
    for (const name of ["archaeon", "yeast"] as const) {
      for (const controls of [{ salt: 0.6 }, { temperatureC: 40 }, { oxygen: 0.02 }]) {
        const c = run(drop(name, 4, controls), 20).conservation();
        for (const k of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(c[k].residual) < 1e-9, `${name} ${k} ${c[k].residual}`);
      }
    }
  });
});

describe("Phase 21B: lab presets", () => {
  it("adds six presets next to the 74 earlier ones and names the assumptions", () => {
    assert.equal(presetList().length, 74);
    const ids = allPresets().map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of PHASE21B_PRESET_IDS) assert.deepEqual(validate(presetById(id)!).filter((x) => x.code === "NUMERICAL_ERROR"), [], id);
    for (const id of ["A034", "A035"]) assert.ok(ASSUMPTIONS.some((a) => a.id === id), id);
  });

  it("over 4 seeds each pair goes the way its hypothesis says", () => {
    const mean = (id: string, m: string) => {
      const rows = runToEnd({ ...presetById(id)!, replicates: 4 }).replicates;
      for (const r of rows) assert.ok(Math.abs(r.final.carbonGap!) < 1e-9, id);
      return rows.reduce((a, r) => a + r.final[m]!, 0) / rows.length;
    };
    assert.ok(mean("salt-archaea", "population") > mean("salt-bacteria", "population"));
    assert.ok(mean("heat-archaea", "population") > mean("heat-bacteria", "population"));
    assert.ok(mean("yeast-no-oxygen", "cellEnergy") < mean("yeast-air", "cellEnergy"));
  });
});
