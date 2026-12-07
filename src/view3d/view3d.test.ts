import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ScalarField } from "../sim/physics/diffusion.ts";
import { CX, CY, World } from "../sim/world.ts";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { DEAD_BUCKET, createOrgFrame } from "./data.ts";
import { PoseBuffer } from "./interp.ts";
import { hash01, valueNoise2 } from "./noise.ts";
import { pickOrganism } from "./picking.ts";
import { AutoQuality } from "./quality.ts";
import { SCENE_PER_UM, capHeightAt, capOf, capProfile, capRadiusAt, pointInDrop, rayDropHit, sceneToWorld, worldToScene } from "./units.ts";
import { layerToW, sampleVolume } from "./volume.ts";
import {
  MIN_DISTANCE_3D,
  magnification3D,
  presetPose3D,
  umPerPixel3D,
} from "../ui/camera-math.ts";
import { niceScaleBar } from "../ui/scale-bar.ts";

// Geometry straight from the model, so radius, height and footprint are mutually consistent.
const drop = new World(1).droplet;

describe("coordinates", () => {
  it("world → scene → world round-trips", () => {
    for (const [x, y, z] of [[CX, CY, 0], [120, 870, 300], [999, 3, 538]] as const) {
      const s = worldToScene(x, y, z);
      const w = sceneToWorld(s.x, s.y, s.z);
      assert.ok(Math.abs(w.x - x) < 1e-9 && Math.abs(w.y - y) < 1e-9 && Math.abs(w.zUm - z) < 1e-9);
    }
  });
  it("the drop centre is the scene origin and units are 100 µm", () => {
    const o = worldToScene(CX, CY, 0);
    assert.deepEqual([o.x, o.y, o.z], [0, 0, 0]);
    const e = worldToScene(CX + 50, CY, 100);
    assert.ok(Math.abs(e.x - 50 * UM_PER_WORLD * SCENE_PER_UM) < 1e-12);
    assert.ok(Math.abs(e.y - 1) < 1e-12, "100 µm of height is one scene unit");
    assert.equal(worldToScene(CX, CY + 10, 0).z > 0, true, "world +y is scene +z (down the screen in the top view)");
  });
});

describe("drop geometry", () => {
  it("cap profile matches height and footprint", () => {
    const cap = capOf(drop);
    const prof = capProfile(cap, 32);
    assert.ok(Math.abs(prof[0]!.y - cap.h) < 1e-6 && Math.abs(prof[0]!.r) < 1e-9, "apex");
    const base = prof[prof.length - 1]!;
    assert.ok(Math.abs(base.y) < 1e-6 && Math.abs(base.r - cap.a) < 1e-6, "contact line");
  });
  it("point in drop", () => {
    assert.equal(pointInDrop(drop, CX, CY, 100), true);
    assert.equal(pointInDrop(drop, CX, CY, drop.heightUm - 1), true);
    assert.equal(pointInDrop(drop, CX, CY, drop.heightUm + 20), false, "above the apex");
    assert.equal(pointInDrop(drop, CX, CY, -1), false, "below the substrate");
    assert.equal(pointInDrop(drop, CX + drop.footprintRadiusWorld + 20, CY, 5), false, "outside the footprint");
    assert.equal(pointInDrop(drop, CX + 300, CY, 20), true);
  });
  it("surface height and radius agree", () => {
    const cap = capOf(drop);
    assert.ok(Math.abs(capHeightAt(cap, 0) - cap.h) < 1e-6);
    assert.ok(Math.abs(capHeightAt(cap, cap.a)) < 1e-3);
    assert.equal(capHeightAt(cap, cap.a + 50), -1);
    const z = capHeightAt(cap, 400);
    assert.ok(Math.abs(capRadiusAt(cap, z) - 400) < 1e-6);
  });
  it("handles contact angles above 90° (taller than a hemisphere)", () => {
    const tall = { radiusUm: 500, heightUm: 800, footprintRadiusUm: 400 };
    const cap = capOf(tall);
    assert.ok(cap.alpha > Math.PI / 2);
    const prof = capProfile(cap, 40);
    assert.ok(Math.abs(prof[0]!.y - 800) < 1e-6);
    assert.ok(Math.abs(prof[prof.length - 1]!.y) < 1e-6);
    assert.ok(capRadiusAt(cap, 300) <= 500 + 1e-9);
  });
  it("rays hit the surface or the substrate", () => {
    const cap = capOf(drop);
    const down = rayDropHit(cap, { x: 100, y: 5000, z: 50 }, { x: 0, y: -1, z: 0 });
    assert.ok(down && down.kind === "surface");
    assert.ok(Math.abs(down.y - capHeightAt(cap, Math.hypot(100, 50))) < 1e-6);
    const side = rayDropHit(cap, { x: 0, y: 10, z: 5000 }, { x: 0, y: 0, z: -1 });
    assert.ok(side && side.kind === "surface" && side.z > 0);
    assert.equal(rayDropHit(cap, { x: 5000, y: 5000, z: 0 }, { x: 0, y: -1, z: 0 }), null);
    const under = rayDropHit(cap, { x: 0, y: 1000, z: 0 }, { x: 0, y: -1, z: 0 });
    assert.ok(under && Math.abs(under.y - cap.h) < 1e-6);
  });
});

