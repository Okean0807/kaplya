import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GasExchangeModel, type GasState } from "./gas.ts";
import { ScalarField } from "../physics/diffusion.ts";
import { effectiveColumnHeightUm } from "../physics/droplet.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { fieldVolume } from "../world/views.ts";
import { CX, CY, World } from "../world.ts";
import { ChemicalEnvironment, GRID_NZ } from "./environment.ts";

const DT = 1 / 30;
const NX = 16;
const NY = 16;

function layerMean(f: ScalarField, k: number) {
  let sum = 0;
  for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) sum += f.get(i, j, k);
  return sum / (f.nx * f.ny);
}

/** Deterministic pseudo-random in [0, 1). */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Amplitude of the cos(pi z / H) mode of a horizontally uniform column (cell-centred projection). */
function cosineAmplitude(f: ScalarField) {
  let num = 0;
  let den = 0;
  for (let k = 0; k < f.nz; k++) {
    const phi = Math.cos((Math.PI * (k + 0.5)) / f.nz);
    num += layerMean(f, k) * phi;
    den += phi * phi;
  }
  return num / den;
}

function cosineField(nz: number, d: number) {
  const f = new ScalarField(NX, NY, nz, 0, d);
  for (let k = 0; k < nz; k++) {
    const v = 1 + 0.5 * Math.cos((Math.PI * (k + 0.5)) / nz);
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) f.values[i + NX * (j + NY * k)] = v;
  }
  f.touch();
  return f;
}

function randomField(nz: number, d: number, seed: number) {
  const rnd = lcg(seed);
  const f = new ScalarField(NX, NY, nz, 0, d);
  for (let i = 0; i < f.values.length; i++) f.values[i] = rnd() < 0.1 ? 0 : 0.1 + 3 * rnd();
  f.touch();
  return f;
}

