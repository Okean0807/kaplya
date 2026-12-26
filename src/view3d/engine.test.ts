import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { ACT_MS, CellActs, type Act, type Bond } from "../ui/cell-acts.ts";
import { DropFx } from "../ui/drop-fx.ts";
import { SWALLOWED } from "../ui/live-scenes.ts";
import { fnv1a } from "../sim/lab/hash.ts";
import { World } from "../sim/world.ts";
import { makeBloodBenchWorld } from "./bench.ts";
import { cellMaterial, createCellUniforms } from "./cell-material.ts";
import { addGhost, collectOrganisms, createOrgFrame, ORG_BUCKETS, recordPoses } from "./data.ts";
import { DropletMesh } from "./droplet.ts";
import { defaultToggles, loadSettings } from "./effects.ts";
import { LensFx } from "./fx/lens.ts";
import { GlowLayer } from "./glow-layer.ts";
import { PoseBuffer } from "./interp.ts";
import { lungeOf, Motion } from "./motion.ts";
import { OrganismLayer } from "./organisms.ts";
import { causticTile } from "./water.ts";

const act = (kind: Act["kind"], a: number, b = 0, at = 0): Act => ({ kind, a, b, at, x: 500, y: 350, r: 6, hue: 120 }) as unknown as Act;
const OPTS = { now: 0, time: 0, night: 0, gain: 1, halos: true, scale: 2 };

function pond(w = new World(3)) {
  const poses = new PoseBuffer();
  recordPoses(w, poses, 0);
  const frame = createOrgFrame();
  collectOrganisms(w, poses, 0, frame, 2);
  return { w, frame, poses };
}

describe("movement of the cells", () => {
  it("lunges at the prey, then carries it inside, and rests before and after", () => {
    const e = act("swallow", 1);
    assert.equal(lungeOf(e, -1), 0);
    assert.ok(lungeOf(e, ACT_MS.swallow * SWALLOWED * 0.5) > 0.9);
    assert.ok(lungeOf(e, ACT_MS.swallow * 0.6) < -0.3);
    assert.equal(lungeOf(e, ACT_MS.swallow), 0);
    assert.equal(lungeOf(act("birth", 1), 10), 0);
  });

  it("beats faster in a quick cell and stands while the drop stands", () => {
    const { frame } = pond();
    const m = new Motion();
    frame.rest[0] = frame.rest[1] = 0;
    frame.swim[0] = 1;
    frame.swim[1] = 0;
    m.update(frame, [], [], new Map(), 0, 0);
    const start = m.anim.slice(0, 8);
    m.update(frame, [], [], new Map(), 0.1, 100);
    assert.ok(m.anim[0]! - start[0]! > 2 * (m.anim[4]! - start[4]!));
    const stood = m.anim.slice();
    m.update(frame, [], [], new Map(), 0, 5000);
    assert.deepEqual(m.anim, stood);
  });

  it("draws a waist on a cell that is about to divide", () => {
    const { frame } = pond();
    const m = new Motion();
    m.update(frame, [], [], new Map([[frame.id[0]!, 1]]), 0, 0);
    assert.equal(m.anim[3], 1);
    assert.equal(m.anim[7], 0);
  });

  it("forgets the cells that are gone", () => {
    const { frame } = pond();
    const m = new Motion();
    m.update(frame, [], [], new Map(), 0.02, 0);
    assert.equal(m.known, frame.count);
    frame.count = 1;
    for (let i = 0; i < 240; i++) m.update(frame, [], [], new Map(), 0.02, i);
    assert.equal(m.known, 1);
  });
});

describe("light between the cells", () => {
  it("is one mesh; every event and every bond adds its picture", () => {
    const { frame } = pond();
    const g = new GlowLayer();
    const [a, b] = [frame.id[0]!, frame.id[1]!];
    const count = (acts: Act[], bonds: Bond[] = [], more = {}) => {
      g.update(frame, acts, bonds, { ...OPTS, halos: false, now: 100, ...more });
      return g.count;
    };
    assert.equal(count([]), 0);
    assert.equal(g.mesh.visible, false);
    assert.equal(count([act("birth", a, b)]), 1);
    assert.equal(count([act("burst", -1)]), 2);
    assert.equal(count([act("bite", a, b)]), 1);
    assert.equal(count([act("swallow", a)], [], { now: ACT_MS.swallow * 0.7 }), 1);
    // two cells side by side share a beam; a cell far above the other one does not
    frame.x[1] = frame.x[0]! + 0.1;
    frame.y[1] = frame.y[0]!;
    frame.z[1] = frame.z[0]!;
    const bond = { kind: "share", a, b, hue: 100, ends: null } as unknown as Bond;
    assert.equal(count([], [bond]), 1);
    frame.y[1] = frame.y[0]! + 40;
    assert.equal(count([], [bond]), 0);
    g.dispose();
  });

  it("makes every living cell shine at night", () => {
    const { frame } = pond();
    const g = new GlowLayer();
    g.update(frame, [], [], { ...OPTS, night: 1 });
    let alive = 0;
    for (let i = 0; i < frame.count; i++) if (!frame.rest[i] && frame.radius[i]! > 0) alive++;
    assert.equal(g.count, alive);
    g.dispose();
  });
});