describe("noise and interpolation", () => {
  it("is deterministic and in range", () => {
    assert.equal(hash01(5), hash01(5));
    for (let i = 0; i < 200; i++) {
      const h = hash01(i);
      assert.ok(h >= 0 && h < 1);
      const n = valueNoise2(i * 0.37, i * 0.11, 3);
      assert.ok(n >= 0 && n <= 1);
    }
    assert.equal(valueNoise2(1.5, 2.5, 4), valueNoise2(1.5, 2.5, 4));
  });
  it("blends poses and takes the short way round an angle", () => {
    const b = new PoseBuffer();
    b.begin(1, 0);
    b.set(1, 0, 0, 0, 3.0);
    b.begin(2, 0.1);
    b.set(1, 10, 20, 30, -3.0);
    const out = { x: 0, y: 0, z: 0, angle: 0 };
    assert.ok(b.sample(1, 0.1 + b.stepInterval / 2, out));
    assert.ok(Math.abs(out.x - 5) < 1e-9 && Math.abs(out.y - 10) < 1e-9 && Math.abs(out.z - 15) < 1e-9);
    assert.ok(Math.abs(Math.cos(out.angle) - -1) < 1e-6, "halfway between 3.0 and -3.0 through ±π");
    assert.equal(b.sample(99, 0, out), false);
    b.begin(3, 0.2);
    b.set(7, 1, 2, 3, 0);
    assert.ok(b.sample(7, 0.2, out) && out.x === 1, "a newborn cell is shown where it is");
  });
});

describe("volume sampling", () => {
  it("matches ScalarField.sample exactly", () => {
    const f = new ScalarField(16, 16, 4, 0, 100);
    for (let i = 0; i < f.values.length; i++) f.values[i] = Math.sin(i * 0.37) + (i % 7) * 0.1;
    for (const [u, v, w] of [[0, 0, 0], [1, 1, 1], [0.31, 0.77, 0.4], [0.5, 0.5, 0.9], [0.05, 0.93, 0.12]] as const) {
      assert.ok(Math.abs(sampleVolume(f.values, 16, 16, 4, u, v, w) - f.sample(u, v, w)) < 1e-12);
    }
  });
  it("interpolates linearly between layers", () => {
    const vals = new Float32Array(16 * 16 * 4);
    for (let k = 0; k < 4; k++) vals.fill(k, 256 * k, 256 * (k + 1));
    const a = sampleVolume(vals, 16, 16, 4, 0.5, 0.5, 0.25);
    const b = sampleVolume(vals, 16, 16, 4, 0.5, 0.5, 0.5);
    assert.ok(b > a);
    assert.ok(Math.abs(layerToW(1, 4) - 0.125) < 1e-12 && Math.abs(layerToW(4, 4) - 0.875) < 1e-12);
  });
});

describe("picking and quality", () => {
  it("picks the nearest cell along the ray, not dead ones", () => {
    const f = createOrgFrame(4);
    f.count = 3;
    for (let i = 0; i < 3; i++) {
      f.x[i] = 0;
      f.y[i] = 1;
      f.z[i] = i * -2;
      f.radius[i] = 0.2;
      f.bucket[i] = i === 0 ? DEAD_BUCKET : 0;
    }
    const slot = pickOrganism(f, { x: 0, y: 1, z: 10 }, { x: 0, y: 0, z: -1 }, 0.01);
    assert.equal(slot, 1, "skips the dead cell in front");
    assert.equal(pickOrganism(f, { x: 5, y: 1, z: 10 }, { x: 0, y: 0, z: -1 }, 0.01), -1);
    assert.equal(pickOrganism(f, { x: 0.3, y: 1, z: 10 }, { x: 0, y: 0, z: -1 }, 0.5), 1, "min radius makes small cells tappable");
  });
  it("auto quality drops when slow and recovers slowly", () => {
    const q = new AutoQuality("high");
    let changed = null;
    for (let i = 0; i < 60 && !changed; i++) changed = q.frame(1 / 15);
    assert.equal(changed, "medium");
    for (let i = 0; i < 60 && q.level === "medium"; i++) q.frame(1 / 15);
    assert.equal(q.level, "low");
    let up = 0;
    for (let i = 0; i < 1500; i++) if (q.frame(1 / 90)) up++;
    assert.equal(q.level, "high");
    assert.ok(up === 2);
  });
  it("the whole model path used by the view works on a real world", () => {
    const w = new World(3);
    for (let i = 0; i < 30; i++) w.step(1 / 30);
    assert.ok(w.droplet.heightUm > 0);
  });
});

describe("camera presets and scale bar math", () => {
  it("computes consistent 3D preset poses, zoom magnification, and µm scale bar for real drop geometry", () => {
    const footprintScene = drop.footprintRadiusUm * SCENE_PER_UM;
    const homeDist = (footprintScene * 1.25) / Math.tan((38 * Math.PI) / 360);
    assert.ok(homeDist > 10);

    const top = presetPose3D("top", homeDist);
    const iso = presetPose3D("iso", homeDist);
    const side = presetPose3D("side", homeDist);
    assert.ok(top.position.y > iso.position.y && iso.position.y > side.position.y);

    const closeScale = umPerPixel3D(MIN_DISTANCE_3D, 38, 800, 100);
    const overviewScale = umPerPixel3D(homeDist, 38, 800, 100);
    assert.ok(closeScale > 0 && closeScale < overviewScale);
    assert.ok(magnification3D(MIN_DISTANCE_3D, homeDist) > 10);

    const barClose = niceScaleBar(closeScale);
    const barOverview = niceScaleBar(overviewScale);
    assert.ok(barClose !== null && barOverview !== null);
    assert.ok(barClose.um < barOverview.um);
  });
});
