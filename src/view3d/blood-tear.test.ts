/** The tear of the vessel wall and the clumps of a wrong transfusion in the 3D view (issue #80): looks, cost, honesty. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import * as THREE from "three";
import { PLUG, TEAR } from "../sim/blood/vessel.ts";
import { fnv1a } from "../sim/lab/hash.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { World } from "../sim/world.ts";
import { startBlood } from "../ui/blood.ts";
import { dropFx, NO_WEATHER } from "../ui/drop-fx.ts";
import { actWithTool } from "../ui/easy-tools.ts";
import { makeBenchWorld, makeBloodBenchWorld } from "./bench.ts";
import { cellMaterial, createCellUniforms } from "./cell-material.ts";
import { addGhost, collectOrganisms, createOrgFrame, FLAG_STUCK, ORG_BUCKETS, recordPoses } from "./data.ts";
import { PoseBuffer } from "./interp.ts";
import { OrganismLayer } from "./organisms.ts";
import { TEAR_TRIANGLES, TearLayer, tearSeed } from "./tear-layer.ts";
import { capOf } from "./units.ts";

const RED = ORG_BUCKETS.indexOf("erythrocyte");
const EYE = new THREE.Vector3(0, 14, 0);
const healthy = () => {
  const w = new World(7);
  startBlood(w, "healthy");
  return w;
};
const run = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 30); i++) w.step(1 / 30);
};
const wound = (w: World, a = 0) => actWithTool(w, { kind: "clinic", id: "wound" }, { x: CX + Math.cos(a) * (w.membraneRadius(a) - 8), y: CY + Math.sin(a) * (w.membraneRadius(a) - 8) }, false);
function wrongBlood(w = healthy()) {
  w.typeDrop();
  w.blood!.groups!.own = "O";
  assert.ok(actWithTool(w, { kind: "clinic", id: "transfusion", donor: "A" }, { x: CX, y: CY }, false));
  return w;
}
function frameOf(w: World) {
  const poses = new PoseBuffer();
  recordPoses(w, poses, 0);
  const frame = createOrgFrame();
  collectOrganisms(w, poses, 0, frame, 2);
  return frame;
}
/** Triangles and draw calls that a group really asks for. */
function cost(root: THREE.Object3D) {
  let triangles = 0;
  let calls = 0;
  if (!root.visible) return { triangles, calls };
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    const g = m.geometry as THREE.InstancedBufferGeometry | undefined;
    const n = m.isInstancedMesh ? m.count : (g?.instanceCount ?? 0);
    if (!g || !m.visible || n === 0) return;
    calls++;
    triangles += (n * g.index!.count) / 3;
  });
  return { triangles, calls };
}
const luma = (c: ArrayLike<number>, i: number) => 0.2126 * c[i * 3]! + 0.7152 * c[i * 3 + 1]! + 0.0722 * c[i * 3 + 2]!;
/** The red cells as they stand in the buffers of the graphics chip. */
function reds(frame: ReturnType<typeof frameOf>, clear: boolean) {
  const layer = new OrganismLayer();
  layer.setClear(clear);
  layer.update(frame, 0, EYE);
  const mesh = layer.group.children.find((o) => (o as THREE.InstancedMesh).count === frame.bucket.subarray(0, frame.count).filter((b) => b === RED).length && ((o as THREE.InstancedMesh).material as THREE.ShaderMaterial).uniforms?.uSkin?.value === 3) as THREE.InstancedMesh;
  const fx = mesh.geometry.getAttribute("aFx");
  const out = Array.from({ length: mesh.count }, (_, i) => ({ dull: fx.getX(i), dart: fx.getZ(i), luma: luma(mesh.instanceColor!.array, i) }));
  const spent = cost(layer.group);
  layer.dispose();
  return { cells: out, spent };
}

