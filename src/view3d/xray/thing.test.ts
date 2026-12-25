import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { World } from "../../sim/world.ts";
import { readCellDetails } from "../../ui/inspect.ts";
import { kindOf } from "../../ui/xray-kind.ts";
import { isCellPart, type PartId } from "../../ui/xray-parts.ts";
import { listThings, nearestThing, THING_GROUPS } from "../../ui/xray-target.ts";
import { collectParticles, createParticleFrame } from "../data.ts";
import { pickThing, placeThing } from "../things.ts";
import { buildCell } from "./cells.ts";
import { Workshop } from "./paint.ts";
import { partsIn, pickZone } from "./parts.ts";
import { cellParts, thingParts } from "./part-list.ts";
import { planOf } from "./plan.ts";
import { thingPlanOf, thingVisualOf, type ThingPlan } from "./thing-plan.ts";
import { buildThing } from "./thing.ts";

const base = { seed: 4, hue: 90, complex: false, detail: 1 };
const PLANS: ThingPlan[] = [
  { ...base, thing: "phage" },
  { ...base, thing: "carrier" },
  { ...base, thing: "dna" },
  { ...base, thing: "vesicle" },
  { ...base, thing: "spore" },
  { ...base, thing: "spore", complex: true },
  { ...base, thing: "enveloped" },
  { ...base, thing: "giant" },
];
function weigh(shop: Workshop) {
  let triangles = 0;
  let calls = 0;
  shop.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.visible) return;
    calls++;
    const g = o.geometry as THREE.BufferGeometry;
    triangles += ((g.index?.count ?? g.attributes.position!.count) / 3) * (o instanceof THREE.InstancedMesh ? o.count : 1);
    for (const v of g.attributes.position!.array) assert.ok(Number.isFinite(v));
    if (o instanceof THREE.InstancedMesh) for (const v of o.instanceMatrix.array) assert.ok(Number.isFinite(v));
  });
  return { triangles, calls };
}
const EYE = new THREE.Vector3(0, 2.8, 2);

