import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fnv1a } from "../../sim/lab/hash.ts";
import type { Organism } from "../../sim/world/shared.ts";
import { World } from "../../sim/world.ts";
import { readCellDetails } from "../../ui/inspect.ts";
import { readXrayState, xrayReadings } from "../../ui/xray-state.ts";
import { buildFlagellate } from "./flagellate.ts";
import { LiveParts } from "./live.ts";
import { Workshop } from "./paint.ts";
import { planOf } from "./plan.ts";
import { buildProkaryote } from "./prokaryote.ts";
import { CAPACITY, visualOf, type Visual } from "./visual.ts";

const CALM = { dna: 0, growth: 0, stress: 0, repair: 0, eps: 0, translation: 0 };

/** A cell with nothing going on, so that one changed field shows alone. */
function calm(domain: "prokaryote" | "eukaryote", photo = false) {
  const w = new World(7);
  const cell = w.orgs.find((o) => o.domain === domain && o.photo >= 0.4 === photo)!;
  cell.mol = { ...CALM };
  cell.phys = { ...cell.phys, ros: 0, damage: 0, pathway: "aerobic", limitO2: 0, limitLight: 0 };
  cell.energy = 0;
  Object.assign(cell, { reduced: 0, reducedN: 0, reducedP: 0, hypoxia: 0, osmoticHurt: 0, toxinStress: 0, wound: 0 });
  cell.infection = null;
  cell.lysogenic = false;
  cell.dormant = false;
  cell.physio = "active";
  if (cell.genes) delete cell.genes.catalase;
  return { w, cell };
}
const look = (w: World, o: Organism) => visualOf(readXrayState(w, readCellDetails(w, o.id)!)!);

/** Flat list of the drawn numbers, to see which of them moved. */
function flat(v: Visual): Record<string, number> {
  const { mrna, levels, signs, ...rest } = v;
  const out: Record<string, number> = { ...rest };
  for (const [k, x] of Object.entries(mrna)) out[`mrna.${k}`] = x;
  for (const [k, x] of Object.entries(levels)) out[`level.${k}`] = x;
  for (const [k, x] of Object.entries(signs)) out[`sign.${k}`] = x;
  return out;
}
const phage = (cell: Organism, lysogenic: boolean) => {
  cell.infection = { elapsed: 5, lysogenic, genome: { latent: 10 } } as unknown as Organism["infection"];
};

/** Field of the model → the parts of the drawing that follow it. Nothing else may move. */
const LINKS: { field: string; set: (o: Organism) => void; moves: string[]; photo?: boolean }[] = [
  { field: "mol.dna", set: (o) => (o.mol!.dna = 12), moves: ["breaks"] },
  { field: "mol.growth", set: (o) => (o.mol!.growth = 0.8), moves: ["mrna.growth"] },
  { field: "mol.stress", set: (o) => (o.mol!.stress = 0.8), moves: ["mrna.stress"] },
  { field: "mol.repair", set: (o) => (o.mol!.repair = 0.8), moves: ["mrna.repair"] },
  { field: "mol.eps", set: (o) => (o.mol!.eps = 0.8), moves: ["mrna.eps", "level.slime"] },
  { field: "mol.translation", set: (o) => (o.mol!.translation = 0.8), moves: ["proteins", "level.ribosome"] },
  { field: "energy", set: (o) => (o.energy = 60), moves: ["atp", "sign.hunger", "pace"] },
  { field: "phys.limitO2", set: (o) => (o.phys.limitO2 = 0.9), moves: ["level.power"] },
  { field: "phys.limitLight", set: (o) => (o.phys.limitLight = 0.9), moves: ["level.leaf"], photo: true },
  { field: "phys.ros", set: (o) => (o.phys.ros = 0.9), moves: ["ros"] },
  { field: "phys.damage", set: (o) => (o.phys.damage = 1.2), moves: ["wounds", "sign.tear"] },
  { field: "wound", set: (o) => (o.wound = 1.2), moves: ["sign.tear"] },
  { field: "reserve", set: (o) => Object.assign(o, { reduced: 1, reducedN: 1, reducedP: 1 }), moves: ["sign.stores"] },
  { field: "hypoxia", set: (o) => (o.hypoxia = 0.8), moves: ["sign.cold"] },
  { field: "osmoticHurt", set: (o) => (o.osmoticHurt = 0.8), moves: ["sign.squeeze"] },
  { field: "toxinStress", set: (o) => (o.toxinStress = 0.8), moves: ["sign.murk"] },
  { field: "genes.catalase", set: (o) => (o.genes!.catalase = 0.7), moves: ["shield", "level.peroxisome"] },
  { field: "infection, lytic", set: (o) => phage(o, false), moves: ["phages", "mrna.phage", "sign.strain"] },
  { field: "infection, lysogenic", set: (o) => phage(o, true), moves: ["prophage"] },
  { field: "physio", set: (o) => (o.physio = "persister"), moves: ["pace"] },
];

