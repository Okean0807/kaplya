import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fnv1a } from "../sim/lab/hash.ts";
import { World, type FieldView } from "../sim/world.ts";
import { fieldVolume, flowAtMany, lightLevelAt } from "../sim/world/views.ts";
import { createTracers, stepTracers } from "./tracers.ts";
import { collectLight, collectOrganisms, collectParticles, createOrgFrame, createParticleFrame, recordPoses, type LightFrame } from "./data.ts";
import { PoseBuffer } from "./interp.ts";
import { makeBloodBenchWorld } from "./bench.ts";
import { planOf } from "./xray/plan.ts";
import { bloodReadings } from "../ui/blood.ts";
import { antibodyCover, bloodRows, readBloodLook } from "../ui/blood-look.ts";
import { cellCard, readCellFacts } from "../ui/xray-cards.ts";
import { kindOf } from "../ui/xray-kind.ts";
import { readWorldEventFeed } from "../ui/events.ts";
import { readCellDetails } from "../ui/inspect.ts";
import { SUBSTRATE_ORDER, applySubstrate } from "../ui/environment-profiles.ts";
import { type MicroscopeMode } from "./microscope.ts";
import {
  resolve2DSubstrateStyle,
  resolveLensVisuals,
  resolveSlideMaterial,
} from "./substrate-visuals.ts";

const DT = 1 / 30;
const STEPS = 300;
const VIEWS: (FieldView | null)[] = [null, "oxygen", "co2", "ph", "doc", "nutrient", "flow", "eps", "signal", "phage", "temp", "evap", "tension", "deposit"];

function digest(w: World) {
  const snap = w.snapshot() as unknown as Record<string, unknown>;
  const { pace: _pace, ...rest } = snap;
  void _pace;
  return { capture: fnv1a(JSON.stringify(w.capture())), snapshot: fnv1a(JSON.stringify(rest)), rng: w.rng.state };
}

/** The same promise for the plasma drop (PR 22E): 3D data, the panel and the X-ray only read it. */
function plasmaStaysUntouched() {
  const a = makeBloodBenchWorld();
  const b = makeBloodBenchWorld();
  assert.deepEqual(digest(a), digest(b));
  const poses = new PoseBuffer();
  const orgs = createOrgFrame();
  const parts = createParticleFrame();
  let looks = 0;
  for (let i = 0; i < 40; i++) {
    a.step(DT);
    b.step(DT);
    recordPoses(a, poses, i * DT);
    collectOrganisms(a, poses, i * DT, orgs, 2);
    collectParticles(a, 1, parts);
    bloodReadings(a);
    const cell = a.orgs[(i * 7) % a.orgs.length]!;
    const details = readCellDetails(a, cell.id);
    const look = readBloodLook(a, cell.id);
    if (details && look) {
      looks++;
      assert.ok(cellCard("membrane", readCellFacts(a, details)!, false));
      planOf(details, "low", kindOf(details), look);
      bloodRows(look, true);
    }
    for (const p of a.blood!.adaptive.particles.slice(0, 2)) antibodyCover(a, p);
  }
  assert.ok(looks > 20);
  assert.deepEqual(digest(a), digest(b));
}

