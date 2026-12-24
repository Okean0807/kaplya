import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import type { Domain } from "../../sim/chemistry/phase12.ts";
import type { CellDetails } from "../../ui/inspect.ts";
import { buildEukaryote } from "./eukaryote.ts";
import { Workshop } from "./paint.ts";
import { planOf, type CellPlan } from "./plan.ts";
import { buildProkaryote } from "./prokaryote.ts";
import { bodyPoint, type Body } from "./shape.ts";

type Locus = CellDetails["loci"][number];
const locus = (name: string, allele: number, present = true) => ({ locus: name, allele, expression: 1, present }) as unknown as Locus;
const cell = (domain: Domain, loci: Locus[], mobileCount = 0) => ({ id: 5, domain, hue: 120, loci, mobileCount });

function build(plan: CellPlan) {
  const shop = new Workshop();
  (plan.domain === "prokaryote" ? buildProkaryote : buildEukaryote)(shop, plan);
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
    const p = planOf(cell("eukaryote", [locus("photo", 0.8), locus("speed", 0.6), locus("eps", 0.9, false)]), "high");
    assert.deepEqual([p.green, p.tail, p.slime, p.wall], [true, true, false, false]);
    assert.equal(planOf(cell("prokaryote", [], 9), "high").plasmids, 3);
    assert.equal(planOf(cell("eukaryote", [], 9), "high").plasmids, 0);
  });

  for (const domain of ["eukaryote", "prokaryote"] as const) {
    it(`${domain}: finite, repeatable and light enough to draw`, () => {
      const loci = ["photo", "speed", "eps", "armor"].map((n) => locus(n, 0.9));
      const high = build(planOf(cell(domain, loci, 3), "high"));
      const again = build(planOf(cell(domain, loci, 3), "high"));
      const low = build(planOf(cell(domain, loci, 3), "low"));
      assert.deepEqual(high, again);
      assert.ok(high.triangles < 400_000, `${high.triangles} triangles`);
      assert.ok(high.calls < 160, `${high.calls} draw calls`);
      assert.ok(low.triangles < high.triangles * 0.8, `${low.triangles} of ${high.triangles}`);
    });
  }

  it("a rod has a straight side and round ends", () => {
    const b: Body = { x: 1, y: 0.44, z: 0.46, rod: 0.52, uneven: 0, seed: 1 };
    const side = bodyPoint(b, 0.3, 0, Math.sqrt(1 - 0.09), 0);
    assert.ok(Math.abs(side.z - b.z) < 1e-9);
    assert.ok(Math.abs(bodyPoint(b, 1, 0, 0, 0).x - 1) < 1e-9);
  });
});