describe("the tear in the 3D view", () => {
  it("costs nothing while the wall is whole, in water and in blood", () => {
    const layer = new TearLayer();
    for (const w of [new World(3), healthy()]) {
      layer.update(w.blood?.wound?.wounds, capOf(w.droplet));
      assert.equal(layer.group.visible, false);
      assert.deepEqual(cost(layer.group), { triangles: 0, calls: 0 });
    }
    layer.dispose();
  });

  it("shows a tear with two draw calls however many there are, and follows the seal of the model", () => {
    const w = healthy();
    const layer = new TearLayer();
    const look = () => layer.over.geometry.getAttribute("aTear");
    const show = () => layer.update(w.blood?.wound?.wounds, capOf(w.droplet));
    for (let k = 0; k < TEAR.max; k++) {
      assert.ok(wound(w, k * 2));
      show();
      assert.equal(layer.group.visible, true);
      assert.deepEqual(cost(layer.group), { triangles: (k + 1) * TEAR_TRIANGLES * 2, calls: 2 });
      assert.ok(Math.abs(Math.sin(look().getX(k)) - Math.sin(k * 2)) < 1e-4);
    }
    assert.equal(look().getY(0), 0);
    run(w, 8);
    show();
    assert.ok(look().getY(0) > 0.1 && look().getY(0) < 1, "it is closing");
    assert.equal(look().getY(0), Math.fround(w.blood!.wound!.wounds[0]!.seal));
    // a closed one fades and is gone, and so are its draw calls
    for (let i = 0; i < 90 && w.blood!.wound; i++) {
      run(w, 1);
      show();
      const t = w.blood!.wound?.wounds[0];
      if (t && t.healed > 0) assert.equal(look().getZ(0), Math.fround(Math.min(1, t.healed / PLUG.fade)));
    }
    assert.equal(w.blood!.wound, undefined);
    assert.equal(layer.group.visible, false);
    layer.dispose();
  });

  it("lies on the wall between the glass and the cells, and never reaches past the edge", () => {
    const layer = new TearLayer();
    const at = layer.over.geometry.getAttribute("position");
    // the second number is the way inward from the edge
    for (let i = 0; i < at.count; i++) assert.ok(at.getY(i) >= 0 && at.getY(i) <= 1);
    assert.ok(layer.under.renderOrder > 1.3 && layer.under.renderOrder < 1.5, "the dark of the gap stands behind the platelets");
    assert.ok(layer.over.renderOrder > 5 && layer.over.renderOrder < 9, "the fibrin lies over them and over the shell");
    for (const m of [layer.under, layer.over]) assert.equal(m.material.depthWrite, false);
    layer.dispose();
  });

  it("keeps its ragged shape: the seed comes from the place, and the shader has no clock", () => {
    assert.equal(tearSeed(0.6), tearSeed(0.6));
    assert.notEqual(tearSeed(0.6), tearSeed(1.6));
    const layer = new TearLayer();
    assert.ok(!Object.keys(layer.over.material.uniforms).includes("uTime"), "nothing to stop for reduced motion");
    layer.dispose();
  });

  it("leaves the cloud over the tear to the flat view", () => {
    const w = healthy();
    wound(w);
    const clouds = dropFx.sprites(NO_WEATHER, 0, 400, w).filter((s) => s.shape === "cloud" && s.size === 92);
    assert.equal(clouds.length, 1);
    assert.equal(clouds[0]!.flat, true);
    assert.match(readFileSync(new URL("./drop-fx-layer.ts", import.meta.url), "utf8"), /if \(s\.flat\) continue;/);
  });
});