describe("water and glass", () => {
  it("paints calm water with thin bright lines, and the tile has no seam", () => {
    const n = 64;
    const t = causticTile(n);
    let sum = 0;
    let top = 0;
    let seam = 0;
    let inside = 0;
    const at = (x: number, y: number) => t[(y * n + x) * 4]!;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        sum += at(x, y);
        top = Math.max(top, at(x, y));
      }
      seam += Math.abs(at(n - 1, y) - at(0, y));
      inside += Math.abs(at(20, y) - at(21, y));
    }
    assert.ok(top > 200, `${top}`);
    assert.ok(sum / (n * n) < 110, `${sum / (n * n)}`);
    assert.ok(seam < inside * 2.5 + 200, `${seam} against ${inside}`);
  });

  it("shares one set of uniforms between the body, the shell and the ground, with no grid until it is asked for", () => {
    const d = new DropletMesh(new World(1).droplet);
    const lens = new LensFx(d.water);
    for (const m of [d.body, d.shell, lens.substrate]) assert.equal((m.material as THREE.ShaderMaterial).uniforms.uTime, d.water.uTime);
    assert.equal(d.water.uGrid.value, 0);
    // colour behind the cells, light over them
    assert.ok(d.body.renderOrder < 1.5 && d.shell.renderOrder > 2.5);
    d.setPlasma(true);
    assert.equal(d.water.uPlasma.value, 1);
    lens.dispose();
    d.dispose();
  });

  it("starts without the grid and without the heavy focus effect", () => {
    assert.equal(defaultToggles().dof, false);
    assert.ok(!loadSettings().grid);
  });
});

describe("cost and honesty of the scene", () => {
  it("needs no lights, no shadow maps and no picture files for a cell", () => {
    const u = createCellUniforms();
    for (const b of ORG_BUCKETS) {
      const m = cellMaterial(b, u);
      assert.equal(m.lights, false);
      assert.equal(m.uniforms.uTime, u.uTime);
      m.dispose();
    }
    const layer = new OrganismLayer();
    layer.group.traverse((o) => assert.equal(o.castShadow || o.receiveShadow, false));
    layer.dispose();
  });

  it("draws much fewer triangles on the Low level", () => {
    for (const w of [makeBloodBenchWorld(), new World(3)]) {
      const { frame } = pond(w);
      const layer = new OrganismLayer();
      const eye = new THREE.Vector3(0, 1e6, 0);
      const cost = () => {
        layer.update(frame, 0, eye);
        let n = 0;
        layer.group.traverse((o) => {
          const m = o as THREE.InstancedMesh;
          if (m.isInstancedMesh && m.visible) n += m.count * (m.geometry.index!.count / 3);
        });
        return n;
      };
      const fine = cost();
      layer.setClear(false);
      const plain = cost();
      assert.ok(plain <= fine * 0.65, `${plain} of ${fine}`);
      layer.setClear(true);
      assert.equal(cost(), fine);
      layer.dispose();
    }
  });

  it("keeps every cell when a group outgrows its buffers", () => {
    const { frame } = pond();
    const n = Math.min(300, frame.id.length);
    for (let i = 0; i < n; i++) {
      frame.id[i] = i + 1;
      frame.bucket[i] = 0;
      frame.radius[i] = 0.1;
      frame.x[i] = i;
      frame.flags[i] = 0;
    }
    frame.count = n;
    const layer = new OrganismLayer();
    layer.update(frame, 0, new THREE.Vector3(0, 1e6, 0));
    const mesh = layer.group.children[0] as THREE.InstancedMesh;
    assert.equal(mesh.count, n);
    const xs = new Set<number>();
    for (let i = 0; i < n; i++) xs.add(mesh.instanceMatrix.array[i * 16 + 12]!);
    assert.equal(xs.size, n);
    layer.dispose();
  });

  it("shows a swallowed cell as a guest under a name that no cell has", () => {
    const { w, frame } = pond();
    const n = frame.count;
    assert.ok(addGhost(frame, w.orgs[0]!, { x: 0, y: 1, z: 0 }, 0.1, 0));
    assert.equal(frame.count, n + 1);
    assert.ok(frame.id[n]! < 0);
  });

  it("reads the world and never writes it, in water and in blood", () => {
    for (const make of [() => new World(5), makeBloodBenchWorld]) {
      const a = make();
      const b = make();
      const acts = new CellActs();
      const fx = new DropFx();
      const motion = new Motion();
      const glow = new GlowLayer();
      const layer = new OrganismLayer();
      const { frame, poses } = pond(a);
      for (let i = 0; i < 90; i++) {
        a.step(1 / 30);
        b.step(1 / 30);
        const now = i * 120;
        recordPoses(a, poses, i / 30);
        collectOrganisms(a, poses, i / 30, frame, 2);
        acts.look(a, now);
        fx.ambience(a, now);
        fx.shaft(now);
        motion.update(frame, acts.acts, acts.bonds, acts.ripe, 0.03, now);
        layer.update(frame, i, new THREE.Vector3(0, 10, 0));
        glow.update(frame, acts.acts, acts.bonds, { ...OPTS, now, night: 1 });
      }
      assert.equal(a.rng.state, b.rng.state);
      assert.equal(fnv1a(JSON.stringify(a.capture())), fnv1a(JSON.stringify(b.capture())));
    }
  });
});

describe("shaft of light under a tool", () => {
  it("stands only while a beam or a mutation is shown", () => {
    const fx = new DropFx();
    assert.equal(fx.shaft(0), null);
    fx.splash("mutate", [1, 1, 1] as never, 10, 20, 0, true);
    assert.equal(fx.shaft(200)?.x, 10);
    assert.equal(fx.shaft(60_000), null);
  });
});
