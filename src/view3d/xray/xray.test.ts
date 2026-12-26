import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { PRESET_DOMAIN, PRESETS, roleOf } from "../../sim/world/shared.ts";
import type { Domain } from "../../sim/chemistry/phase12.ts";
import type { CellDetails } from "../../ui/inspect.ts";
import { buildCell } from "./cells.ts";
import { pumpRate } from "./living-cell.ts";
import { Workshop } from "./paint.ts";
import { kindOf } from "../../ui/xray-kind.ts";
import { planOf, type CellPlan } from "./plan.ts";
import { MATES } from "./biofilm.ts";
import { bendAt, bodyPoint, discGeometry, type Body } from "./shape.ts";

const TRAIT_KEYS = ["speed", "armor", "spore", "photo", "size"] as const;
type Locus = CellDetails["loci"][number];
const locus = (name: string, allele: number, present = true) => ({ locus: name, allele, expression: 1, present }) as unknown as Locus;
const cell = (domain: Domain, loci: Locus[], mobileCount = 0) => ({ id: 5, domain, hue: 120, loci, mobileCount, dormant: false, attached: false, role: "graze" as const, traits: [] });

/** Weight of the complex cell when the X-ray had only two models. */
const FIRST = 156_866;

function build(plan: CellPlan) {
  const shop = new Workshop();
  buildCell(shop, plan);
  let triangles = 0;
  let calls = 0;
  let sum = 0;
  shop.group.updateMatrixWorld(true);
  shop.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    calls++;
    const g = o.geometry as THREE.BufferGeometry;
    const n = (g.index?.count ?? g.attributes.position!.count) / 3;
    triangles += n * (o instanceof THREE.InstancedMesh ? o.count : 1);
    for (const v of g.attributes.position!.array) {
      assert.ok(Number.isFinite(v));
      sum += v;
    }
  });
  shop.dispose();
  return { triangles, calls, sum };
}

