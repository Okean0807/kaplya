import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Domain } from "../chemistry/phase12.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import { tryUptake } from "../world/hgt.ts";
import { birthFrom } from "../world/reproduction.ts";
import { allPresets, presetById, presetList } from "../lab/presets.ts";
import { PHASE21A_PRESET_IDS } from "../lab/presets-phase21.ts";
import { runToEnd, validate } from "../lab/runner.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { hostsVirus, stepViruses, virusEntryProbability, virusGenome } from "./euk-virus.ts";
import { Rng } from "../physics/rng.ts";
import { infectionProbability, type PhageHost } from "./phage.ts";
import type { PhageGenome, VirusKind } from "./types.ts";

const genome = (receptor: number): PhageGenome => ({ receptor, breadth: 1, adsorption: 3, latent: 1, burst: 20, decay: 0.005, prefers: -1, locus: 3, snippet: 0.4 });
const live = (w: World) => w.orgs.filter((o) => !o.dead);

/** Closed drop with only the given cells, on a tight ring, and a cloud of phages that fit their receptor. */
function drop(seed: number, preset: keyof typeof PRESETS, phages: number) {
  const w = new World(seed);
  w.setMode("laboratory");
  w.setProtocolLock(true);
  w.orgs.length = 0;
  for (const k of ["spores", "detritus", "nectar", "toxins", "puffs", "parcels"] as const) w[k].length = 0;
  w.microbes.clear();
  for (let i = 0; i < 10; i++) w.sow(PRESETS[preset], CX + 50 * Math.cos(i * 0.628), CY + 50 * Math.sin(i * 0.628));
  w.markBooks();
  if (phages > 0) w.releasePhages(phages, CX, CY);
  for (const p of w.microbes.phages) p.genome = genome(live(w)[0]!.armor);
  return w;
}

function infectedIn(w: World, steps: number) {
  const seen = new Set<number>();
  for (let i = 0; i < steps; i++) {
    w.step(0.1);
    for (const o of w.orgs) if (o.infection) seen.add(o.id);
  }
  return seen.size;
}

describe("Phase 21A: a bacteriophage needs a bacterium", () => {
  it("the same cell can be infected as a prokaryote and cannot as a eukaryote", () => {
    const host = (domain?: Domain): PhageHost => ({
      id: 1, x: 0, y: 0, radius: 8, lineage: 1, dead: false, armor: 0.3, defence: 0, dormant: false, toxinStress: 0, energy: 30, infection: null, lysogenic: false,
      ...(domain ? { domain } : {}),
    });
    const g = genome(0.3);
    assert.ok(infectionProbability(g, host("prokaryote"), 0.1) > 0);
    assert.equal(infectionProbability(g, host("prokaryote"), 0.1), infectionProbability(g, host(), 0.1));
    assert.equal(infectionProbability(g, host("eukaryote"), 0.1), 0);
  });

  it("in a drop, phages infect bacteria and never complex cells", () => {
    for (const seed of [1, 2, 3]) {
      assert.ok(infectedIn(drop(seed, "scavenger", 60), 60) > 0, `seed ${seed}: bacteria`);
      for (const preset of ["algae", "grazer"] as const) assert.equal(infectedIn(drop(seed, preset, 60), 60), 0, `seed ${seed}: ${preset}`);
    }
  });

  it("carriers of host genes leave only bacteria and enter only bacteria", () => {
    const run = (donor: "scavenger" | "grazer", taker: "scavenger" | "grazer") => {
      const w = drop(5, donor, 0);
      const from = live(w)[0]!;
      for (let i = 0; i < 200; i++) w.shedGenes(from, true);
      const shed = w.parcels.filter((p) => p.kind === "phage").length;
      const to = live(drop(5, taker, 0))[0]!;
      w.parcels.length = 0;
      w.spawnParcel(from, "phage", 8, 1);
      const parcel = { ...w.parcels[0]!, donor: { ...to }, donorLineage: -7 };
      let taken = 0;
      for (let i = 0; i < 400; i++) if (tryUptake(w, to, parcel, 0.1)) taken++;
      return { shed, taken };
    };
    const bacteria = run("scavenger", "scavenger");
    assert.ok(bacteria.shed > 0 && bacteria.taken > 0, JSON.stringify(bacteria));
    const complex = run("grazer", "grazer");
    assert.deepEqual(complex, { shed: 0, taken: 0 });
    assert.equal(run("scavenger", "grazer").taken, 0);
  });

  it("a complex cell infected in an old save ends that cycle and passes no phage to its daughters", () => {
    const w = drop(7, "grazer", 0);
    const [sick, carrier] = live(w);
    sick!.infection = { genome: genome(0.3), elapsed: 0, lysogenic: false };
    carrier!.infection = { genome: genome(0.3), elapsed: 0, lysogenic: true };
    carrier!.lysogenic = true;
    const back = new World(1);
    assert.ok(back.applyCapture(JSON.stringify(w.capture())));
    const parent = back.find(carrier!.id)!;
    assert.equal(parent.infection!.lysogenic, true, "the save keeps the infection");
    const child = birthFrom(back, parent);
    assert.equal(child.infection, null);
    assert.equal(child.lysogenic, false);
    for (let i = 0; i < 20; i++) back.step(0.1);
    const old = back.find(sick!.id);
    assert.ok(!old || old.dead, "the old cycle still ends in lysis");
  });

  it("C, N, P and O₂ stay closed through lysis", () => {
    for (const seed of [1, 2, 3]) {
      const w = drop(seed, "scavenger", 60);
      assert.ok(infectedIn(w, 100) > 0);
      const c = w.conservation();
      for (const k of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(c[k].residual) < 1e-9, `seed ${seed} ${k} ${c[k].residual}`);
    }
  });
});

