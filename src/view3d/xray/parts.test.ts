import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { PART_IDS, PART_NAME, partName, type PartId } from "../../ui/xray-parts.ts";
import { buildCell } from "./cells.ts";
import { wrapCyst } from "./cyst.ts";
import { Workshop } from "./paint.ts";
import { partsIn, pickZone, type Zone } from "./parts.ts";
import { bloodFlags, type CellPlan } from "./plan.ts";

const FULL: CellPlan = { domain: "eukaryote", kind: "flagellate", hue: 120, seed: 5, green: true, wall: true, tail: true, plasmids: 3, cyst: false, biofilm: false, detail: 1 };
const BLOOD = ["erythrocyte", "macrophage", "neutrophil", "helper", "killer", "bcell", "blast"] as const;
const PLANS: [string, CellPlan][] = [
  ["green complex cell", FULL],
  ["bare complex cell", { ...FULL, green: false, wall: false, tail: false, detail: 0.4 }],
  ["green bacterium", { ...FULL, domain: "prokaryote", kind: "rod" }],
  ...(["coccus", "spirillum", "cyano", "parasite", "scavenger"] as const).flatMap((kind): [string, CellPlan][] => [
    [kind, { ...FULL, domain: "prokaryote", kind }],
    [`${kind}, few details`, { ...FULL, domain: "prokaryote", kind, green: false, wall: false, tail: false, plasmids: 0, detail: 0.4 }],
    [`${kind} in a biofilm`, { ...FULL, domain: "prokaryote", kind, biofilm: true, plasmids: 1 }],
  ]),
  ["bare bacterium", { ...FULL, domain: "prokaryote", kind: "rod", green: false, wall: false, tail: false, plasmids: 0, detail: 0.4 }],
  ...(["amoeba", "shelled", "ciliate", "diatom", "alga", "stinger"] as const).flatMap((kind): [string, CellPlan][] => [
    [kind, { ...FULL, kind, tail: false }],
    [`${kind}, few details`, { ...FULL, kind, green: false, wall: false, tail: false, detail: 0.4 }],
    [`cyst of ${kind}`, { ...FULL, kind, tail: false, cyst: true }],
  ]),
  ...(["archaeon", "yeast"] as const).flatMap((kind): [string, CellPlan][] => {
    const own = { ...FULL, domain: kind === "yeast" ? "eukaryote" : "archaea", kind, tail: kind === "archaeon", ...(kind === "yeast" ? { scars: 6 } : {}) } as const;
    return [
      [kind, own],
      [`${kind}, few details`, { ...own, tail: false, plasmids: 0, scars: 1, detail: 0.4 }],
      [`${kind} in a biofilm`, { ...own, biofilm: true }],
      [`cyst of ${kind}`, { ...own, tail: false, cyst: true }],
    ];
  }),
  // plasma cells (PR 22E): with everything a state can add, and bare
  ...BLOOD.flatMap((kind): [string, CellPlan][] => {
    const own: CellPlan = { ...FULL, kind, green: false, wall: false, tail: false, plasmids: 0, blood: bloodFlags(kind) };
    return [
      [kind, own],
      [`${kind}, few details`, { ...own, detail: 0.4, blood: { parasite: false, marker: false, acid: false, antibodies: false } }],
    ];
  }),
  ["erythrocyte with a parasite", { ...FULL, kind: "erythrocyte", green: false, wall: false, tail: false, plasmids: 0, blood: { parasite: true, marker: false, acid: false, antibodies: false } }],
  ["cyst of a complex cell", { ...FULL, tail: false, cyst: true }],
  ["resting bacterium", { ...FULL, domain: "prokaryote", kind: "rod", tail: false, cyst: true, plasmids: 1 }],
];
function shopOf(plan: CellPlan) {
  const shop = new Workshop();
  buildCell(shop, plan);
  if (plan.cyst) wrapCyst(shop, plan)(0);
  return shop;
}
const EYE = new THREE.Vector3(0.3, 2.9, 2);
const tap = (zones: readonly Zone[], at: THREE.Vector3, eye = EYE, slack = 0.012) => pickZone(zones, eye, at.clone().sub(eye).normalize(), slack);

