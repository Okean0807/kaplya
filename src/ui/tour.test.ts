import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  TOUR_STEPS,
  TOUR_STORAGE_KEY,
  TOUR_VERSION,
  clampStep,
  highlightFrame,
  nextStep,
  parseTourRecord,
  prevStep,
  reducedMotionPreferred,
  saveTourRecord,
  shouldAutoStartTour,
  type StorageLike,
} from "./tour.ts";

const BANNED_CLAIMS_RE =
  /(физически точн|реалистичн|доказывает биолог|как в природе|настоящая биолог|верифицирован|calibrated against real|true to nature|physically exact)/i;

function memoryStorage(
  initial: Record<string, string> = {},
): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe("v1.2 tour model", () => {
  it("has 4–5 steps with unique ids and known anchors", () => {
    assert.ok(TOUR_STEPS.length >= 4 && TOUR_STEPS.length <= 5);
    assert.equal(new Set(TOUR_STEPS.map((s) => s.id)).size, TOUR_STEPS.length);
    const anchors = new Set(["scale", "dock", "microscope", "help"]);
    for (const step of TOUR_STEPS) {
      assert.ok(anchors.has(step.anchor), step.id);
      assert.ok(step.title.length > 0 && step.body.length > 0);
      assert.equal(BANNED_CLAIMS_RE.test(`${step.title} ${step.body}`), false, step.id);
    }
  });

  it("navigates forward, back and finishes without leaving the range", () => {
    assert.equal(nextStep(0), 1);
    assert.equal(nextStep(TOUR_STEPS.length - 1), "finish");
    assert.equal(prevStep(0), 0);
    assert.equal(prevStep(3), 2);
    assert.equal(clampStep(-4), 0);
    assert.equal(clampStep(99), TOUR_STEPS.length - 1);
    assert.equal(clampStep(Number.NaN), 0);
  });

  it("auto-starts once per version, only after the first-run hint is dismissed", () => {
    const fresh = memoryStorage();
    assert.equal(shouldAutoStartTour(fresh, false), false);
    assert.equal(shouldAutoStartTour(fresh, true), true);
    saveTourRecord(fresh, "skipped");
    assert.equal(shouldAutoStartTour(fresh, true), false);
    const old = memoryStorage({
      [TOUR_STORAGE_KEY]: JSON.stringify({ version: TOUR_VERSION - 1, status: "done" }),
    });
    assert.equal(shouldAutoStartTour(old, true), true);
    assert.equal(shouldAutoStartTour(null, true), false);
  });

  it("survives broken storage and garbage records", () => {
    assert.equal(parseTourRecord(null), null);
    assert.equal(parseTourRecord("{"), null);
    assert.equal(parseTourRecord('{"version":"1","status":"done"}'), null);
    assert.equal(parseTourRecord('{"version":1,"status":"x"}'), null);
    assert.deepEqual(parseTourRecord('{"version":1,"status":"done"}'), {
      version: 1,
      status: "done",
    });
    const throwing: StorageLike = {
      getItem() {
        throw new Error("denied");
      },
      setItem() {
        throw new Error("denied");
      },
    };
    assert.equal(shouldAutoStartTour(throwing, true), false);
    assert.doesNotThrow(() => saveTourRecord(throwing, "done"));
  });

  it("respects prefers-reduced-motion through an injected matchMedia", () => {
    assert.equal(reducedMotionPreferred(null), false);
    assert.equal(
      reducedMotionPreferred(() => ({ matches: true })),
      true,
    );
    assert.equal(
      reducedMotionPreferred(() => ({ matches: false })),
      false,
    );
    assert.equal(
      reducedMotionPreferred(() => {
        throw new Error("x");
      }),
      false,
    );
  });

  it("keeps the highlight frame inside the viewport and drops empty anchors", () => {
    const vp = { width: 375, height: 700 };
    assert.equal(highlightFrame(null, vp), null);
    assert.equal(highlightFrame({ top: 10, left: 10, width: 0, height: 20 }, vp), null);
    const f = highlightFrame({ top: -20, left: 360, width: 80, height: 40 }, vp);
    assert.ok(f);
    assert.ok(f.left >= 0 && f.top >= 0);
    assert.ok(f.left + f.width <= vp.width && f.top + f.height <= vp.height);
  });

  it("wires every anchor and stays free of RNG, lazy fields and banned claims", () => {
    const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
    const anchored = [
      ["components/hud/camera-hud.tsx", 'data-tour="scale"'],
      ["components/hud/tool-dock.tsx", 'data-tour="dock"'],
      ["components/hud/top-hud.tsx", 'data-tour="microscope"'],
      ["components/hud/top-hud.tsx", 'data-tour="help"'],
    ] as const;
    for (const [file, needle] of anchored)
      assert.ok(read(file).includes(needle), `${file} ${needle}`);
    assert.ok(read("components/hud/shortcuts-modal.tsx").includes("Пройти тур заново"));
    for (const rel of ["ui/tour.ts", "components/hud/tour-overlay.tsx"]) {
      const src = read(rel);
      assert.equal(/simRandom|Math\.random|ensureLazy|ensureGenes|countNear/.test(src), false, rel);
      assert.equal(BANNED_CLAIMS_RE.test(src), false, rel);
    }
    assert.ok(read("components/hud/tour-overlay.tsx").includes("reducedMotionPreferred"));
  });
});