describe("drawings of things", () => {
  for (const plan of PLANS) {
    const name = `${plan.thing}${plan.complex ? " of a complex cell" : ""}`;
    it(`${name}: light enough, every part is listed and can be tapped`, () => {
      const shop = new Workshop();
      const parts = buildThing(shop, plan);
      parts.follow?.({ left: 1, ripe: 1, store: 1 });
      const w = weigh(shop);
      assert.ok(w.triangles < 40_000, `${w.triangles} triangles`);
      assert.ok(w.calls < 40, `${w.calls} draw calls`);
      const list = partsIn(shop.zones);
      assert.ok(list.length >= 2 && list.every((p) => !isCellPart(p)));
      assert.deepEqual([...new Set(shop.painted())].sort(), [...list].sort());
      const seen = new Set<PartId | null>();
      for (let x = -1; x <= 1; x += 0.025) for (let z = -1; z <= 1; z += 0.025) seen.add(pickZone(shop.zones, EYE, new THREE.Vector3(x, 0, z).sub(EYE).normalize(), 0.012));
      for (const p of list) assert.ok(seen.has(p), `${p} cannot be tapped`);
      shop.dispose();
      const small = new Workshop();
      buildThing(small, { ...plan, detail: 0.4 });
      assert.ok(weigh(small).triangles <= w.triangles);
      small.dispose();
    });
  }

  it("a decaying piece of DNA loses its base pairs, a ripe spore lights its core", () => {
    const count = (left: number) => {
      const shop = new Workshop();
      buildThing(shop, PLANS[2]!).follow!({ left, ripe: 1, store: 1 });
      let n = 0;
      shop.group.traverse((o) => (n += o instanceof THREE.InstancedMesh ? o.count : 0));
      shop.dispose();
      return n;
    };
    assert.ok(count(1) > count(0.5) && count(0.5) > count(0.1));
    const shop = new Workshop();
    const spore = buildThing(shop, PLANS[4]!);
    spore.follow!({ left: 1, ripe: 0.3, store: 1 });
    assert.equal(shop.uniforms.levels.life.value, 0.3);
    shop.dispose();
  });

  it("the sting moves the DNA out of the head; a shell with a foreign gene has no sting", () => {
    const shop = new Workshop();
    const phage = buildThing(shop, PLANS[0]!);
    const drawn = () => {
      const out: number[] = [];
      shop.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.geometry instanceof THREE.TubeGeometry && (o.geometry.drawRange.count !== Infinity || !o.visible)) out.push(o.visible ? o.geometry.drawRange.count : 0);
      });
      return out;
    };
    phage.inject!(0);
    const [head0, cell0] = drawn();
    phage.inject!(1);
    const [head1, cell1] = drawn();
    assert.ok(head0! > 0 && cell0 === 0 && head1 === 0 && cell1! > 0);
    shop.dispose();
    const other = new Workshop();
    assert.equal(buildThing(other, PLANS[1]!).inject, undefined);
    other.dispose();
  });

  it("a thing stands at its dot, and a click on the dot finds it", () => {
    const w = new World(7);
    const o = w.orgs[0]!;
    w.releasePhages(3, o.x, o.y, 1);
    for (const kind of ["dna", "phage", "vesicle"] as const) w.spawnParcel(o, kind, 10, 0.5);
    const frame = createParticleFrame();
    collectParticles(w, 1, frame);
    const p = { x: 0, y: 0, z: 0 };
    for (const g of THING_GROUPS) {
      const list = listThings(w, g);
      if (!list.length) continue;
      const dots = frame.pos[g];
      const t = nearestThing(w, g, o.x, o.y)!;
      placeThing(w, t, p);
      assert.ok(list.some((_, i) => Math.hypot(dots[i * 3]! - p.x, dots[i * 3 + 1]! - p.y, dots[i * 3 + 2]! - p.z) < 1e-5), g);
      const eye = new THREE.Vector3(p.x + 0.5, p.y + 6, p.z + 1);
      const dir = new THREE.Vector3(p.x, p.y, p.z).sub(eye).normalize();
      const hit = pickThing(w, eye, dir, 0.001, 5)!;
      assert.ok(hit.off < 0.01);
      assert.equal(pickThing(w, eye, new THREE.Vector3(0, 1, 0), 0.001, 5), null);
    }
  });

  it("the drawing follows the numbers of the model", () => {
    assert.deepEqual(thingVisualOf({ kind: "dna", left: 0.4, seconds: 3, gene: ["", ""], donor: "" }), { left: 0.4, ripe: 1, store: 1 });
    const s = { kind: "spore", name: "", complex: true, ripe: 0.6, left: 0.9, seconds: 500, carbon: 0, banked: false, blocks: [] } as const;
    assert.deepEqual(thingVisualOf({ ...s, blocks: [] }), { left: 0.9, ripe: 0.6, store: 0 });
  });
});

describe("parts without WebGL2", () => {
  it("a thing lists the same parts as its picture", () => {
    const w = new World(5);
    for (let i = 0; i < 40 * 20; i++) w.step(0.05);
    for (const group of THING_GROUPS) {
      const thing = listThings(w, group)[0];
      if (!thing) continue;
      const shop = new Workshop();
      buildThing(shop, thingPlanOf(thing, 3, "high"));
      assert.deepEqual(thingParts(thing), partsIn(shop.zones), group);
      shop.dispose();
    }
  });

  it("a cell lists the same parts as its picture", () => {
    const w = new World(5);
    for (const o of w.orgs.filter((c) => !c.dead)) {
      const d = readCellDetails(w, o.id)!;
      const shop = new Workshop();
      buildCell(shop, planOf(d, "high", kindOf(d)));
      assert.deepEqual(cellParts(d), partsIn(shop.zones), d.name);
      shop.dispose();
    }
  });
});
