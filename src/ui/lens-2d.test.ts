import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { dropFx } from "./drop-fx.ts";
import { ToyHand } from "./easy-tools.ts";
import { easeLens, isAway, wholeDrop, type Lens2D } from "./lens-2d.ts";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const close = (): Lens2D => ({ zoom: 5, targetZoom: 5, focusX: CX + 90, focusY: CY - 60, targetX: CX + 90, targetY: CY - 60, follow: true, followKey: "7", leadX: 12, leadY: -4, hold: false, span: 400 });

/** One second of frames; gives the zoom of each. */
function glide(l: Lens2D, target: Parameters<typeof easeLens>[1], calm = false) {
  const zooms: number[] = [];
  for (let i = 0; i < 60; i++) {
    easeLens(l, target, 1 / 60, calm);
    zooms.push(l.zoom);
  }
  return zooms;
}

describe("the way back to the whole drop", () => {
  it("lets the followed cell go and glides back without a jump", () => {
    const w = new World(3);
    const cell = w.orgs.find((o) => !o.dead)!;
    w.selectedId = cell.id;
    const target = () => ({ x: cell.x, y: cell.y, key: String(cell.id) });
    const l = close();
    glide(l, target);
    assert.ok(l.follow && isAway(l));
    assert.ok(Math.abs(l.focusX - cell.x) < 0.1);

    wholeDrop(l);
    assert.equal(l.follow, false);
    assert.equal(l.followKey, null);
    assert.equal(l.zoom, 5, "the zoom does not jump");
    const zooms = glide(l, target);
    assert.ok(zooms.every((z, i) => i === 0 || z <= zooms[i - 1]!));
    assert.ok(zooms[0]! > 3.5 && zooms[0]! < 5);
    assert.equal(l.zoom, 1);
    assert.ok(Math.hypot(l.focusX - CX, l.focusY - CY) < 0.5, "the followed cell does not pull the look back");
    assert.equal(isAway(l), false);
    assert.equal(w.selectedId, cell.id, "the chosen cell stays chosen");
  });

  it("works after the followed cell is gone", () => {
    const l = close();
    easeLens(l, () => null, 1 / 60, false);
    assert.ok(l.hold && !l.follow);
    wholeDrop(l);
    assert.equal(l.hold, false);
    glide(l, () => null);
    assert.ok(!isAway(l) && Math.hypot(l.focusX - CX, l.focusY - CY) < 0.5);
  });

  it("comes at once for those who asked for less motion", () => {
    const l = close();
    wholeDrop(l, true);
    assert.deepEqual([l.zoom, l.focusX, l.focusY], [1, CX, CY]);
  });

  it("is offered while the look follows or is near", () => {
    assert.ok(isAway({ follow: true, zoom: 1 }));
    assert.ok(isAway({ follow: false, zoom: 2 }));
    assert.ok(!isAway({ follow: false, zoom: 1.1 }));
  });

  it("also lets a held toy go", () => {
    const w = new World(3);
    const hand = new ToyHand();
    assert.ok(hand.hold({ kind: "toy", id: "whirl" }, CX, CY, 0));
    assert.ok(hand.frame(w, dropFx, 16));
    hand.release();
    assert.equal(hand.frame(w, dropFx, 32), false);
  });

  it("every round button takes the touch, even in a layer that lets touches through", () => {
    assert.match(read("../components/easy/bubble.tsx"), /className="kaplya-bubble-button pointer-events-auto /);
  });

  it("the button is there with an open fan and a held tool, away from the corner that the fan covers", () => {
    const app = read("../components/droplet-app.tsx");
    const button = app.slice(app.indexOf("const wholeButton ="), app.indexOf("const wholeButton =") + 600);
    assert.match(button, /easy && !xrayOn && isAway\(\{ follow, zoom: zoomValue \}\)/);
    assert.doesNotMatch(button, /easyTool|selected|\bfan\b/, "neither a tool nor a chosen cell hides it");
    assert.match(button, /toyHand\.current\.release\(\);\s+applyFollow\(false\);\s+resetZoom\(\);/);
    assert.match(app, /fan === null \? wholeButton : null/);
    // one column with the counter, the button under it: however long the counter is, they cannot overlap on a phone
    assert.match(app, /flex flex-col items-center[^"]*">\s*\{meterOn \? <LifePill [^\n]*\n\s*\{fan !== null && wholeButton \? <div className="mr-1 self-end sm:absolute/);
    assert.match(read("../sim/render.ts"), /export function resetCamera\(\) \{\s+wholeDrop\(lens, reduceMotion\);/);
  });
});