const bridge = (seed: number) => {
  const r = new Rng(seed);
  return { next: () => r.next(), gauss: () => r.gauss() };
};
const cell = (over: Partial<PhageHost> = {}): PhageHost => ({
  id: 1, x: 10, y: 10, radius: 8, lineage: 1, dead: false, armor: 0.3, defence: 0, dormant: false, toxinStress: 0, energy: 40, infection: null, lysogenic: false, domain: "eukaryote", engulf: 0.8, ...over,
});
const KINDS: VirusKind[] = ["enveloped", "giant"];

describe("Phase 21A: viruses of complex cells (A033)", () => {
  it("both need a complex cell; the giant one also needs a cell that swallows food", () => {
    for (const kind of KINDS) for (const domain of ["prokaryote", undefined] as const) assert.equal(hostsVirus(kind, { domain, engulf: 1 }), false);
    assert.equal(hostsVirus("enveloped", { domain: "eukaryote", engulf: 0 }), true);
    assert.equal(hostsVirus("giant", { domain: "eukaryote", engulf: 0 }), false);
    assert.equal(hostsVirus("giant", { domain: "eukaryote", engulf: 0.8 }), true);
  });

  it("the enveloped virus enters by the receptor, against a defence; the giant one by feeding, not into a sleeping cell", () => {
    const env: PhageGenome = { ...virusGenome("enveloped", { armor: 0.3, lineage: 1 }, bridge(1)), receptor: 0.3 };
    const p = (g: PhageGenome, over: Partial<PhageHost>) => virusEntryProbability(g, cell(over), 0.1);
    assert.ok(p(env, {}) > p({ ...env, receptor: 0.9 }, {}));
    assert.ok(p({ ...env, receptor: 0.3 }, { armor: 0.3 }) > p({ ...env, receptor: 0.9 }, { armor: 0.9 }), "a thicker cover protects at the same match");
    const giant = virusGenome("giant", { armor: 0.3, lineage: 1 }, bridge(2));
    assert.ok(p(giant, { engulf: 0.9 }) > p(giant, { engulf: 0.5 }));
    assert.equal(p(giant, { dormant: true }), 0);
  });

  it("the enveloped virus leaves a living cell that pays energy; the giant one leaves only by killing", () => {
    const run = (kind: VirusKind) => {
      const h = cell({ infection: { genome: virusGenome(kind, { armor: 0.3, lineage: 1 }, bridge(3)), elapsed: 0, lysogenic: false } });
      const rng = bridge(4);
      let nextId = 1;
      let early = 0;
      let total = 0;
      for (let t = 0; t < 40; t += 0.05) {
        const alive = !h.dead;
        const r = stepViruses({ viruses: [], hosts: [h], dt: 0.05, rng, nextId });
        nextId = r.nextId;
        if (alive && !h.dead) early += r.viruses.length;
        total += r.viruses.length;
      }
      return { early, total, dead: h.dead, energy: h.energy };
    };
    const env = run("enveloped");
    assert.ok(env.early > 3 && env.early === env.total && !env.dead && env.energy < 40, JSON.stringify(env));
    const giant = run("giant");
    assert.ok(giant.early === 0 && giant.total >= 2 && giant.dead, JSON.stringify(giant));
  });

  it("in a drop: complex cells are infected, bacteria never, algae not by the giant virus", () => {
    const infected = (preset: "scavenger" | "algae" | "grazer", kind: VirusKind, seed: number) => {
      const w = drop(seed, "grazer", 0);
      w.releaseViruses(kind, 40, CX, CY);
      const cloud = w.capture().phages;
      const target = drop(seed, preset, 0);
      target.microbes.restore(cloud);
      return infectedIn(target, 100);
    };
    for (const seed of [1, 2, 3]) {
      for (const kind of KINDS) {
        assert.ok(infected("grazer", kind, seed) > 0, `seed ${seed} ${kind}`);
        assert.equal(infected("scavenger", kind, seed), 0);
      }
      assert.equal(infected("algae", "giant", seed), 0);
    }
    assert.equal(drop(1, "scavenger", 0).releaseViruses("enveloped", 10, CX, CY), 0, "no host, nothing released");
  });

  it("no sleeping form and no transfer to daughters", () => {
    for (const kind of KINDS) {
      const w = drop(4, "grazer", 0);
      const parent = live(w)[0]!;
      parent.infection = { genome: virusGenome(kind, parent, bridge(5)), elapsed: 5, lysogenic: false };
      assert.equal(birthFrom(w, parent).infection, null);
      w.releaseViruses(kind, 40, CX, CY);
      for (let i = 0; i < 60; i++) {
        w.step(0.1);
        assert.ok(w.orgs.every((o) => !o.infection?.lysogenic));
      }
    }
  });

  it("a save in the middle of infection continues exactly; a drop without these viruses saves no new key", () => {
    for (const kind of KINDS) {
      const w = drop(6, "grazer", 0);
      w.releaseViruses(kind, 40, CX, CY);
      assert.ok(infectedIn(w, 60) > 0);
      const copy = new World(99);
      assert.ok(copy.applyCapture(JSON.stringify(w.capture())));
      for (let i = 0; i < 250; i++) {
        w.step(0.1);
        copy.step(0.1);
      }
      assert.equal(JSON.stringify(copy.capture()), JSON.stringify(w.capture()), kind);
      const c = w.conservation();
      for (const k of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(c[k].residual) < 1e-9, `${kind} ${k} ${c[k].residual}`);
    }
    const plain = new World(7);
    for (let i = 0; i < 30; i++) plain.step(0.1);
    assert.ok(plain.microbes.phages.length > 0 && plain.microbes.phages.every((p) => !("kind" in p.genome)));
    assert.ok(!("viruses" in plain.snapshot().microbial));
  });

  it("a particle of an unknown kind in a save is dropped", () => {
    const w = drop(6, "grazer", 0);
    w.releaseViruses("giant", 3, CX, CY);
    const raw = JSON.parse(JSON.stringify(w.capture())) as { phages: { genome: { kind: string } }[] };
    raw.phages[0]!.genome.kind = "prion";
    const copy = new World(1);
    assert.ok(copy.applyCapture(JSON.stringify(raw)));
    assert.equal(copy.microbes.phages.length, 2);
  });
});

