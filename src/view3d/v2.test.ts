import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as THREE from "three";
import { World, type FieldView } from "../sim/world.ts";
import { fieldVolume } from "../sim/world/views.ts";
import { clampClipSeconds } from "./capture.ts";
import { collectOrganisms, createOrgFrame, FLAG_SELECTED } from "./data.ts";
import { CELL_SCALES, DEFAULT_CELL_SCALE, defaultToggles, EFFECT_MIN, EFFECTS, effectActive, effectAvailable, TRACERS, VOLUME_STEPS } from "./effects.ts";
import { PoseBuffer } from "./interp.ts";
import { isMode, MODES, type MicroscopeMode } from "./microscope.ts";
import { OrganismLayer, NEAR_DISTANCE } from "./organisms.ts";
import { pickOrganism } from "./picking.ts";
import { createTracers, stepTracers, TRACER_MAX } from "./tracers.ts";
import { fieldMeta, FIELD_META, ISO_STEPS, legendStops, normalizeField, transferOf } from "./volume.ts";
import { makeBenchWorld, percentile, summarise } from "./bench.ts";
import { DropletMesh } from "./droplet.ts";
import { LensFx } from "./fx/lens.ts";
import { SUBSTRATE_ORDER } from "../ui/environment-profiles.ts";
import {
  SLIDE_SPAN_3D,
  resolveLensVisuals,
  resolveSlideMaterial,
} from "./substrate-visuals.ts";

const DT = 1 / 30;

describe("effects and quality levels", () => {
  it("heavy effects are High only; cheap ones are available lower", () => {
    for (const e of ["volume", "bloom", "dof"] as const) {
      assert.equal(effectAvailable(e, "low", ), false);
      assert.equal(effectAvailable(e, "medium"), false);
      assert.equal(effectAvailable(e, "high"), true);
    }
    assert.equal(effectAvailable("lens", "low"), false);
    assert.equal(effectAvailable("lens", "medium"), true);
    assert.equal(effectAvailable("tracers", "low"), true);
    assert.deepEqual(Object.keys(EFFECT_MIN).sort(), [...EFFECTS].sort());
  });

  it("an effect runs only when it is both wanted and available", () => {
    const t = defaultToggles();
    assert.equal(t.tracers, false, "currents start off");
    assert.equal(effectActive("bloom", "high", t), true);
    assert.equal(effectActive("bloom", "medium", t), false);
    t.bloom = false;
    assert.equal(effectActive("bloom", "high", t), false);
  });

  it("budgets grow with the level", () => {
    assert.ok(TRACERS.low < TRACERS.medium && TRACERS.medium < TRACERS.high && TRACERS.high <= TRACER_MAX);
    assert.equal(VOLUME_STEPS.low, 0);
    assert.ok(VOLUME_STEPS.high > VOLUME_STEPS.medium);
  });

  it("cell display scale defaults to x2 and offers x1..x4", () => {
    assert.equal(DEFAULT_CELL_SCALE, 2);
    assert.deepEqual([...CELL_SCALES], [1, 2, 3, 4]);
  });

  it("microscope modes", () => {
    for (const m of ["sky", "bright", "dark", "phase"]) assert.ok(isMode(m) && MODES[m]!.label.length > 0);
    assert.equal(isMode("nope"), false);
    assert.equal(MODES.dark.bg?.[0], "#02060a");
  });

  it("clip length is 5..15 s", () => {
    assert.equal(clampClipSeconds(1), 5);
    assert.equal(clampClipSeconds(10), 10);
    assert.equal(clampClipSeconds(99), 15);
  });
});

