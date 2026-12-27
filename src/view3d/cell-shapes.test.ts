import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { World } from "../sim/world.ts";
import { rankCell, rankThing, listThings, stepCell } from "../ui/xray-target.ts";
import { makeBenchWorld, makeBloodBenchWorld } from "./bench.ts";
import { cellShape, INNER, INNER_MAX, shadowShape, trianglesOf } from "./cell-shapes.ts";
import { collectOrganisms, createOrgFrame, isBloodBucket, ORG_BUCKETS, recordPoses } from "./data.ts";
import { PoseBuffer } from "./interp.ts";
import { NEAR_MAX, OrganismLayer } from "./organisms.ts";
import { QUALITY } from "./quality.ts";

/** Volume inside the skin; negative when the faces look inwards. */
function volume(g: THREE.BufferGeometry) {
  const p = g.getAttribute("position");
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let v = 0;
  for (let i = 0; i < g.index!.count; i += 3) {
    a.fromBufferAttribute(p, g.index!.getX(i));
    b.fromBufferAttribute(p, g.index!.getX(i + 1));
    c.fromBufferAttribute(p, g.index!.getX(i + 2));
    v += a.dot(b.cross(c)) / 6;
  }
  return v;
}

const drawn = (layer: OrganismLayer) =>
  layer.group.children.reduce((sum, m) => (m instanceof THREE.InstancedMesh && m.visible ? sum + m.count * trianglesOf(m.geometry) : sum), 0);

describe("bodies of the cells in the drop", () => {
  it("every role has a smooth closed body of its own, seen from outside", () => {
    const boxes = new Set<string>();
    for (const bucket of ORG_BUCKETS) {
      for (const detail of ["far", "near"] as const) {
        const g = cellShape(bucket, detail);
        assert.ok(volume(g) > 0.1, `${bucket} ${detail}: faces look outwards`);
        assert.ok(Array.from(g.getAttribute("position").array).every(Number.isFinite));
        assert.ok(Array.from(g.getAttribute("normal").array).every(Number.isFinite));
        g.computeBoundingSphere();
        assert.ok(g.boundingSphere!.radius < 2, "stays near the radius a finger looks for");
        if (detail === "far") {
          g.computeBoundingBox();
          boxes.add([...g.boundingBox!.min.toArray(), ...g.boundingBox!.max.toArray()].map((v) => v.toFixed(2)).join());
        }
        assert.ok(trianglesOf(g) <= (detail === "far" ? 760 : 1900), `${bucket} ${detail}: ${trianglesOf(g)}`);
      }
      assert.ok(INNER[bucket].length <= INNER_MAX);
    }
    assert.equal(boxes.size, ORG_BUCKETS.length);
  });

  it("300 cells with their shadows fit in 250 000 triangles, near or far", () => {
    const w = makeBenchWorld();
    const poses = new PoseBuffer();
    recordPoses(w, poses, 0);
    const frame = createOrgFrame();
    collectOrganisms(w, poses, 0, frame, 2);
    const layer = new OrganismLayer(1024, 48, true);
    const lamp = 6 * frame.count * trianglesOf(shadowShape());
    for (const eye of [new THREE.Vector3(0, 40, 0), new THREE.Vector3(0, 1, 0)]) {
      layer.update(frame, 0, eye);
      assert.ok(layer.nearCount <= NEAR_MAX);
      assert.ok(drawn(layer) + lamp <= 250_000, `${drawn(layer) + lamp}`);
    }
    layer.dispose();
  });

  it("300 plasma cells fit in 250 000 triangles, near or far, and add no draw group to the pond", () => {
    const w = makeBloodBenchWorld();
    assert.ok(w.living() >= 290, `${w.living()}`);
    const poses = new PoseBuffer();
    recordPoses(w, poses, 0);
    const frame = createOrgFrame();
    collectOrganisms(w, poses, 0, frame, 2);
    const layer = new OrganismLayer(1024, 48, true);
    const lamp = 6 * frame.count * trianglesOf(shadowShape());
    for (const eye of [new THREE.Vector3(0, 40, 0), new THREE.Vector3(0, 1, 0)]) {
      layer.update(frame, 0, eye);
      assert.ok(drawn(layer) + lamp <= 250_000, `${drawn(layer) + lamp}`);
    }
    // at most the six blood groups and the shadows: empty groups cost no call
    assert.ok(layer.drawCalls <= 6 + 1, `${layer.drawCalls}`);
    const water = new World(5);
    recordPoses(water, poses, 0);
    const pond = createOrgFrame();
    collectOrganisms(water, poses, 0, pond, 2);
    for (let i = 0; i < pond.count; i++) assert.ok(!isBloodBucket(pond.bucket[i]!), "a pond cell takes no blood group");
    layer.dispose();
  });

  it("clear bodies are drawn from far to near, solid ones on Low", () => {
    assert.deepEqual([QUALITY.low.clearCells, QUALITY.medium.clearCells, QUALITY.high.clearCells], [false, true, true]);
    const layer = new OrganismLayer(8, 48, false);
    const f = createOrgFrame(8);
    f.count = 3;
    for (let i = 0; i < 3; i++) {
      f.radius[i] = 0.1;
      f.y[i] = i;
    }
    const read = () => {
      layer.update(f, 0, new THREE.Vector3(0, 60, 0));
      const mesh = layer.group.children.find((m) => m instanceof THREE.InstancedMesh && m.count === 3) as THREE.InstancedMesh;
      return { y: [0, 1, 2].map((i) => mesh.instanceMatrix.array[i * 16 + 13]), clear: (mesh.material as THREE.Material).blending !== THREE.NoBlending };
    };
    assert.deepEqual(read(), { y: [0, 1, 2], clear: true });
    layer.setClear(false);
    assert.deepEqual(read(), { y: [2, 1, 0], clear: false });
    layer.dispose();
  });

  it("the X-ray says which of the objects is open", () => {
    const w = new World(5);
    const of = w.orgs.filter((o) => !o.dead).length;
    const first = stepCell(w, null, 1);
    assert.deepEqual(rankCell(w, first), { at: 1, of });
    assert.deepEqual(rankCell(w, stepCell(w, first, 1)), { at: 2, of });
    assert.deepEqual(rankCell(w, stepCell(w, first, -1)), { at: of, of });
    assert.equal(rankCell(w, -5), null);
    const list = listThings(w, "phage");
    if (list.length) assert.deepEqual(rankThing(w, list[0]!), { at: 1, of: list.length });
  });
});