describe("clumped red cells in the 3D view", () => {
  it("are much darker than the working ones on every level, for the same price", () => {
    const w = wrongBlood();
    run(w, 1);
    const stuck = w.blood!.groups!.stuck;
    const frame = frameOf(w);
    for (const clear of [true, false]) {
      const { cells, spent } = reds(frame, clear);
      const dull = cells.filter((c) => c.dull === -1);
      const good = cells.filter((c) => c.dull !== -1);
      assert.equal(dull.length, w.orgs.filter((o) => !o.dead && o.form === "erythrocyte" && stuck.has(o.id)).length);
      assert.ok(dull.length > 3 && good.length > 10);
      assert.ok(Math.max(...dull.map((c) => c.luma)) < Math.min(...good.map((c) => c.luma)) * 0.4);
      assert.ok(cells.every((c) => c.dart === 0), "a red cell has no dart to turn into");
      // the same drop without the reaction: not a triangle and not a draw call less
      const plain = { ...frame, flags: frame.flags.map((f) => f & ~FLAG_STUCK) };
      const before = reds(plain, clear);
      assert.deepEqual(before.spent, spent);
      assert.ok(before.cells.every((c) => c.dull === 0));
    }
  });

  it("takes the shine away in the shader without a switch of quality", () => {
    const m = cellMaterial("erythrocyte", createCellUniforms());
    const gloss = m.fragmentShader.slice(m.fragmentShader.indexOf("if (red) {\n    //"), m.fragmentShader.indexOf("alpha = 0.965"));
    assert.equal(gloss.match(/\* gloss/g)?.length, 2);
    assert.ok(!gloss.includes("uFine"));
    m.dispose();
  });

  it("marks nobody in the water, in healthy blood or after a fitting transfusion", () => {
    const fits = healthy();
    fits.typeDrop();
    fits.blood!.groups!.own = "AB";
    actWithTool(fits, { kind: "clinic", id: "transfusion", donor: "A" }, { x: CX, y: CY }, false);
    for (const w of [new World(3), healthy(), fits]) {
      const f = frameOf(w);
      assert.ok(f.flags.subarray(0, f.count).every((v) => (v & FLAG_STUCK) === 0));
    }
  });

  it("keeps a clumped cell dark on its way into a mouth, when the model has already let it go", () => {
    const w = wrongBlood();
    const frame = frameOf(w);
    const eaten = w.orgs.find((o) => w.blood!.groups!.stuck.has(o.id))!;
    const other = w.orgs.find((o) => o.form === "erythrocyte" && !w.blood!.groups!.stuck.has(o.id))!;
    for (const [who, flag] of [[eaten, FLAG_STUCK], [other, 0]] as const) {
      assert.ok(addGhost(frame, who, { x: 0, y: 1, z: 0 }, 0.1, 0));
      assert.equal(frame.flags[frame.count - 1], flag);
    }
  });
});

describe("the budget and the promise", () => {
  it("stays under 250 000 triangles with 300 cells, three tears and a clump", () => {
    for (const w of [makeBenchWorld(), makeBloodBenchWorld()]) {
      if (w.blood) {
        for (let k = 0; k < TEAR.max; k++) assert.ok(wound(w, k * 2));
        // a full drop takes no transfusion, so its own cells are marked
        w.typeDrop();
        for (const o of w.orgs.filter((o) => o.form === "erythrocyte").slice(0, 40)) w.blood.groups!.stuck.set(o.id, 1);
      }
      assert.ok(w.living() >= 290);
      const cells = new OrganismLayer();
      cells.update(frameOf(w), 0, EYE);
      const tears = new TearLayer();
      tears.update(w.blood?.wound?.wounds, capOf(w.droplet));
      const all = cost(cells.group).triangles + cost(tears.group).triangles;
      assert.ok(all < 250_000, `${all}`);
      assert.ok(cost(tears.group).triangles <= 2400);
      cells.dispose();
      tears.dispose();
    }
  });

  it("reads the world and never writes it", () => {
    const [a, b] = [healthy(), healthy()];
    for (const w of [a, b]) {
      wound(w, 1);
      wrongBlood(w);
    }
    const poses = new PoseBuffer();
    const frame = createOrgFrame();
    const cells = new OrganismLayer();
    const tears = new TearLayer();
    for (let i = 0; i < 300; i++) {
      a.step(1 / 30);
      b.step(1 / 30);
      recordPoses(a, poses, i / 30);
      collectOrganisms(a, poses, i / 30, frame, 2);
      cells.update(frame, i, EYE);
      tears.update(a.blood?.wound?.wounds, capOf(a.droplet));
    }
    assert.equal(a.rng.state, b.rng.state);
    assert.equal(fnv1a(JSON.stringify(a.capture())), fnv1a(JSON.stringify(b.capture())));
    cells.dispose();
    tears.dispose();
  });

  it("has no dice and makes no lazy fields anywhere in the 3D view", () => {
    const dir = new URL("./", import.meta.url);
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))) {
      const code = readFileSync(new URL(f, dir), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
      assert.ok(!/simRandom\(|Math\.random\(|ensureLazy\(/.test(code), f);
    }
  });
});