describe("display scale and picking", () => {
  it("scales the shown radius and the picking radius with it", () => {
    const w = new World(7);
    for (let i = 0; i < 60; i++) w.step(DT);
    const poses = new PoseBuffer();
    poses.begin(w.time, 0);
    for (const o of w.orgs) poses.set(o.id, o.x, o.y, o.z, o.angle);
    const f1 = createOrgFrame();
    const f2 = createOrgFrame();
    const n = collectOrganisms(w, poses, 0, f1, 1);
    collectOrganisms(w, poses, 0, f2, 2);
    assert.ok(n > 0);
    for (let i = 0; i < n; i++) assert.ok(Math.abs(f2.radius[i]! - 2 * f1.radius[i]!) < 1e-6, "radius doubles");
    // A ray that grazes the x2 cell (between 1.35·r and 1.35·2r) misses at x1 and hits at x2.
    const i = 0;
    const r1 = f1.radius[i]!;
    const o = { x: f1.x[i]! + r1 * 2, y: f1.y[i]! + 10, z: f1.z[i]! };
    const d = { x: 0, y: -1, z: 0 };
    assert.notEqual(pickOrganism(f2, o, d, 0), -1);
    const slot1 = pickOrganism(f1, o, d, 0);
    assert.ok(slot1 === -1 || slot1 !== i, "x1 cell is not hit at 2r offset");
  });
});

describe("fields on fixed ranges", () => {
  it("every selectable field has a range and clamps to 0..1", () => {
    const kinds: FieldView[] = ["oxygen", "co2", "ph", "doc", "nutrient", "eps", "signal", "phage", "temp", "evap", "tension", "deposit"];
    for (const k of kinds) {
      const m = FIELD_META[k]!;
      assert.ok(m && m.hi > m.lo && m.unit.length > 0, k);
      assert.equal(normalizeField(k, m.lo - 100), 0);
      assert.equal(normalizeField(k, m.hi + 100), 1);
      assert.ok(Math.abs(normalizeField(k, (m.lo + m.hi) / 2) - 0.5) < 1e-9);
      assert.equal(legendStops(k, 5).length, 5);
    }
    assert.equal(ISO_STEPS, 8);
    assert.equal(fieldMeta("unknown").hi, 1);
  });

  it("a real world's oxygen sits inside its fixed range (the colour means something)", () => {
    const w = new World(7);
    for (let i = 0; i < 200; i++) w.step(DT);
    w.setFieldView("oxygen");
    const v = fieldVolume(w)!;
    const m = FIELD_META.oxygen!;
    assert.ok(v.min >= m.lo && v.max <= m.hi, `oxygen ${v.min}..${v.max}`);
  });

  it("transfer functions: pH is diverging, the others are not", () => {
    assert.equal(transferOf("ph").diverging, true);
    assert.equal(transferOf("oxygen").diverging, false);
    assert.ok(transferOf("oxygen").high[2] > transferOf("oxygen").high[0], "oxygen fog is blue");
    assert.ok(transferOf("doc").high[0] > transferOf("doc").high[2], "DOC clouds are amber");
  });
});

describe("level of detail and flagella", () => {
  it("near cells get the detailed geometry and a flagellum; far cells the coarse one", () => {
    const layer = new OrganismLayer(8, 48, false);
    layer.setFlagella(true);
    const f = createOrgFrame(8);
    for (let i = 0; i < 2; i++) {
      f.id[i] = i + 1;
      f.bucket[i] = 0;
      f.radius[i] = 0.3;
      f.motile[i] = 0.8;
      f.x[i] = i * (NEAR_DISTANCE * 3);
      f.y[i] = 0.5;
      f.z[i] = 0;
    }
    f.count = 2;
    layer.update(f, 0, new THREE.Vector3(0, 3, 0));
    assert.equal(layer.nearCount, 1);
    assert.equal(layer.flagellaCount, 1);
    layer.setFlagella(false);
    layer.update(f, 0, new THREE.Vector3(0, 3, 0));
    assert.equal(layer.flagellaCount, 0);
    f.flags[0] = FLAG_SELECTED;
    layer.update(f, 0, new THREE.Vector3(0, 3, 0));
    assert.equal(layer.drawCalls >= 2, true);
    layer.dispose();
  });
});

