import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import { LOCI } from "../sim/genetics/genome.ts";
import { fnv1a } from "../sim/lab/hash.ts";
import { World } from "../sim/world.ts";
import { readCellDetails, type CellDetails } from "../ui/inspect.ts";
import { GENE_PRODUCT } from "./genes.ts";
import {
  applyLabAction,
  createCellLab,
  dnaIntegrity,
  mrnaTotal,
  proteinTotal,
  stepCellLab,
  type CellLab,
  type LabAction,
} from "./sim.ts";

const base = new World(7);
for (let i = 0; i < 60; i++) base.step(1 / 30);

function cellOf(domain: "prokaryote" | "eukaryote"): CellDetails {
  const o = base.orgs.find((x) => !x.dead && x.domain === domain && x.energy > 25);
  assert.ok(o, domain);
  return readCellDetails(base, o.id)!;
}
const DOMAINS = ["prokaryote", "eukaryote"] as const;
const run = (lab: CellLab, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 30); i++) stepCellLab(lab);
  return lab;
};

describe("Cell Lab engine", () => {
  it("has a product for every locus of the model and starts from the real cell", () => {
    for (const locus of LOCI) assert.ok(GENE_PRODUCT[locus], locus);
    for (const domain of DOMAINS) {
      const d = cellOf(domain);
      const lab = createCellLab(d);
      assert.equal(lab.domain, domain);
      assert.equal(lab.genes.length, 24);
      for (const l of d.loci) {
        const g = lab.genes.find((x) => x.locus === l.locus)!;
        assert.deepEqual([g.allele, g.expression, g.present, g.known], [l.allele, l.expression, l.present, true]);
      }
      const known = d.loci.some((l) => l.locus === "catalase");
      assert.equal(lab.genes.find((g) => g.locus === "catalase")!.known, known);
    }
  });

  it("repeats exactly for the same cell and the same actions", () => {
    const play = () => {
      const lab = createCellLab(cellOf("eukaryote"));
      applyLabAction(lab, { type: "uv", level: 0.8 });
      run(lab, 5);
      applyLabAction(lab, { type: "infect" });
      return JSON.stringify(run(lab, 10));
    };
    assert.equal(play(), play());
  });

  it("an untouched cell stays near its start", () => {
    for (const domain of DOMAINS) {
      const lab = run(createCellLab(cellOf(domain)), 60);
      assert.ok(lab.alive);
      assert.ok(mrnaTotal(lab) > 0.75 * lab.startMrna, `${domain} mRNA`);
      assert.ok(proteinTotal(lab) > 0.75 * lab.startProtein, `${domain} protein`);
    }
  });

  it("a transcription block empties mRNA before protein", () => {
    for (const domain of DOMAINS) {
      const lab = createCellLab(cellOf(domain));
      applyLabAction(lab, { type: "txBlock", level: 1 });
      run(lab, 6);
      const m = mrnaTotal(lab) / lab.startMrna;
      const p = proteinTotal(lab) / lab.startProtein;
      assert.ok(m < 0.6 && m < p - 0.1, `${domain}: mRNA ${m}, protein ${p}`);
    }
  });

  it("a translation block lowers protein while mRNA stays", () => {
    for (const domain of DOMAINS) {
      const lab = createCellLab(cellOf(domain));
      applyLabAction(lab, { type: "tlBlock", level: 1 });
      run(lab, 6);
      const m = mrnaTotal(lab) / lab.startMrna;
      const p = proteinTotal(lab) / lab.startProtein;
      assert.ok(m > 0.75 && p < 0.65, `${domain}: mRNA ${m}, protein ${p}`);
    }
  });

  it("UV breaks DNA, broken genes are silent, and repair closes the breaks", () => {
    const lab = createCellLab(cellOf("prokaryote"));
    applyLabAction(lab, { type: "uv", level: 1 });
    run(lab, 2);
    assert.ok(lab.lesions.length >= 2, `${lab.lesions.length} breaks`);
    assert.ok(dnaIntegrity(lab) < 1);
    for (const l of lab.lesions) assert.equal(lab.genes[l.gene]!.tx, 0);
    const worst = lab.lesions.length;
    run(lab, 40);
    assert.ok(lab.alive && lab.lesions.length < worst && lab.repaired > 0);
  });

  it("catalase lowers the DNA damage of H₂O₂", () => {
    const damage = (control: "off" | "high") => {
      let sum = 0;
      for (const domain of DOMAINS) {
        for (let seed = 1; seed <= 10; seed++) {
          const lab = createCellLab(cellOf(domain));
          lab.rng.state = seed * 7919;
          applyLabAction(lab, { type: "gene", locus: "catalase", control });
          run(lab, 15);
          const before = lab.nextLesion;
          applyLabAction(lab, { type: "peroxide", level: 0.8 });
          run(lab, 12);
          sum += lab.nextLesion - before;
        }
      }
      return sum;
    };
    const off = damage("off");
    const high = damage("high");
    assert.ok(high < off * 0.7, `high ${high}, off ${off}`);
  });

  it("a switched-off gene makes no new mRNA and the others go on", () => {
    const lab = createCellLab(cellOf("eukaryote"));
    applyLabAction(lab, { type: "gene", locus: "oxygen", control: "off" });
    run(lab, 40);
    const g = lab.genes.find((x) => x.locus === "oxygen")!;
    assert.equal(g.tx, 0);
    assert.ok(g.mrna < 0.02);
    assert.ok(lab.atp < lab.supply * 0.6, "respiration falls with its protein");
    assert.ok(mrnaTotal(lab) > 0);
  });

  it("a virus takes the ribosomes, needs them, and ends in lysis", () => {
    const start = () => {
      const lab = createCellLab(cellOf("prokaryote"));
      lab.infection = { stage: "lytic", progress: 0.05 };
      return lab;
    };
    const free = run(start(), 60);
    assert.equal(free.alive, false);
    const blocked = start();
    applyLabAction(blocked, { type: "tlBlock", level: 1 });
    run(blocked, 5);
    assert.ok(blocked.infection!.progress < 0.06);
    const latent = createCellLab(cellOf("prokaryote"));
    latent.infection = { stage: "latent", progress: 0.05 };
    run(latent, 3);
    assert.equal(latent.infection.stage, "latent");
  });

  it("stays finite and non-negative under any mix of actions", () => {
    const mixes: LabAction[][] = [
      [{ type: "uv", level: 9 }, { type: "peroxide", level: Number.NaN }, { type: "copper", level: 1 }],
      [{ type: "txBlock", level: 1 }, { type: "tlBlock", level: 1 }, { type: "infect" }],
      [{ type: "peroxide", level: 1 }, { type: "gene", locus: "catalase", control: "off" }, { type: "wash" }],
    ];
    for (const domain of DOMAINS) {
      for (const mix of mixes) {
        const lab = createCellLab(cellOf(domain));
        for (let i = 0; i < 10_000; i++) {
          if (i % 900 === 0) for (const a of mix) applyLabAction(lab, a);
          stepCellLab(lab);
        }
        const values = [lab.atp, lab.ros, lab.uv, lab.peroxide, lab.copper, lab.viability];
        for (const g of lab.genes) values.push(g.tx, g.nuclear, g.mrna, g.level);
        assert.ok(values.every((v) => Number.isFinite(v) && v >= 0));
        assert.ok(lab.history.length <= 120 && lab.log.length <= 40 && lab.lesions.length <= 40);
      }
    }
  });
});

