import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { advancePond } from "../sim/perf/clock.ts";
import { World } from "../sim/world.ts";
import { CameraRig } from "./camera.ts";
import { collectOrganisms, createOrgFrame, recordPoses } from "./data.ts";
import { Glide } from "./glide.ts";
import { PoseBuffer } from "./interp.ts";

const DT = 1 / 60;
const at = () => ({ x: 0, y: 0, z: 0 });

describe("soft display of sudden moves", () => {
  it("usual swimming is shown where the model has it", () => {
    const g = new Glide();
    const out = at();
    for (let i = 0; i < 300; i++) {
      g.begin(i, DT);
      g.show(1, Math.sin(i * 0.01), Math.cos(i * 0.01), 0, 1, out);
    }
    assert.ok(Math.hypot(out.x - Math.sin(2.99), out.y - Math.cos(2.99)) < 1e-6);
  });

  it("a push of many radii takes about 0.3 s and has no jerk", () => {
    const g = new Glide();
    const out = at();
    let last = 0;
    let biggest = 0;
    let after = 0;
    for (let i = 0; i < 60; i++) {
      g.begin(i, DT);
      g.show(1, i < 20 ? 0 : 10, 0, 0, 1, out);
      biggest = Math.max(biggest, Math.abs(out.x - last));
      last = out.x;
      if (i === 20) assert.ok(out.x < 1, `${out.x} at once`);
      if (i === 41) after = out.x;
    }
    assert.ok(biggest < 1.2, `${biggest} in one frame`);
    assert.ok(after > 9, `${after} after 0.35 s`);
    assert.ok(Math.abs(last - 10) < 0.1);
  });

  it("another drop and a cell that comes back do not glide", () => {
    const g = new Glide();
    const out = at();
    g.begin(50, DT);
    g.show(1, 0, 0, 0, 1, out);
    g.begin(3, DT);
    assert.equal(g.show(1, 90, 0, 0, 1, out).x, 90);
    for (let i = 0; i < 5; i++) g.begin(4 + i, DT);
    assert.equal(g.show(1, 5, 0, 0, 1, out).x, 5);
  });
});

/** Enough of an element for the orbit controls. */
const events = { addEventListener() {}, removeEventListener() {} };
const element = () => ({ ...events, style: {}, getRootNode: () => events, ownerDocument: events }) as unknown as HTMLElement;

describe("camera on a cell", () => {
  for (const speed of [1, 5, 20] as const) {
    it(`the target stays in the middle of the screen at speed ×${speed}, a new target is approached`, () => {
      const world = new World(7);
      world.speed = speed;
      const poses = new PoseBuffer();
      const frame = createOrgFrame();
      const glide = new Glide();
      const rig = new CameraRig(element());
      rig.resize(375, 667);
      const out = at();
      const target = new THREE.Vector3();
      let acc = 0;
      let worst = 0;
      let jump = 0;
      let checked = 0;
      let id = -1;
      /** Frame of the last new target: the camera needs its time to get there, also when the old one has died. */
      let since = 0;
      for (let i = 0; i < 60 * 30; i++) {
        acc = advancePond(world, DT, acc, "full").acc;
        recordPoses(world, poses, i * DT);
        collectOrganisms(world, poses, i * DT, frame);
        glide.begin(world.time, DT);
        // another cell every 3 s; one that died is replaced as well
        if (i % 180 === 0 || !world.find(id)) {
          id = world.orgs.filter((o) => !o.dead)[(i / 60) % 20 | 0]!.id;
          since = i;
        }
        for (let k = 0; k < frame.count; k++) {
          glide.show(frame.id[k]!, frame.x[k]!, frame.y[k]!, frame.z[k]!, frame.radius[k]!, out);
          if (frame.id[k] !== id) continue;
          if (i % 180 === 0) rig.focusSection(out, frame.radius[k]! * 6);
          rig.setFollowTarget({ ...out }, `c${id}`);
          target.set(out.x, out.y, out.z);
        }
        const before = rig.controls.target.clone();
        rig.update(DT);
        if (i - since > 90) {
          jump = Math.max(jump, before.distanceTo(rig.controls.target));
          rig.camera.updateMatrixWorld();
          target.project(rig.camera);
          worst = Math.max(worst, Math.abs(target.x), Math.abs(target.y));
          checked++;
        }
      }
      assert.ok(checked > 800);
      assert.ok(worst < 0.02, `off the middle by ${(worst * 100).toFixed(1)} %`);
      assert.ok(jump < 1, `${jump.toFixed(2)} in one frame`);
    });
  }

  it("a panel refits the section only while the person has not chosen the distance", () => {
    const rig = new CameraRig(element());
    const p = { x: 1, y: 1, z: 1 };
    const run = () => {
      for (let i = 0; i < 180; i++) {
        rig.setFollowTarget(p, "c1");
        rig.update(DT);
      }
      return rig.camera.position.distanceTo(rig.controls.target);
    };
    rig.focusSection(p, 1);
    assert.ok(Math.abs(run() - 1) < 0.02);
    rig.refit(2);
    assert.ok(Math.abs(run() - 2) < 0.03);
    rig.zoomBy(3);
    const mine = run();
    rig.refit(2);
    assert.ok(Math.abs(run() - mine) < 1e-6);
  });

  it("a lost target leaves the camera where it is; the overview follows the drop until it is moved", () => {
    const rig = new CameraRig(element());
    rig.focusPoint({ x: 2, y: 1, z: 0 }, 3);
    for (let i = 0; i < 120; i++) {
      rig.setFollowTarget({ x: 2, y: 1, z: 0 }, "c1");
      rig.update(DT);
    }
    const was = rig.camera.position.clone();
    for (let i = 0; i < 60; i++) {
      rig.setFollowTarget(null, "l3:4");
      rig.update(DT);
    }
    assert.ok(was.distanceTo(rig.camera.position) < 1e-6);

    const settle = () => {
      for (let i = 0; i < 180; i++) rig.update(DT);
      return rig.camera.position.distanceTo(rig.controls.target);
    };
    rig.fit(4, 0.56);
    rig.home(true);
    const dry = settle();
    rig.keepFramed(8, 0.56, 0.8);
    assert.ok(Math.abs(settle() / dry - 2) < 0.02);
    rig.zoomBy(1.5);
    const mine = settle();
    rig.keepFramed(4, 0.56, 0.8);
    assert.ok(Math.abs(settle() - mine) < 1e-6);
  });
});