describe("the X-ray follows the model", () => {
  for (const link of LINKS) {
    it(`${link.field} → ${link.moves.join(", ")}`, () => {
      const { w, cell } = calm("prokaryote", false);
      const target = link.photo ? calm("eukaryote", true) : { w, cell };
      const before = flat(look(target.w, target.cell));
      link.set(target.cell);
      const after = flat(look(target.w, target.cell));
      assert.deepEqual(Object.keys(after).filter((k) => after[k] !== before[k]).sort(), [...link.moves].sort());
    });
  }

  it("repair needs breaks and energy", () => {
    const { w, cell } = calm("prokaryote");
    cell.mol!.dna = 12;
    assert.equal(look(w, cell).repairs, 0);
    cell.energy = 60;
    assert.ok(look(w, cell).repairs > 0);
    cell.mol!.dna = 0;
    assert.equal(look(w, cell).repairs, 0);
  });

  it("the other pathway puts the mitochondria out", () => {
    const { w, cell } = calm("prokaryote");
    cell.phys.limitO2 = 1;
    assert.equal(look(w, cell).levels.power, 1);
    cell.phys.pathway = "alternative";
    assert.equal(look(w, cell).levels.power, 0);
  });

  it("a real antibiotic stops the ribosomes of a bacterium and leaves its mRNA", () => {
    const w = new World(7);
    for (let i = 0; i < 60; i++) w.step(1 / 30);
    const cell = w.orgs.find((o) => !o.dead && o.domain === "prokaryote")!;
    const before = look(w, cell);
    w.addSubstanceUniform("antibiotic", 0.5 * w.geometry.volumeUl);
    for (let i = 0; i < 150 && !cell.dead; i++) w.step(1 / 30);
    assert.equal(cell.dead, false);
    const after = look(w, cell);
    assert.ok(after.levels.ribosome < before.levels.ribosome * 0.5, `${before.levels.ribosome} → ${after.levels.ribosome}`);
    assert.ok(after.proteins < before.proteins);
    assert.ok(after.mrna.growth + after.mrna.stress + after.mrna.eps > 0);
  });

  it("a real UV pulse breaks the DNA on the drawing", () => {
    const { w, cell } = calm("prokaryote");
    assert.ok(w.uvPulse(cell.x, cell.y, 5, 1) >= 1);
    const v = look(w, cell);
    assert.ok(v.breaks > 20 && v.ros > 0);
  });

  for (const domain of ["prokaryote", "eukaryote"] as const) {
    it(`${domain}: the drawn copies equal the numbers, and a still picture has them at once`, () => {
      const { w, cell } = calm(domain);
      Object.assign(cell.mol!, { dna: 9, growth: 0.5, stress: 0.3, repair: 0.7, eps: 0.4, translation: 0.6 });
      cell.energy = 50;
      cell.phys.ros = 0.7;
      cell.phys.damage = 0.8;
      if (cell.genes) cell.genes.catalase = 0.5;
      phage(cell, false);
      const v = look(w, cell);
      const shop = new Workshop();
      const plan = planOf(readCellDetails(w, cell.id)!, "medium");
      const live = new LiveParts(shop, (domain === "prokaryote" ? buildProkaryote : buildFlagellate)(shop, plan), plan.seed);
      live.update(v, 0, 0.016, true);
      const shield = domain === "prokaryote" ? v.shield : 0;
      const m = v.mrna;
      assert.deepEqual(live.counts(), [v.breaks, v.repairs, m.growth, m.stress, m.repair, m.eps, m.phage, v.proteins, v.atp, v.ros, v.wounds, shield, v.prophage, v.phages, v.phages]);
      assert.equal(shop.uniforms.uTime.value, 0);
      assert.equal(shop.uniforms.levels.ribosome.value, v.levels.ribosome);
      assert.ok(v.breaks <= CAPACITY.breaks);
      shop.dispose();
    });
  }

  it("reading leaves the world as it was", () => {
    const { w } = calm("prokaryote");
    const digest = () => [fnv1a(JSON.stringify(w.capture())), w.rng.state];
    const before = digest();
    for (const o of w.orgs) {
      const state = readXrayState(w, readCellDetails(w, o.id)!)!;
      visualOf(state);
      xrayReadings(state, true);
    }
    assert.deepEqual(digest(), before);
  });
});
