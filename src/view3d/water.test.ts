import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { World } from "../sim/world.ts";
import { DropletMesh } from "./droplet.ts";
import { SCENE_PER_UM } from "./units.ts";

describe("water of the drop", () => {
  it("keeps every suspended speck inside the cap", () => {
    const d = new DropletMesh(new World(1).droplet);
    const p = d.specks.points.geometry.getAttribute("position");
    const R = d.cap.R * SCENE_PER_UM;
    const c = d.cap.c * SCENE_PER_UM;
    for (let i = 0; i < p.count; i++) {
      assert.ok(p.getY(i) > 0);
      assert.ok(Math.hypot(p.getX(i), p.getY(i) - c, p.getZ(i)) < R);
      assert.ok(Math.hypot(p.getX(i), p.getZ(i)) <= d.cap.a * SCENE_PER_UM);
    }
    d.dispose();
  });

  it("is a small unlit shader without transmission", () => {
    const d = new DropletMesh(new World(1).droplet);
    const m = d.shell.material as THREE.ShaderMaterial;
    assert.ok(m.isShaderMaterial);
    assert.equal(m.lights, false);
    assert.equal(m.depthWrite, false);
    d.dispose();
  });
});
