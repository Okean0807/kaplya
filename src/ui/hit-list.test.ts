import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { World } from "../sim/world.ts";
import { collectOrganisms, createOrgFrame, recordPoses } from "../view3d/data.ts";
import { PoseBuffer } from "../view3d/interp.ts";
import { hitsAlong } from "../view3d/things.ts";
import { choicesOf, hitsAt, LIST_MAX, REACH_PX, SPECK_NAME, SPECK_TEXT, sortHits, targetText, type Hit, type SpeckKind } from "./hit-list.ts";
import { stepCell, stepIn, stepThing, listThings } from "./xray-target.ts";

const cell = (id: number, off: number, r = 5): Hit => ({ target: { type: "cell", id }, off, r });
const mote = { x: 0, y: 0, vx: 0, vy: 0, e: 1, life: 1 };
const speck = (kind: SpeckKind, off: number): Hit => ({ target: { type: "speck", speck: { kind, item: mote } }, off, r: 0 });
const idOf = (h: Hit | undefined) => (h?.target.type === "cell" ? h.target.id : null);

describe("objects under a finger", () => {
  it("the nearest to the finger comes first and nothing beyond its width", () => {
    const hits = sortHits([cell(1, 20), cell(2, 9), cell(3, REACH_PX + 6), speck("mineral", 2)]);
    assert.deepEqual(hits.map(idOf), [2, 1, null]);
  });

  it("a clear tap opens at once, a crowd asks, never more than five", () => {
    assert.equal(choicesOf(sortHits([cell(1, 0), cell(2, 25)])).length, 0);
    assert.equal(choicesOf(sortHits([cell(1, 3), speck("plankton", 4)])).length, 0, "food does not get in the way of a cell");
    assert.equal(choicesOf(sortHits([cell(1, 3), cell(2, 6), speck("mineral", 1)])).length, 3);
    assert.equal(choicesOf(sortHits(Array.from({ length: 9 }, (_, i) => cell(i, i)))).length, LIST_MAX);
    assert.equal(sortHits([speck("nectar", 1), speck("nectar", 2)]).length, 1, "equal particles make one line");
  });

  it("food alone opens its card without a question", () => {
    assert.equal(choicesOf(sortHits([speck("plankton", 4), speck("mineral", 5)])).length, 0);
  });

  it("every cell of the drop is chosen by a tap on its middle, in 2D and in 3D", () => {
    const w = new World(5);
    for (let i = 0; i < 120; i++) w.step(1 / 60);
    const before = JSON.stringify(w.capture());
    const poses = new PoseBuffer();
    recordPoses(w, poses, 0);
    const frame = createOrgFrame();
    collectOrganisms(w, poses, 0, frame);
    const eye = new THREE.Vector3(0, 14, 0.01);
    for (let i = 0; i < frame.count; i++) {
      const o = w.find(frame.id[i]!);
      if (!o) continue;
      const flat = hitsAt(w, o.x, o.y, 2, (c) => c);
      assert.ok(flat.some((h) => idOf(h) === o.id) && flat[0]!.off <= 1e-9 + flat.find((h) => idOf(h) === o.id)!.off);
      const dir = new THREE.Vector3(frame.x[i], frame.y[i], frame.z[i]).sub(eye).normalize();
      assert.ok(hitsAlong(w, frame, eye, dir, 0.001).slice(0, LIST_MAX).some((h) => idOf(h) === o.id && h.off < 1e-3));
    }
    assert.equal(JSON.stringify(w.capture()), before, "the drop is only read");
  });

  it("food, minerals and poison have a name and a text in both languages of the app", () => {
    const w = new World(5);
    for (const kind of Object.keys(SPECK_NAME) as SpeckKind[]) {
      for (const science of [false, true]) {
        const t = targetText(w, { type: "speck", speck: { kind, item: mote } }, science);
        assert.ok(t.name.length > 3 && t.note.length > 20);
      }
      assert.ok(SPECK_TEXT[kind][0].length < 90);
    }
  });

  it("the arrows go round all objects of a kind and back", () => {
    assert.equal(stepIn([], 0, 1), null);
    assert.equal(stepIn([1, 2, 3], 2, 1), 1);
    assert.equal(stepIn([1, 2, 3], 0, -1), 3);
    const w = new World(5);
    const alive = w.orgs.filter((o) => !o.dead).length;
    const seen = new Set<number>();
    let id = stepCell(w, null, 1);
    for (let i = 0; i < alive; i++) {
      seen.add(id!);
      id = stepCell(w, id, 1);
    }
    assert.equal(seen.size, alive);
    assert.equal(stepCell(w, stepCell(w, id, 1), -1), id);
    const phages = listThings(w, "phage");
    if (phages.length > 1) assert.equal(stepThing(w, stepThing(w, phages[0]!, 1)!, -1)!.item, phages[0]!.item);
  });
});
