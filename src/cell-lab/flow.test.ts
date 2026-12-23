import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { readCellDetails, type CellDetails } from "../ui/inspect.ts";
import { FLOW_TARGET, createFlow, stepFlow, type MrnaFlow } from "./flow.ts";
import { BODY, NUCLEUS, fitView, genePoint, organelleAt, porePoint, ribosomePoint, shapesFor, toCell, transcriptPoint } from "./layout.ts";
import { applyLabAction, createCellLab, stepCellLab, type CellLab } from "./sim.ts";

const base = new World(7);
for (let i = 0; i < 60; i++) base.step(1 / 30);
const DOMAINS = ["prokaryote", "eukaryote"] as const;
const cellOf = (domain: (typeof DOMAINS)[number]): CellDetails =>
  readCellDetails(base, base.orgs.find((x) => !x.dead && x.domain === domain && x.energy > 25)!.id)!;

function start(domain: (typeof DOMAINS)[number]) {
  const lab = createCellLab(cellOf(domain));
  return { lab, flow: createFlow(lab) };
}
function run(s: { lab: CellLab; flow: MrnaFlow }, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    stepCellLab(s.lab);
    stepFlow(s.flow, s.lab);
  }
}
const bound = (f: MrnaFlow) => f.items.filter((p) => p.stage === "bound");

describe("visible mRNA flow", () => {
  it("keeps a steady stream in an untouched cell", () => {
    for (const domain of DOMAINS) {
      const s = start(domain);
      run(s, 30);
      assert.ok(s.flow.items.length > FLOW_TARGET * 0.5 && s.flow.items.length < FLOW_TARGET * 2, `${domain} ${s.flow.items.length}`);
      assert.ok(s.flow.made > 50);
    }
  });

  it("a transcription block stops new particles and the stream dries up", () => {
    for (const domain of DOMAINS) {
      const s = start(domain);
      run(s, 5);
      applyLabAction(s.lab, { type: "txBlock", level: 1 });
      const made = s.flow.made;
      const before = s.flow.items.length;
      run(s, 14);
      assert.ok(s.flow.made - made <= 1);
      assert.ok(s.flow.items.length <= before * 0.3, `${domain} ${before} → ${s.flow.items.length}`);
    }
  });

  it("a translation block freezes ribosomes while mRNA stays on them", () => {
    for (const domain of DOMAINS) {
      const s = start(domain);
      run(s, 5);
      applyLabAction(s.lab, { type: "tlBlock", level: 1 });
      const before = new Map(bound(s.flow).map((p) => [p.id, p.peptide]));
      run(s, 2);
      const kept = bound(s.flow).filter((p) => before.has(p.id));
      assert.ok(kept.length > 0);
      for (const p of kept) assert.equal(p.peptide, before.get(p.id));
      assert.ok(bound(s.flow).length > FLOW_TARGET * 0.4, `${domain} ${bound(s.flow).length} on ribosomes`);
    }
  });

  it("eukaryotic mRNA passes a nuclear pore, bacterial mRNA is read at the nucleoid", () => {
    const inNucleus = (p: { x: number; y: number }) => Math.hypot((p.x - NUCLEUS.x) / NUCLEUS.rx, (p.y - NUCLEUS.y) / NUCLEUS.ry);
    const e = start("eukaryote");
    run(e, 3);
    const stages = new Set(e.flow.items.map((p) => p.stage));
    assert.ok(stages.has("made") && stages.has("moving") && stages.has("bound"));
    for (const p of e.flow.items) {
      const n = e.lab.genes.length;
      const r = inNucleus(transcriptPoint("eukaryote", p, n));
      assert.ok(p.stage === "made" ? r <= 1.001 : r >= 0.99, `${p.stage} ${r}`);
      if (p.stage === "moving") {
        const exit = transcriptPoint("eukaryote", { ...p, t: 0 }, n);
        assert.ok(Array.from({ length: 8 }, (_, k) => porePoint(k)).some((q) => Math.hypot(q.x - exit.x, q.y - exit.y) < 1e-9));
      }
    }
    const b = start("prokaryote");
    run(b, 3);
    assert.ok(!b.flow.items.some((p) => p.stage === "moving"));
    for (const p of b.flow.items) {
      const g = genePoint("prokaryote", p.gene, b.lab.genes.length);
      const r = ribosomePoint("prokaryote", p, b.lab.genes.length);
      assert.ok(Math.hypot(g.x - r.x, g.y - r.y) < 0.4);
    }
  });
});

describe("cell section geometry", () => {
  it("separates the two domains and keeps organelles inside the cell", () => {
    const ids = Object.fromEntries(DOMAINS.map((d) => [d, new Set(shapesFor(cellOf(d)).map((s) => s.id))]));
    for (const id of ["pores", "er", "golgi", "peroxisome", "vacuole"] as const) {
      assert.ok(ids.eukaryote!.has(id) && !ids.prokaryote!.has(id), id);
    }
    for (const domain of DOMAINS) {
      const { rx, ry } = BODY[domain];
      for (const s of shapesFor(cellOf(domain))) {
        if (s.ring === undefined && s.id !== "flagellum") assert.ok(Math.hypot(s.x / rx, s.y / ry) < 0.95, s.id);
      }
      for (let g = 0; g < 24; g++) {
        const p = genePoint(domain, g, 24);
        assert.equal(organelleAt(shapesFor(cellOf(domain)), p), "dna");
      }
    }
  });

  it("every organelle can be hit by a tap at 375 px", () => {
    const fit = fitView(343, 260);
    for (const domain of DOMAINS) {
      const shapes = shapesFor(cellOf(domain));
      const seen = new Set<string>();
      for (let x = 0; x < 343; x += 2) for (let y = 0; y < 260; y += 2) seen.add(organelleAt(shapes, toCell(fit, x, y)) ?? "");
      for (const s of shapes) assert.ok(seen.has(s.id), `${domain} ${s.id}`);
    }
  });
});