describe("3D view is read-only", () => {
  it("preparing 3D data every step leaves capture, snapshot and RNG state untouched", () => {
    const a = new World(7);
    const b = new World(7);
    const poses = new PoseBuffer();
    const orgs = createOrgFrame();
    const parts = createParticleFrame();
    const light: LightFrame = { x: 0, y: 0, z: 0, power: 1, weather: "clear", season: "spring" };
    const tracers = createTracers();
    const xy = new Float32Array(64);
    const surf = new Uint8Array(32);
    const flow = new Float32Array(64);
    for (let k = 0; k < 32; k++) {
      xy[k * 2] = 300 + k * 12;
      xy[k * 2 + 1] = 280 + (k % 5) * 20;
      surf[k] = k % 2;
    }
    let volumes = 0;
    let lit = 0;
    for (let i = 0; i < STEPS; i++) {
      // The field selection is part of the model's state, so both worlds get the same one.
      const view = VIEWS[Math.floor(i / 20) % VIEWS.length] ?? null;
      a.setFieldView(view);
      b.setFieldView(view);
      a.step(DT);
      b.step(DT);
      // World A only: everything the 3D view reads. Every step, at several interpolation times.
      recordPoses(a, poses, i * DT);
      collectOrganisms(a, poses, i * DT + 0.01, orgs);
      collectOrganisms(a, poses, i * DT + 0.02, orgs, 3); // magnified display, glow and flagella data
      for (let k = 0; k < orgs.count; k++) if (orgs.glow[k]! > 0) lit++;
      // New V2 read functions: tracers (flow field), flow samples, light level.
      stepTracers(tracers, a, 120 + (i % 3) * 100);
      flowAtMany(a, xy, surf, 32, flow);
      lightLevelAt(a, xy[0]!, xy[1]!);
      collectParticles(a, 1, parts);
      collectParticles(a, 0.35, parts);
      collectLight(a, light);
      if (fieldVolume(a)) volumes++;
      void a.droplet;
    }
    assert.ok(volumes > 100, "field volumes were actually produced");
    assert.ok(lit > 0, "photosynthesizers glowed at least once");
    assert.ok(tracers.count >= 120, "tracers were advected");
    assert.deepEqual(digest(a), digest(b));
    plasmaStaysUntouched();
  });

  it("the prepared data describes the model", () => {
    const w = new World(7);
    for (let i = 0; i < 120; i++) w.step(DT);
    const poses = new PoseBuffer();
    const orgs = createOrgFrame();
    const parts = createParticleFrame();
    recordPoses(w, poses, 0);
    const n = collectOrganisms(w, poses, 0, orgs);
    assert.equal(n, w.orgs.length);
    for (let i = 0; i < n; i++) {
      assert.ok(Number.isFinite(orgs.x[i]! + orgs.y[i]! + orgs.z[i]! + orgs.yaw[i]! + orgs.radius[i]!));
      assert.ok(orgs.y[i]! >= 0, "a cell is never below the substrate");
    }
    collectParticles(w, 1, parts);
    assert.ok(parts.count.mineral + parts.count.plankton > 0);
    w.setFieldView("oxygen");
    const vol = fieldVolume(w);
    assert.ok(vol && vol.nx === 16 && vol.ny === 16 && vol.nz === w.chemicals.nz && vol.values.length === vol.nx * vol.ny * vol.nz && !vol.planar);
    w.setFieldView("temp");
    assert.equal(fieldVolume(w)?.planar, true);
    w.setFieldView("flow");
    assert.equal(fieldVolume(w), null);
  });

  it("readCellDetails and readWorldEventFeed are strictly read-only over 300 steps", () => {
    const a = new World(7);
    const b = new World(7);
    assert.deepEqual(digest(a), digest(b));

    let checked = 0;
    for (let i = 0; i < STEPS; i++) {
      a.step(DT);
      b.step(DT);
      const cell = a.orgs[i % Math.max(1, a.orgs.length)];
      const details = readCellDetails(a, cell?.id ?? null);
      if (details) {
        checked++;
        assert.equal(details.loci.length, 23);
        assert.equal(details.medium.glucose, null);
        assert.equal(details.medium.antibiotic, null);
        assert.equal(details.medium.copper, null);
      }
      readWorldEventFeed(a, {
        mode: i % 2 === 0 ? "chronicle" : "journal",
        category: "all",
      });
    }

    assert.ok(checked > 200, "readCellDetails inspected live cells across steps");
    assert.equal(a.chemicals.lazy, null);
    assert.deepEqual(digest(a), digest(b));
  });

  it("readCellDetails reads dosed lazy substances without mutating World", () => {
    const a = new World(11);
    a.addSubstanceUniform("glucose", 0.08);
    a.addSubstanceUniform("antibiotic", 0.04);

    const b = new World(11);
    b.addSubstanceUniform("glucose", 0.08);
    b.addSubstanceUniform("antibiotic", 0.04);

    assert.deepEqual(digest(a), digest(b));

    let glucoseRead = 0;
    let abxRead = 0;
    for (let i = 0; i < 60; i++) {
      a.step(DT);
      b.step(DT);
      const target = a.orgs[i % Math.max(1, a.orgs.length)];
      const details = readCellDetails(a, target?.id ?? null);
      if (details) {
        assert.equal(details.medium.copper, null);
        if (details.medium.glucose !== null && details.medium.glucose > 0) glucoseRead++;
        if (details.medium.antibiotic !== null && details.medium.antibiotic > 0) abxRead++;
      }
    }

    assert.ok(glucoseRead > 0 && abxRead > 0, "dosed lazy substances were observed");
    assert.equal(a.chemicals.anyField("copper"), undefined);
    assert.deepEqual(digest(a), digest(b));
  });

  it("resolving 3D and 2D substrate visuals across all 6 substrates and 4 microscope modes leaves World and RNG untouched", () => {
    const a = new World(19);
    const b = new World(19);
    const modes: readonly MicroscopeMode[] = ["sky", "bright", "dark", "phase"];

    for (let i = 0; i < 120; i++) {
      if (i % 20 === 0) {
        const sub = SUBSTRATE_ORDER[(i / 20) % SUBSTRATE_ORDER.length]!;
        applySubstrate(a, sub);
        applySubstrate(b, sub);
      }
      a.step(DT);
      b.step(DT);

      for (const m of modes) {
        const slide = resolveSlideMaterial(a.substrate, m);
        const lens = resolveLensVisuals(a.substrate, m, i % 2 === 0);
        const c2d = resolve2DSubstrateStyle(a.substrate, m);
        assert.ok(Number.isFinite(slide.opacity) && Number.isFinite(lens.caustic));
        assert.ok(typeof c2d.ringStroke === "string");
      }
    }

    assert.equal(a.chemicals.lazy, null);
    assert.deepEqual(digest(a), digest(b));
  });
});
