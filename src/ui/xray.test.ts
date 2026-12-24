import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fnv1a } from "../sim/lab/hash.ts";
import { World } from "../sim/world.ts";
import { planOf } from "../view3d/xray/plan.ts";
import { readCellDetails } from "./inspect.ts";
import { deathReason, nearestCell, reasonText, watchCell, xrayDistance, type XrayWatch } from "./xray.ts";
import { resolveEscapeAction } from "./tool-preview.ts";

function watched() {
  const w = new World(3);
  const id = nearestCell(w, 500, 500)!;
  const watch = watchCell(w, id)!;
  return { w, watch, cell: watch.cell };
}

describe("X-ray of a cell", () => {
  it("takes the nearest living cell and can leave one out", () => {
    const w = new World(3);
    const first = nearestCell(w, 500, 500)!;
    const next = nearestCell(w, 500, 500, first)!;
    assert.notEqual(first, next);
    w.find(first)!.dead = true;
    assert.equal(nearestCell(w, 500, 500), next);
    assert.equal(watchCell(w, first), null);
  });

  it("names the cause the model recorded", () => {
    const old = watched();
    old.cell.age = 1e6;
    old.w.kill(old.cell, false, "age");
    assert.equal(deathReason(old.w, old.watch), "age");
    const salt = watched();
    salt.cell.osmoticHurt = 1.2;
    salt.w.kill(salt.cell, true, "osmoticStress");
    assert.equal(deathReason(salt.w, salt.watch), "osmoticStress");
    assert.equal(reasonText("osmoticStress", false), "слишком солёная вода");
    assert.equal(reasonText("osmoticStress", true), "осмотический стресс");
  });

  it("gives no cause when it is not certain", () => {
    const two = watched();
    two.cell.age = 1e6;
    two.w.kill(two.cell, false, "age");
    two.w.lineages.get(two.cell.lineage)!.deaths++;
    assert.equal(deathReason(two.w, two.watch), null);
    const odd = watched();
    odd.w.kill(odd.cell, true); // removed by hand: the cell itself had no reason to die
    assert.equal(deathReason(odd.w, odd.watch), null);
  });

  it("an open X-ray leaves the world bit-identical", () => {
    const digest = (w: World) => [fnv1a(JSON.stringify(w.capture())), w.rng.state];
    const a = new World(7);
    const b = new World(7);
    const id = nearestCell(a, 500, 500);
    a.selectedId = id;
    b.selectedId = id;
    let watch: XrayWatch | null = null;
    let plans = 0;
    for (let i = 0; i < 300; i++) {
      a.step(1 / 30);
      b.step(1 / 30);
      watch = watchCell(a, a.selectedId) ?? watch;
      if (watch) deathReason(a, watch);
      nearestCell(a, 500, 500, id);
      const details = readCellDetails(a, a.selectedId);
      if (details && planOf(details, "high")) plans++;
    }
    assert.ok(plans > 0);
    assert.deepEqual(digest(a), digest(b));
  });

  it("the section fits a phone and a wide screen", () => {
    const fov = (38 * Math.PI) / 180;
    const phone = xrayDistance(fov, 375, 667, { top: 120, bottom: 70 });
    const wide = xrayDistance(fov, 1280, 800, { top: 130, bottom: 80 });
    assert.ok(Math.tan(fov / 2) * phone * (375 / 667) >= 1.2);
    assert.ok(wide < phone);
  });

  it("Escape closes the X-ray before it drops the selection", () => {
    assert.equal(
      resolveEscapeAction({ shortcutsOpen: false, activeDrawer: null, xrayOn: true, microscopeOn: false, tool: "watch", hasMate: false, hasSelection: true }),
      "exit-xray",
    );
  });
});