describe("tracers", () => {
  it("are deterministic, stay inside the drop and follow model time", () => {
    const run = () => {
      const w = new World(7);
      const t = createTracers();
      for (let i = 0; i < 90; i++) {
        w.step(DT);
        stepTracers(t, w, 200);
      }
      return t;
    };
    const a = run();
    const b = run();
    assert.deepEqual(Array.from(a.head.subarray(0, 600)), Array.from(b.head.subarray(0, 600)));
    assert.equal(a.count, 200);
    for (let i = 0; i < a.count; i++) assert.ok(Number.isFinite(a.head[i * 3]! + a.head[i * 3 + 1]! + a.head[i * 3 + 2]!));
  });
});

describe("benchmark", () => {
  it("summarises frame times", () => {
    assert.equal(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.95), 10);
    assert.equal(percentile([], 0.5), 0);
    const s = summarise(new Array(100).fill(20));
    assert.ok(Math.abs(s.fpsAvg - 50) < 1e-9 && Math.abs(s.fps5 - 50) < 1e-9);
    const mixed = summarise([...new Array(90).fill(10), ...new Array(10).fill(50)]);
    assert.ok(mixed.fps5 < mixed.fpsAvg);
  });

  it("builds its own world of about 300 cells and never touches the save", () => {
    const proto = World.prototype as unknown as { persist: () => void; restore: () => void };
    const persist = proto.persist;
    const restore = proto.restore;
    let touched = 0;
    proto.persist = () => void touched++;
    proto.restore = () => void touched++;
    try {
      const w = makeBenchWorld();
      assert.ok(w.living() >= 280 && w.living() <= 340, `living ${w.living()}`);
      const again = makeBenchWorld();
      assert.equal(again.living(), w.living(), "fixed seed gives the same population");
    } finally {
      proto.persist = persist;
      proto.restore = restore;
    }
    assert.equal(touched, 0);
  });

  it("DropletMesh and LensFx adapt slide materials, shader uniforms, and pond-sized span across all 6 substrates", () => {
    const w = new World(1);
    const droplet = new DropletMesh(w.droplet);
    const lens = new LensFx();
    const modes: readonly MicroscopeMode[] = ["sky", "bright", "dark", "phase"];

    try {
      assert.ok(SLIDE_SPAN_3D >= 60);
      assert.equal((droplet.slide.geometry as THREE.BoxGeometry).parameters.width, SLIDE_SPAN_3D);
      assert.equal((lens.substrate.geometry as THREE.PlaneGeometry).parameters.width, SLIDE_SPAN_3D);

      const seenHex = new Set<number>();
      for (const sub of SUBSTRATE_ORDER) {
        for (const m of modes) {
          droplet.setSubstrate(sub, m);
          const expectedSlide = resolveSlideMaterial(sub, m);
          const slideMat = droplet.slide.material as THREE.MeshStandardMaterial;
          assert.equal(slideMat.color.getHex(), expectedSlide.color);
          assert.equal(slideMat.roughness, expectedSlide.roughness);
          assert.equal(slideMat.metalness, expectedSlide.metalness);
          assert.equal(slideMat.opacity, expectedSlide.opacity);
          if (m === "sky") seenHex.add(slideMat.color.getHex());

          lens.setSubstrate(sub, m, true);
          const expectedLens = resolveLensVisuals(sub, m, true);
          assert.ok(Math.abs(lens.uniforms.uCaustic.value - expectedLens.caustic) < 1e-12);
          assert.ok(Math.abs(lens.uniforms.uInk.value.r - expectedLens.ink[0]) < 1e-6);
          assert.ok(Math.abs(lens.uniforms.uTint.value.g - expectedLens.tint[1]) < 1e-6);

          lens.setSubstrate(sub, m, false);
          assert.equal(lens.uniforms.uCaustic.value, 0);
        }
      }
      assert.equal(seenHex.size, SUBSTRATE_ORDER.length);
    } finally {
      droplet.dispose();
      lens.dispose();
    }
  });
});
