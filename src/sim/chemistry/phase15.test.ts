import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { presetList } from "../lab/presets.ts";
import { PHASE18_PRESET_IDS } from "../lab/presets-phase18.ts";
import { ScalarField } from "../physics/diffusion.ts";
import { geometryFromRadiusScale } from "../physics/droplet.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { PRESETS, World } from "../world.ts";
import { CX, CY, DROP_RADIUS_MAX, FLOOD_RADIUS_MAX } from "../world/shared.ts";
import { GRID_NZ } from "./environment.ts";

const DT = 1 / 30;

function layerMean(
  f: { nx: number; ny: number; get(i: number, j: number, k: number): number },
  k: number,
) {
  let sum = 0;
  for (let j = 0; j < f.ny; j++) for (let i = 0; i < f.nx; i++) sum += f.get(i, j, k);
  return sum / (f.nx * f.ny);
}

describe("Phase 15: material C/N/P transfer for parasite and sip (A020)", () => {
  it("documents A020 and transfers reduced C/N/P from host to attached parasite with closed books", () => {
    assert.ok(ASSUMPTIONS.some((a) => a.id === "A020"));

    const w = new World(4101);
    w.setMode("laboratory");
    w.setProtocolLock(true);
    w.applyLabControls({
      orbit: false,
      isolate: true,
      book: true,
      phageCount: 0,
      organic: 0,
      nitrogen: 0,
      phosphorus: 0,
      light: 0.2,
      populations: [
        { preset: "algae", count: 1 },
        { preset: "parasite", count: 1 },
      ],
    });
    const host = w.orgs.find((o) => !o.dead && o.photo > 0.5)!;
    const parasite = w.orgs.find((o) => !o.dead && o.latch > 0.8)!;
    assert.ok(host && parasite);

    // Position parasite attached to host with known initial reserves.
    host.x = CX;
    host.y = CY;
    host.energy = 60;
    host.reduced = 0.002;
    host.reducedN = 0.00032;
    host.reducedP = 0.00006;
    parasite.x = CX + host.radius + parasite.radius * 0.3;
    parasite.y = CY;
    parasite.host = host.id;
    parasite.reduced = 0;
    parasite.reducedN = 0;
    parasite.reducedP = 0;
    w.chemicals.detritusC = 0;
    w.markBooks();

    const hostC0 = host.reduced;
    for (let i = 0; i < 15; i++) w.step(DT);

    assert.ok(host.reduced < hostC0, `host C should drop: ${host.reduced} vs ${hostC0}`);
    assert.ok(parasite.reduced > 0, `parasite C should grow: ${parasite.reduced}`);
    assert.ok(parasite.reducedN > 0 && parasite.reducedP > 0, "parasite N/P should grow");
    assert.ok(w.chemicals.detritusC > 0, "unassimilated fraction buried into detritus");

    const books = w.conservation();
    assert.ok(Math.abs(books.carbon.residual) < 1e-12, `C residual ${books.carbon.residual}`);
    assert.ok(Math.abs(books.nitrogen.residual) < 1e-12, `N residual ${books.nitrogen.residual}`);
    assert.ok(
      Math.abs(books.phosphorus.residual) < 1e-12,
      `P residual ${books.phosphorus.residual}`,
    );
  });

  it("transfers reduced C/N/P from phototroph host to sip guest in trade() with closed books", () => {
    const w = new World(4102);
    w.setMode("laboratory");
    w.setProtocolLock(true);
    w.applyLabControls({
      orbit: false,
      isolate: true,
      book: true,
      phageCount: 0,
      organic: 0,
      nitrogen: 0,
      phosphorus: 0,
      light: 0.2,
      populations: [
        { preset: "algae", count: 1 },
        { preset: "sip", count: 1 },
      ],
    });
    const host = w.orgs.find((o) => !o.dead && o.photo > 0.5)!;
    const guest = w.orgs.find((o) => !o.dead && o.sip > 0.5)!;
    assert.ok(host && guest);

    host.x = CX;
    host.y = CY;
    host.energy = 60;
    host.reduced = 0.002;
    host.reducedN = 0.00032;
    host.reducedP = 0.00006;
    guest.x = CX + (host.radius + guest.radius) * 0.95;
    guest.y = CY;
    guest.reduced = 0;
    guest.reducedN = 0;
    guest.reducedP = 0;
    w.markBooks();

    const hostC0 = host.reduced;
    w.step(DT);

    assert.ok(host.reduced < hostC0, `host C should drop: ${host.reduced} vs ${hostC0}`);
    assert.ok(guest.reduced > 0, `sip C should grow: ${guest.reduced}`);
    assert.ok(guest.reducedN > 0 && guest.reducedP > 0, "sip N/P should grow");

    const books = w.conservation();
    assert.ok(Math.abs(books.carbon.residual) < 1e-12, `C residual ${books.carbon.residual}`);
    assert.ok(Math.abs(books.nitrogen.residual) < 1e-12, `N residual ${books.nitrogen.residual}`);
    assert.ok(
      Math.abs(books.phosphorus.residual) < 1e-12,
      `P residual ${books.phosphorus.residual}`,
    );
  });
});