describe("parts of a section", () => {
  for (const [name, plan] of PLANS) {
    it(`${name}: every drawn part is in the list and can be tapped`, () => {
      const shop = shopOf(plan);
      const list = partsIn(shop.zones);
      assert.deepEqual([...new Set(shop.painted())].sort(), [...list].sort());
      const seen = new Set<PartId | null>();
      for (let x = -1; x <= 1; x += 0.025) for (let z = -1; z <= 1; z += 0.025) seen.add(tap(shop.zones, new THREE.Vector3(x, 0, z)));
      for (const part of list) {
        const own = shop.zones.filter((z) => z.part === part).flatMap((z) => z.points);
        assert.ok(seen.has(part) || own.some((p) => tap(shop.zones, p) === part), `${part} is hidden by its neighbours`);
      }
      shop.dispose();
    });
  }

  it("the smaller part wins, and beside the cell there is nothing", () => {
    const shop = shopOf(FULL);
    assert.equal(tap(shop.zones, new THREE.Vector3(0.242, 0.02, -0.093)), "nucleolus");
    assert.equal(tap(shop.zones, new THREE.Vector3(0.2, 0.03, 0.163)), "nucleus");
    assert.equal(tap(shop.zones, new THREE.Vector3(0.6, 0, -0.2)), "mitochondria");
    assert.equal(tap(shop.zones, new THREE.Vector3(0, 0, 2.4)), null);
    shop.dispose();
  });

  it("a plasma cell shows the parts that its state adds, and only then", () => {
    const list = (p: CellPlan) => {
      const shop = shopOf(p);
      const parts = partsIn(shop.zones);
      shop.dispose();
      return parts;
    };
    const base: CellPlan = { ...FULL, kind: "erythrocyte", green: false, wall: false, tail: false, plasmids: 0, blood: bloodFlags("erythrocyte", null) };
    assert.deepEqual(list(base).filter((p) => p === "parasite" || p === "nucleus"), []);
    assert.ok(list({ ...base, blood: { ...base.blood!, parasite: true } }).includes("parasite"));
    const blast: CellPlan = { ...base, kind: "blast", blood: bloodFlags("blast") };
    for (const p of ["markerTags", "acidCloud", "shieldCoat", "nucleus"] as const) assert.ok(list(blast).includes(p), p);
    const lost = list({ ...blast, blood: { ...blast.blood!, marker: false, acid: false } });
    assert.ok(!lost.includes("markerTags") && !lost.includes("acidCloud"));
  });

  it("from below only the outside is reachable", () => {
    const shop = shopOf(FULL);
    const got = new Set<PartId | null>();
    for (let x = -1.6; x <= 1.2; x += 0.05) for (let z = -1; z <= 1; z += 0.05) got.add(tap(shop.zones, new THREE.Vector3(x, 0, z), new THREE.Vector3(0.2, -3, 0.4)));
    for (const p of got) assert.ok(p === null || ["slime", "wall", "pellicle", "membrane", "flagellum"].includes(p), String(p));
    shop.dispose();
  });

  it("the light goes to one part and comes back", () => {
    const shop = shopOf(FULL);
    shop.focus("nucleus", 1);
    assert.equal(shop.uniforms.uDim.value, 1);
    shop.focus(null, 1);
    assert.equal(shop.uniforms.uDim.value, 0);
    shop.dispose();
  });

  it("names: both views, no term in the plain one, no repeats inside one cell", () => {
    for (const id of PART_IDS) assert.doesNotMatch(PART_NAME[id][0], /ЭПС|ЭПР|мембран|вакуол|рибосом|хондри|пласт|тилакоид|цито|нуклео|хромат|[A-Za-z]/i, id);
    for (const [, plan] of PLANS) {
      const shop = shopOf(plan);
      for (const science of [false, true]) {
        const names = partsIn(shop.zones).map((p) => partName(p, science));
        assert.equal(new Set(names).size, names.length);
      }
      shop.dispose();
    }
  });
});
