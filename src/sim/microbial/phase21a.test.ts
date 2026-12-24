import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Domain } from "../chemistry/phase12.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import { tryUptake } from "../world/hgt.ts";
import { birthFrom } from "../world/reproduction.ts";
import { infectionProbability, type PhageHost } from "./phage.ts";
import type { PhageGenome } from "./types.ts";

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