describe("cell section", () => {
  it("parts follow the genes of the cell", () => {
    const p = planOf(cell("eukaryote", [locus("photo", 0.8), locus("speed", 0.6), locus("armor", 0.9, false)]), "high");
    assert.deepEqual([p.green, p.tail, p.wall], [true, true, false]);
    assert.equal(planOf(cell("prokaryote", [], 9), "high").plasmids, 3);
    assert.equal(planOf(cell("eukaryote", [], 9), "high").plasmids, 0);
  });

  for (const domain of ["eukaryote", "prokaryote"] as const) {
    it(`${domain}: finite, repeatable and light enough to draw`, () => {
      const loci = ["photo", "speed", "armor"].map((n) => locus(n, 0.9));
      const high = build(planOf(cell(domain, loci, 3), "high"));
      const again = build(planOf(cell(domain, loci, 3), "high"));
      const low = build(planOf(cell(domain, loci, 3), "low"));
      assert.deepEqual(high, again);
      assert.ok(high.triangles < 400_000, `${high.triangles} triangles`);
      assert.ok(high.calls < 160, `${high.calls} draw calls`);
      assert.ok(low.triangles < high.triangles * 0.8, `${low.triangles} of ${high.triangles}`);
    });
  }

  for (const kind of ["amoeba", "shelled", "ciliate", "diatom", "alga", "flagellate", "stinger"] as const) {
    it(`${kind}: no heavier than the first cells`, () => {
      const loci = ["photo", "armor"].map((n) => locus(n, 0.9));
      const high = build(planOf(cell("eukaryote", loci), "high", kind));
      const low = build(planOf(cell("eukaryote", loci), "low", kind));
      assert.deepEqual(high, build(planOf(cell("eukaryote", loci), "high", kind)));
      assert.ok(high.triangles <= FIRST && high.calls < 160, `${high.triangles}, ${high.calls} calls`);
      assert.ok(low.triangles < high.triangles * 0.8);
    });
  }

  for (const kind of ["erythrocyte", "macrophage", "neutrophil", "helper", "killer", "bcell", "blast"] as const) {
    it(`${kind} (plasma): no heavier than the first cells`, () => {
      const plan = (level: "high" | "low") => planOf(cell("eukaryote", []), level, kind);
      const high = build(plan("high"));
      assert.deepEqual(high, build(plan("high")));
      assert.ok(high.triangles <= FIRST && high.calls < 160, `${high.triangles}, ${high.calls} calls`);
      assert.ok(build(plan("low")).triangles <= high.triangles);
    });
  }

  for (const kind of ["archaeon", "yeast"] as const) {
    it(`${kind}: no heavier than the first cells`, () => {
      const plan = (level: "high" | "low") => planOf({ ...cell(kind === "yeast" ? "eukaryote" : "archaea", [locus("speed", 0.9)], 3), children: 9 }, level, kind);
      const high = build(plan("high"));
      assert.deepEqual(high, build(plan("high")));
      assert.ok(high.triangles <= FIRST && high.calls < 160, `${high.triangles}, ${high.calls} calls`);
      assert.ok(build(plan("low")).triangles < high.triangles * 0.8);
    });
  }

  it("the kind follows the way of life of the founders", () => {
    const of = (name: string) => {
      const g = PRESETS[name]!;
      return kindOf({ domain: PRESET_DOMAIN[name]!, role: roleOf(g), traits: TRAIT_KEYS.map((key) => ({ key, label: "", value: g[key] })) as CellDetails["traits"] });
    };
    const got = Object.fromEntries(Object.keys(PRESETS).map((n) => [n, of(n)]));
    assert.deepEqual(got, { algae: "diatom", spore: "alga", grazer: "flagellate", school: "flagellate", filter: "ciliate", sip: "spirillum", symbiont: "cyano", scavenger: "scavenger", hunter: "amoeba", ambush: "shelled", jelly: "stinger", parasite: "parasite", omnivore: "flagellate" });
  });

  for (const kind of ["rod", "coccus", "spirillum", "cyano", "parasite", "scavenger"] as const) {
    it(`${kind}: no heavier than the first cells, in the common slime too`, () => {
      const loci = ["photo", "armor", "speed"].map((n) => locus(n, 0.9));
      const plan = { ...planOf(cell("prokaryote", loci, 3), "high", kind), biofilm: true };
      const high = build(plan);
      assert.deepEqual(high, build(plan));
      assert.ok(high.triangles <= FIRST && high.calls < 160, `${high.triangles}, ${high.calls} calls`);
    });
  }

  it("a bacterium without a clear role is a ball or a rod", () => {
    const of = (size: number, speed: number) => kindOf({ domain: "prokaryote", role: "sip", traits: [["size", size], ["speed", speed]].map(([key, value]) => ({ key, value, label: "" })) as CellDetails["traits"] });
    assert.deepEqual([of(0.2, 0.2), of(0.6, 0.2), of(0.6, 0.8)], ["coccus", "rod", "spirillum"]);
  });

  it("the common slime shows as many neighbours as the model has", () => {
    const shop = new Workshop();
    const show = buildCell(shop, { ...planOf(cell("prokaryote", []), "low", "rod"), biofilm: true }).mates!;
    const caps = () => {
      let n = -1;
      shop.group.traverse((o) => {
        if (o instanceof THREE.InstancedMesh && o.geometry instanceof THREE.CapsuleGeometry) n = o.count;
      });
      return n;
    };
    for (const [real, seen] of [[0, 0], [3, 3], [40, MATES]]) {
      show(real!);
      assert.equal(caps(), seen);
    }
    shop.dispose();
  });

  it("the DNA of a spirillum follows its wave", () => {
    for (const id of [1, 5, 9]) {
      const at = buildCell(new Workshop(), planOf({ ...cell("prokaryote", []), id }, "high", "spirillum"));
      const line = new THREE.CatmullRomCurve3(at.dna, true, "centripetal").getPoints(3000);
      for (const p of line) assert.ok(Math.abs(p.z - bendAt({ bend: 0.17 }, p.x)) < 0.2, `${p.x} ${p.z}`);
    }
  });

  it("the filling of a bent cell stays inside its outline", () => {
    const b: Body = { x: 1, y: 0.26, z: 0.27, rod: 0.78, uneven: 0, seed: 0, bend: 0.17 };
    const p = discGeometry(b, 0.05, 0, 100).attributes.position!;
    for (let i = 0; i < p.count; i++) assert.ok(Math.abs(p.getZ(i) - bendAt(b, p.getX(i))) < 0.27);
  });

  it("a membrane keeps its thickness on the side of a false foot", () => {
    const b: Body = { x: 0.7, y: 0.5, z: 0.7, rod: 0, uneven: 0, seed: 1, arms: [{ a: 0, wide: 0.25, grow: 0.7 }] };
    for (let a = 0; a < 6.28; a += 0.05) {
      const d = bodyPoint(b, Math.cos(a), 0, Math.sin(a), 0).distanceTo(bodyPoint(b, Math.cos(a), 0, Math.sin(a), 0.03));
      assert.ok(Math.abs(d - 0.03) < 1e-3, `${a} ${d}`);
    }
    assert.ok(bodyPoint(b, 1, 0, 0, 0).x > 1.1);
  });

  it("the water pump works slower in salty water", () => {
    assert.ok(pumpRate(0.8) < pumpRate(0.2) && pumpRate(1) > 0);
  });

  it("a rod has a straight side and round ends", () => {
    const b: Body = { x: 1, y: 0.44, z: 0.46, rod: 0.52, uneven: 0, seed: 1 };
    const side = bodyPoint(b, 0.3, 0, Math.sqrt(1 - 0.09), 0);
    assert.ok(Math.abs(side.z - b.z) < 1e-9);
    assert.ok(Math.abs(bodyPoint(b, 1, 0, 0, 0).x - 1) < 1e-9);
  });
});