describe("Phase 21A: lab presets", () => {
  it("adds four presets next to the 74 earlier ones", () => {
    assert.equal(presetList().length, 74);
    const ids = allPresets().map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const id of PHASE21A_PRESET_IDS) assert.deepEqual(validate(presetById(id)!).filter((x) => x.code === "NUMERICAL_ERROR"), [], id);
    for (const id of ["A032", "A033"]) assert.ok(ASSUMPTIONS.some((a) => a.id === id), id);
  });

  it("over 6 seeds: only the viruses of complex cells infect; the enveloped one takes energy; carbon closes", () => {
    const run = (id: string) => runToEnd({ ...presetById(id)!, replicates: 6 }).replicates;
    const peak = (rows: ReturnType<typeof run>, m: string) => rows.map((r) => Math.max(...r.series.find((s) => s.measurementId === m)!.points.map((p) => p.value)));
    // the `lysis` reading is a short window and may miss a burst between two samples, so deaths are counted from the journal
    const lysed = (r: ReturnType<typeof run>[number]) => r.events.filter((x) => x.type === "DEATH" && x.data?.detail === "lysis").length;
    const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    const [none, giant, env, phage] = PHASE21A_PRESET_IDS.map(run);
    assert.ok(peak(none!, "infected").every((v) => v === 0) && peak(phage!, "infected").every((v) => v === 0));
    assert.ok(peak(giant!, "infected").every((v) => v > 0) && giant!.every((r) => lysed(r) > 0));
    assert.ok(peak(env!, "infected").every((v) => v > 0) && env!.every((r) => lysed(r) === 0));
    // Phase 23 (rule 8a): the energy of all cells over the whole run, in the mean and in at least 5 drops of 6. The old reading,
    // the mean energy per cell at the last moment, saw only the 4-6 cells that outlived the wave of age deaths.
    const total = (r: ReturnType<typeof run>[number]) => {
      const values = (m: string) => r.series.find((s) => s.measurementId === m)!.points.map((p) => p.value);
      const cells = values("population");
      return mean(values("cellEnergy").map((e, i) => e * cells[i]!));
    };
    assert.ok(mean(env!.map(total)) < mean(none!.map(total)), `${mean(env!.map(total))} against ${mean(none!.map(total))}`);
    assert.ok(env!.filter((r, i) => total(r) < total(none![i]!)).length >= 5);
    for (const rows of [none!, giant!, env!, phage!]) for (const r of rows) assert.ok(Math.abs(r.final.carbonGap!) < 1e-9);
  });
});