describe("Phase 16: anisotropic vertical diffusion and GRID_NZ = 6 (A021)", () => {
  it("vertical relaxation is nz-invariant when dz = H / nz (cosine mode decays at D (pi/H)^2)", () => {
    const D = 700;
    const H = 100;
    const t = 0.5;
    const dt = 0.01;
    const expected = Math.exp(-D * (Math.PI / H) ** 2 * t);
    const decay: number[] = [];
    for (const nz of [4, 6, 12]) {
      const f = cosineField(nz, D);
      const a0 = cosineAmplitude(f);
      for (let s = 0; s < Math.round(t / dt); s++) f.diffuse(dt, 10, undefined, H / nz);
      const r = cosineAmplitude(f) / a0;
      decay.push(r);
      assert.ok(Math.abs(r - expected) / expected < 0.06, `nz=${nz}: decay ${r} vs analytic ${expected}`);
    }
    // refining the grid converges: nz = 6 is closer to nz = 12 than nz = 4 is
    assert.ok(Math.abs(decay[1]! - decay[2]!) < Math.abs(decay[0]! - decay[2]!), decay.join(","));
  });

  it("the Z TDMA step conserves mass, stays non-negative and obeys the maximum principle under extreme anisotropy", () => {
    for (const dz of [0.01, 1, 20, 1e4]) {
      // dz = 0.01 um is far below the model's clamp (dz >= 1 um); rounding then scales with D*dt/dz^2 (~3e5)
      const massTol = dz < 1 ? 1e-9 : 1e-12;
      for (const withResistance of [false, true]) {
        const f = randomField(GRID_NZ, 800, 17);
        const res = withResistance ? Float64Array.from({ length: f.values.length }, (_, i) => ((i * 7) % 11) / 12) : undefined;
        let hi = 0;
        for (const v of f.values) hi = Math.max(hi, v);
        const m0 = f.values.reduce((s, v) => s + v, 0);
        for (let s = 0; s < 40; s++) f.diffuse(DT, 10, res, dz);
        const m1 = f.values.reduce((s, v) => s + v, 0);
        let lo = Infinity;
        let top = 0;
        for (const v of f.values) {
          lo = Math.min(lo, v);
          top = Math.max(top, v);
        }
        assert.ok(Math.abs(m1 - m0) / m0 < massTol, `dz ${dz} res ${withResistance}: mass drift ${(m1 - m0) / m0}`);
        assert.ok(lo >= 0, `dz ${dz}: negative ${lo}`);
        assert.ok(top <= hi * (1 + 1e-12), `dz ${dz}: max principle ${top} > ${hi}`);
        assert.ok(f.values.every(Number.isFinite));
      }
    }
  });

  it("a very thin layer equilibrates vertically in one step; a very thick one does not move vertically", () => {
    const thin = randomField(GRID_NZ, 800, 5);
    thin.diffuse(1, 10, undefined, 0.01);
    for (let j = 0; j < NY; j += 5) {
      for (let i = 0; i < NX; i += 5) {
        const col = Array.from({ length: GRID_NZ }, (_, k) => thin.get(i, j, k));
        assert.ok(Math.max(...col) - Math.min(...col) < 1e-6, col.join(","));
      }
    }
    const thick = new ScalarField(NX, NY, GRID_NZ, 0, 800);
    for (let k = 0; k < GRID_NZ; k++) for (let c = 0; c < NX * NY; c++) thick.values[c + NX * NY * k] = k;
    thick.touch();
    thick.diffuse(DT, 10, undefined, 1e9);
    for (let k = 0; k < GRID_NZ; k++) assert.ok(Math.abs(layerMean(thick, k) - k) < 1e-9);
  });

  it("exchangeGases flux through the surface is independent of the layer count", () => {
    const state: GasState = { temperatureC: 20, dissolvedSolids: 0, mixing: 0.2, surfaceAreaUm2: 4e6, volumeUl: 2, open: true };
    const k = new GasExchangeModel().piston(state);
    assert.ok(k > 0);
    const env = new ChemicalEnvironment();
    const target = new GasExchangeModel().oxygenTarget(state);
    env.oxygen.values.fill(target * 0.5);
    env.oxygen.touch();
    const before = env.oxygen.mean();
    env.exchangeGases(DT, state);
    const rate = (env.oxygen.mean() - before) / (target - before) / DT;
    // the relaxation touches one of nz layers with rate k * nz / 4, so the column-mean rate is k / 4 for any nz
    assert.ok(Math.abs(rate - k / 4) / (k / 4) < 0.03, `mean rate ${rate} vs ${k / 4} (nz ${env.nz})`);
    const bal = env.books.oxygenIn;
    assert.ok(Math.abs(bal - (env.oxygen.mean() - before) * state.volumeUl) < 1e-12);
  });

  it("the pipette kernel works on GRID_NZ = 6, including the bottom (k = 0) and the top layer, with exact books", () => {
    for (const [zFrac, bottom] of [
      [0, true],
      [1, false],
    ] as const) {
      const world = new World(4161);
      world.setMode("laboratory");
      world.setProtocolLock(true);
      world.applyLabControls({ orbit: false, isolate: true, book: true, phageCount: 0 });
      const vol = world.geometry.volumeUl;
      const booked = world.addSubstance("copper", 0.02 * vol, CX, CY, zFrac * world.geometry.heightUm);
      assert.ok(Math.abs(booked - 0.02 * vol) < 1e-12 * vol, `booked ${booked}`);
      const cu = world.chemicals.lazy!.fields.copper!;
      const layers = Array.from({ length: cu.nz }, (_, k) => layerMean(cu, k));
      const hot = layers.indexOf(Math.max(...layers));
      assert.equal(hot, bottom ? 0 : cu.nz - 1, layers.join(","));
      assert.ok(layers.every((v) => v >= 0));
      const far = bottom ? layers[cu.nz - 1]! : layers[0]!;
      assert.ok(far < layers[hot]! * 0.5, "kernel is vertically localized");
      for (let i = 0; i < 30; i++) world.step(DT);
      assert.ok(Math.abs(world.lazyBalance()!.copper) < 1e-12);
    }
  });

  it("migrates a 16x16x4 save to 16x16x6 conservatively and resumes exactly", () => {
    const a = new World(4162);
    for (let i = 0; i < 20; i++) a.step(DT);
    const cap = JSON.parse(JSON.stringify(a.capture())) as Record<string, unknown>;
    const chem = cap.chem as Record<string, unknown>;
    assert.ok(chem, "capture has chem block");
    const names = ["oxygen", "carbonDioxide", "doc", "ammonium", "nitrate", "phosphate", "dissolvedSolids", "eps"] as const;
    const means = new Map<string, number>();
    for (const n of names) {
      const old = chem[n] as number[];
      assert.equal(old.length, NX * NY * GRID_NZ);
      const f4 = new ScalarField(NX, NY, 4, 0, 1);
      f4.loadPacked(old); // 6 -> 4 (an old-format save, same conservative projection)
      means.set(n, f4.mean());
      chem[n] = Array.from(f4.values);
    }
    const b = new World(1);
    assert.equal(b.applyCapture(JSON.stringify(cap)), true);
    const c = b.chemicals as unknown as Record<string, ScalarField>;
    for (const n of names) {
      const want = means.get(n)!;
      const got = c[n]!.mean();
      assert.ok(Math.abs(got - want) <= 1e-12 * Math.max(1, Math.abs(want)), `${n}: ${got} vs ${want}`);
      assert.equal(c[n]!.nz, GRID_NZ);
    }
    const saved = JSON.stringify(b.capture());
    const d = new World(2);
    assert.equal(d.applyCapture(saved), true);
    for (let i = 0; i < 30; i++) {
      b.step(DT);
      d.step(DT);
    }
    assert.equal(JSON.stringify(d.capture()), JSON.stringify(b.capture()));
    assert.ok(Math.abs(b.conservation().carbon.residual) < 1e-6);
  });

  it("GRID_NZ is 6, the 3D volume follows it, H_eff is the segment-volume column height and A021 is registered", () => {
    assert.equal(GRID_NZ, 6);
    const w = new World(4163);
    assert.equal(w.chemicals.nz, 6);
    w.setFieldView("oxygen");
    const vol = fieldVolume(w);
    assert.ok(vol);
    assert.equal(vol!.nz, 6);
    assert.equal(vol!.values.length, 16 * 16 * 6);
    const g = w.geometry;
    const h = effectiveColumnHeightUm(g);
    const c = Math.cos(g.contactAngle);
    assert.ok(Math.abs(h - (g.heightUm * (3 + c)) / (2 * (2 + c))) < 1e-9);
    assert.ok(h > (2 / 3) * g.heightUm - 1e-9 && h <= g.heightUm);
    assert.equal(effectiveColumnHeightUm({ heightUm: 0, contactAngle: 1 }), 0);
    const a = ASSUMPTIONS.find((x) => x.id === "A021");
    assert.ok(a && /nz/.test(a.description) && /TDMA/.test(a.description));
  });

  it("a world step with the anisotropic solver stays within the step-time budget", () => {
    const w = new World(4164);
    for (let i = 0; i < 20; i++) w.step(DT);
    const t0 = performance.now();
    for (let i = 0; i < 40; i++) w.step(DT);
    const per = (performance.now() - t0) / 40;
    assert.ok(per < 40, `step ${per.toFixed(2)} ms`);
  });
});