describe("Cell Lab is isolated from the droplet", () => {
  it("creating and running a laboratory leaves the world untouched, bit for bit", () => {
    const digest = () => {
      const { pace: _pace, ...rest } = base.snapshot() as unknown as Record<string, unknown>;
      void _pace;
      return [fnv1a(JSON.stringify(base.capture())), fnv1a(JSON.stringify(rest)), base.rng.state];
    };
    const before = digest();
    for (const domain of DOMAINS) {
      const lab = createCellLab(cellOf(domain));
      for (const type of ["uv", "peroxide", "copper", "txBlock", "tlBlock"] as const) applyLabAction(lab, { type, level: 1 });
      applyLabAction(lab, { type: "infect" });
      run(lab, 10);
    }
    assert.deepEqual(digest(), before);
  });

  it("uses no foreign random numbers and the model does not know the laboratory", () => {
    const own = readdirSync(new URL(".", import.meta.url)).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    for (const f of own) {
      const text = readFileSync(new URL(f, import.meta.url), "utf8");
      assert.doesNotMatch(text, /Math\.random|simRandom|simGauss|ensureLazy|Date\.now|performance\.now/, f);
      if (f !== "bridge.ts") assert.doesNotMatch(text, /from "\.\.\/sim\/world/, f);
    }
    const root = new URL("../sim/", import.meta.url);
    for (const f of readdirSync(root, { recursive: true }) as string[]) {
      if (f.endsWith(".ts")) assert.doesNotMatch(readFileSync(new URL(f, root), "utf8"), /cell-lab/, f);
    }
  });
});
