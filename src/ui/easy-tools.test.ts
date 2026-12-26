import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { startBlood } from "./blood.ts";
import { FAN_ITEM, fanLayout } from "./easy-fan.ts";
import {
  actWithTool,
  applyElement,
  FLASKS,
  RESIDENTS,
  strokeDue,
  STROKE_GAP_MS,
  STROKE_STEP,
  weatherOf,
  type EasyTool,
  type ToyTool,
} from "./easy-tools.ts";

const pond = () => {
  const w = new World(11);
  for (let i = 0; i < 30; i++) w.step(1 / 30);
  return w;
};
const here = { x: CX, y: CY };

describe("fan of bubbles", () => {
  it("never leaves the screen and never overlaps", () => {
    for (const viewport of [320, 360, 375, 390, 768, 1280]) {
      for (const count of [2, 4, 5, 6, 8]) {
        for (const step of [undefined, 96]) {
          const { spots, width, height } = fanLayout(count, viewport, undefined, step);
          assert.equal(spots.length, count);
          assert.ok(width <= viewport);
          for (const [i, s] of spots.entries()) {
            assert.ok(
              Math.abs(s.x) + FAN_ITEM.width / 2 <= viewport / 2,
              `${count} on ${viewport}`,
            );
            assert.ok(s.y >= 0 && s.y + FAN_ITEM.height <= height);
            for (const o of spots.slice(i + 1))
              assert.ok(
                Math.abs(s.x - o.x) >= FAN_ITEM.width / 2 ||
                  Math.abs(s.y - o.y) >= FAN_ITEM.height / 2,
              );
          }
        }
      }
    }
  });

  it("gives long names more room where the screen has it", () => {
    const gap = (viewport: number, step?: number) =>
      fanLayout(4, viewport, undefined, step)
        .spots.map((s) => s.x)
        .reduce((a, x, i, all) => (i > 0 ? Math.min(a, x - all[i - 1]!) : a), Infinity);
    assert.equal(gap(1280, 96), 96);
    assert.ok(gap(375, 96) > gap(375) + 6);
  });

  it("puts eight flasks in two rows on a phone and in one on a desktop", () => {
    assert.equal(fanLayout(8, 375).height, 2 * FAN_ITEM.height + 16);
    assert.equal(fanLayout(8, 1280).height, FAN_ITEM.height + 16);
  });
});

describe("tools of the dock", () => {
  it("every flask, the food and every resident change the drop", () => {
    const tools: Exclude<EasyTool, ToyTool>[] = [
      { kind: "feed" },
      ...FLASKS.map((f) => ({ kind: "flask" as const, id: f.id })),
      ...RESIDENTS.map((r) => ({ kind: "resident" as const, id: r.id })),
    ];
    for (const tool of tools) {
      const w = pond();
      const before = JSON.stringify(w.capture());
      assert.equal(actWithTool(w, tool, here, false), true, JSON.stringify(tool));
      assert.notEqual(JSON.stringify(w.capture()), before, JSON.stringify(tool));
    }
  });

  it("a tap gives more than one step of a stroke", () => {
    const added = (stroke: boolean) => {
      const w = pond();
      const was = w.chemicals.pHMean();
      for (let i = 0; i < 3; i++) actWithTool(w, { kind: "flask", id: "acid" }, here, stroke);
      return was - w.chemicals.pHMean();
    };
    assert.ok(added(false) > added(true));
  });

  it("nothing happens outside the drop or in the blood", () => {
    const w = pond();
    assert.equal(actWithTool(w, { kind: "feed" }, { x: CX + 5000, y: CY }, false), false);
    startBlood(w, "healthy");
    const before = JSON.stringify(w.capture());
    assert.equal(actWithTool(w, { kind: "flask", id: "acid" }, here, false), false);
    applyElement(w, "heat");
    applyElement(w, "shake");
    assert.equal(JSON.stringify(w.capture()), before);
  });

  it("a stroke is spaced in both time and distance", () => {
    const last = { x: 0, y: 0, at: 0 };
    assert.equal(strokeDue(null, 0, 0, 0), true);
    assert.equal(strokeDue(last, STROKE_STEP, 0, STROKE_GAP_MS), true);
    assert.equal(strokeDue(last, STROKE_STEP, 0, STROKE_GAP_MS - 1), false);
    assert.equal(strokeDue(last, STROKE_STEP - 1, 0, 1000), false);
  });
});

describe("the weather", () => {
  it("light, heat and frost are switches", () => {
    const w = pond();
    applyElement(w, "heat");
    assert.deepEqual(weatherOf(w), { night: false, hot: true, cold: false });
    applyElement(w, "frost");
    assert.deepEqual(weatherOf(w), { night: false, hot: false, cold: true });
    applyElement(w, "frost");
    assert.equal(weatherOf(w).cold, false);
    applyElement(w, "light");
    assert.equal(weatherOf(w).night, true);
    applyElement(w, "light");
    assert.equal(weatherOf(w).night, false);
  });

  it("rain adds water, shaking moves it", () => {
    const w = pond();
    const v = w.geometry.volumeUl;
    applyElement(w, "rain");
    assert.ok(w.geometry.volumeUl > v);
    applyElement(w, "shake");
    assert.ok(w.stirPower > 100);
  });
});
