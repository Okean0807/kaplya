import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type EcoBody, biteScore } from "../sim/ecology/foodweb.ts";
import { mobilityFactor, waterViscosity } from "../sim/physics/viscosity.ts";
import { PRESETS, World } from "../sim/world.ts";
import { asEco, edibility } from "../sim/world/shared.ts";
import { type BenchResult, formatBench, summarise } from "../view3d/bench.ts";

/** Speed-ups of the step must give the very same numbers, so every comparison here is strict. */

/** The plain formula, without the memory of the last temperatures. */
function plainViscosity(temperatureC: number, dissolved: number): number {
  const t = Math.min(80, Math.max(0, temperatureC));
  return 2.414e-5 * 10 ** (247.8 / (t + 133.15)) * (1 + 0.65 * Math.min(1.5, Math.max(0, dissolved)));
}

/** Every combination of the values around the thresholds of the score. */
function bodies(): EcoBody[] {
  const out: EcoBody[] = [];
  const edge = [0, 0.22, 0.225, 0.28, 0.285, 0.32, 0.33, 0.9];
  for (const graze of edge) {
    for (const hunt of edge) {
      for (const photo of [0.1, 0.45, 0.8]) {
        for (const venom of [0, 0.6, 0.9]) {
          for (const radius of [4, 9]) {
            out.push({ photo, graze, hunt, scavenge: 0, filter: 0, sip: 0, venom, armor: 0.3, latch: 0.8, radius, lineage: radius });
          }
        }
      }
    }
  }
  return out;
}

describe("a faster step gives the same numbers", () => {
  it("viscosity does not depend on the order of the questions", () => {
    const temps = [20, 21.3, 20, 21.3, -4, 95, 0, 80, 20, Number.NaN, 20, 37, 36.9, 37];
    for (const t of temps) {
      for (const load of [0, 0.4, 3]) {
        assert.ok(Object.is(waterViscosity(t, load), plainViscosity(t, load)), `${t} ${load}`);
        assert.ok(Object.is(mobilityFactor(t, load), plainViscosity(20, 0) / plainViscosity(t, load)), `${t} ${load}`);
      }
    }
  });

  it("a cell without a mouth for either diet scores exactly zero", () => {
    const all = bodies();
    let mute = 0;
    let bites = 0;
    for (const a of all) {
      const none = a.graze <= 0.22 && a.hunt <= 0.28;
      for (const b of all) {
        const s = biteScore(a, b);
        if (none) {
          mute++;
          assert.ok(Object.is(s, 0));
        } else if (s > 0) bites++;
      }
    }
    assert.ok(mute > 0 && bites > 0);
  });

  it("organisms are scored without copies, with the same result", () => {
    const w = new World(11);
    for (const g of Object.values(PRESETS)) for (let i = 0; i < 4; i++) w.sow(g, 440 + i * 25, 480);
    let bites = 0;
    for (const a of w.orgs) {
      for (const b of w.orgs) {
        const s = edibility(a, b);
        assert.ok(Object.is(s, biteScore(asEco(a), asEco(b))));
        if (s > 0) bites++;
      }
    }
    assert.ok(bites > 0);
  });
});

describe("report of the benchmark", () => {
  const result = (scene?: "blood"): BenchResult =>
    ({
      gpu: "test",
      userAgent: "test",
      resolution: "1×1",
      pixelRatio: 1,
      seed: 1,
      ...(scene ? { scene } : {}),
      rows: [{ level: "low", cells: 300, frames: 1, seconds: 1, fpsAvg: 60, fps5: 59, drawCalls: 7, triangles: 8, stepMs: 9.94, drawMs: 2.06, pauses: 0 }],
    }) as BenchResult;

  it("names the scene and shows the model apart from the drawing", () => {
    assert.match(formatBench(result()), /Сцена: водная капля/);
    assert.match(formatBench(result("blood")), /Сцена: капля крови/);
    assert.match(formatBench(result()), /зерно 1,/);
    assert.doesNotMatch(formatBench(result()), /seed|low|draw calls/);
    assert.match(formatBench(result()), /модель, мс \| рисование, мс/);
    assert.match(formatBench(result()), /Низкое \| 300 \| 60,0 \| 59,0 \| 9,9 \| 2,1 \| 0 \| 7 \| 8/);
  });

  it("one long pause does not pull the average below the 5th percentile and is counted apart", () => {
    const s = summarise([...new Array(590).fill(1000 / 60), 900]);
    assert.ok(Math.abs(s.fpsAvg - 60) < 1e-6 && s.fpsAvg >= s.fps5 - 1e-6);
    assert.equal(s.pauses, 1);
    // a slow device has long frames all the time: nothing is left out
    const slow = summarise(new Array(20).fill(400));
    assert.ok(Math.abs(slow.fpsAvg - 2.5) < 1e-9);
    assert.equal(slow.pauses, 0);
  });
});