describe("Phase 15: lab isolate order, World.sow RNG isolation, and 57 presets", () => {
  it("runs isolate cleanup after replacePopulations and keeps all 57 lab presets", () => {
    assert.equal(presetList().filter((p) => !PHASE18_PRESET_IDS.includes(p.id)).length, 57);

    const w = new World(4103);
    w.setMode("laboratory");
    w.setProtocolLock(true);
    w.applyLabControls({
      orbit: false,
      isolate: true,
      book: true,
      phageCount: 0,
      populations: [{ preset: "parasite", count: 6 }],
    });
    assert.equal(w.spores.length, 0);
    assert.equal(w.motes.length, 0);
    assert.equal(w.detritus.length, 0);
    assert.equal(w.orgs.filter((o) => !o.dead).length, 6);
  });

  it("binds this.rng inside World.sow() so interleaved Worlds stay deterministic", () => {
    const clean = new World(55);
    clean.sow(PRESETS.algae, CX + 10, CY - 5);
    clean.sow(PRESETS.scavenger, CX - 10, CY + 5);

    const a = new World(55);
    const other = new World(999);
    other.step(DT); // leaves global RNG pointing to `other.rng`
    a.sow(PRESETS.algae, CX + 10, CY - 5);
    other.step(DT);
    a.sow(PRESETS.scavenger, CX - 10, CY + 5);

    assert.equal(a.rng.state, clean.rng.state);
    assert.equal(JSON.stringify(a.capture()), JSON.stringify(clean.capture()));
  });
});

describe("Phase 15: expanded DROP_RADIUS_MAX and GRID_NZ = 6 chemistry grid", () => {
  it("supports > 20 uL droplets with closed books and exact capture/applyCapture resume", () => {
    assert.ok(DROP_RADIUS_MAX > FLOOD_RADIUS_MAX);
    const maxGlassUl = geometryFromRadiusScale(DROP_RADIUS_MAX).volumeUl;
    assert.ok(maxGlassUl > 40, `expected maxGlassUl > 40, got ${maxGlassUl}`);

    const a = new World(4104);
    a.setMode("laboratory");
    a.setProtocolLock(true);
    a.applyLabControls({
      orbit: false,
      book: true,
      volumeUl: 35,
      substrate: "glass",
      contactAngleDeg: 68,
    });
    assert.ok(Math.abs(a.geometry.volumeUl - 35) < 0.05, `got ${a.geometry.volumeUl}`);
    for (let i = 0; i < 30; i++) a.step(DT);

    const books = a.conservation();
    assert.ok(Math.abs(books.carbon.residual) < 1e-12, `C residual ${books.carbon.residual}`);
    assert.ok(Math.abs(books.nitrogen.residual) < 1e-12, `N residual ${books.nitrogen.residual}`);
    assert.ok(
      Math.abs(books.phosphorus.residual) < 1e-12,
      `P residual ${books.phosphorus.residual}`,
    );

    const saved = JSON.stringify(a.capture());
    const b = new World(99);
    assert.equal(b.applyCapture(saved), true);
    for (let i = 0; i < 30; i++) {
      a.step(DT);
      b.step(DT);
    }
    assert.equal(JSON.stringify(b.capture()), JSON.stringify(a.capture()));
  });

  it("runs GRID_NZ chemistry grid with uniform/z-targeted dosing and conservative 4->6 loadPacked migration", () => {
    // Phase 16 raises GRID_NZ from 4 to 6 with anisotropic TDMA vertical diffusion; keep >= 4 guard here.
    assert.ok(GRID_NZ >= 4);

    const w = new World(4105);
    assert.equal(w.chemicals.nz, GRID_NZ);
    w.setMode("laboratory");
    w.setProtocolLock(true);
    w.applyLabControls({ orbit: false, isolate: true, book: true, phageCount: 0 });
    const vol = w.geometry.volumeUl;
    w.addSubstanceUniform("antibiotic", 0.04 * vol);
    w.addSubstance("copper", 0.02 * vol, CX, CY, 0);

    const abx = w.chemicals.lazy!.fields.antibiotic!;
    assert.equal(abx.nz, GRID_NZ);
    const abxLayers = Array.from({ length: abx.nz }, (_, k) => layerMean(abx, k));
    assert.ok(Math.max(...abxLayers) - Math.min(...abxLayers) < 1e-12);

    const cu = w.chemicals.lazy!.fields.copper!;
    assert.ok(layerMean(cu, 0) > layerMean(cu, cu.nz - 1), "z=0 concentrates near bottom layer");

    for (let i = 0; i < 30; i++) w.step(DT);
    const gaps = w.lazyBalance()!;
    assert.ok(Math.abs(gaps.antibiotic) < 1e-12, `abx gap ${gaps.antibiotic}`);
    assert.ok(Math.abs(gaps.copper) < 1e-12, `cu gap ${gaps.copper}`);

    // Conservative 16x16x4 -> 16x16x6 projection preserves column mean and monotonicity
    const f = new ScalarField(16, 16, 6, 0, 100);
    const oldPlane = 16 * 16;
    const oldLevels = [0.1, 0.4, 0.7, 1.0];
    const oldData = new Array<number>(oldPlane * 4);
    for (let ok = 0; ok < 4; ok++) {
      for (let c = 0; c < oldPlane; c++) oldData[c + oldPlane * ok] = oldLevels[ok]!;
    }
    const oldMean = oldLevels.reduce((s, v) => s + v, 0) / oldLevels.length;
    f.loadPacked(oldData);
    assert.ok(Math.abs(f.mean() - oldMean) < 1e-14, `mean drift ${f.mean() - oldMean}`);
    const migratedLayers = Array.from({ length: 6 }, (_, k) => layerMean(f, k));
    for (let k = 1; k < migratedLayers.length; k++) {
      assert.ok(migratedLayers[k]! >= migratedLayers[k - 1]! - 1e-14, "monotonicity preserved");
    }
  });
});
