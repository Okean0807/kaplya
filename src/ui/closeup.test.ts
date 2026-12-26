import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { contourOf } from "../view3d/closeup.ts";
import { buildCell } from "../view3d/xray/cells.ts";
import { Workshop } from "../view3d/xray/paint.ts";
import { planOf, type CellPlan } from "../view3d/xray/plan.ts";
import { Closeup, CLOSE_PX, MOST_CELLS, OPEN_PX, pickNear, type ClosePainter, type Near } from "./closeup.ts";
import { readCellDetails } from "./inspect.ts";

const pond = () => {
  const w = new World(7);
  for (let i = 0; i < 30; i++) w.step(1 / 30);
  return w;
};
/** A painter that only counts. */
function desk(fails = false) {
  const log = { plans: [] as CellPlan[], shots: 0, open: 0 };
  const painter: ClosePainter = {
    build(plan) {
      log.plans.push(plan);
      log.open++;
      return {
        reach: 1.4,
        contour: null,
        update: () => undefined,
        shoot: (into, px) => {
          into.width = px;
          log.shots++;
          return true;
        },
        dispose: () => void log.open--,
      };
    },
    dispose: () => undefined,
  };
  let loads = 0;
  const c = new Closeup(
    async () => {
      loads++;
      return fails ? null : painter;
    },
    () => ({ width: 0, height: 0 }) as HTMLCanvasElement,
  );
  return { c, log, loads: () => loads };
}
const settle = () => new Promise((r) => setTimeout(r, 0));

describe("close-up of the flat view", () => {
  it("only large cells are opened, few at a time, the chosen one first, and the border does not flicker", () => {
    const w = pond();
    const all = w.orgs.slice(0, 12).map((o, i): Near => ({ o, r: OPEN_PX + i }));
    const got = pickNear(all, () => false, all[0]!.o.id);
    assert.equal(got.length, MOST_CELLS);
    assert.equal(got[0]!.o, all[0]!.o);
    const edge: Near[] = [{ o: w.orgs[0]!, r: (OPEN_PX + CLOSE_PX) / 2 }];
    assert.equal(pickNear(edge, () => false, null).length, 0);
    assert.equal(pickNear(edge, () => true, null).length, 1);
  });

  it("the overview never loads the painter", () => {
    const w = pond();
    const { c, loads } = desk();
    c.frame(w, w.orgs.map((o) => ({ o, r: 8 })), 2, 0, false);
    assert.equal(loads(), 0);
    assert.equal(c.busy(), false);
  });

  it("a cell gets its own picture, only reads the drop, and is redrawn at once after a cut", async () => {
    const w = pond();
    const o = w.orgs.find((c) => !c.dead)!;
    const before = JSON.stringify(w.capture());
    const { c, log } = desk();
    const near = [{ o, r: 100 }];
    c.frame(w, near, 2, 0, false);
    assert.equal(c.shot(o.id, 0), null, "the old body until the picture is ready");
    await settle();
    for (let t = 200; t < 2000; t += 16) c.frame(w, near, 2, t, false);
    const shot = c.shot(o.id, 2000)!;
    assert.equal(shot.alpha, 1);
    assert.ok(shot.canvas.width >= 100 * 2 * 2 * shot.reach, "as sharp as the screen");
    assert.equal(log.plans.length, 1);
    assert.equal(JSON.stringify(w.capture()), before);

    w.removePart(o.id, "membrane");
    for (let t = 2000; t < 2700; t += 16) c.frame(w, near, 2, t, false);
    assert.equal(log.plans.length, 2);
    assert.deepEqual(log.plans[1]!.lost, ["membrane"]);
    assert.equal(log.open, 1, "the old model is thrown away");
    c.frame(w, [], 2, 3000, false);
    assert.equal(log.open, 0);
  });

  it("a standing drop is drawn once and then rests", async () => {
    const w = pond();
    const near = [{ o: w.orgs.find((c) => !c.dead)!, r: 60 }];
    const { c, log } = desk();
    c.frame(w, near, 1, 0, true);
    await settle();
    for (let t = 200; t < 1500; t += 16) c.frame(w, near, 1, t, true);
    const shots = log.shots;
    for (let t = 1500; t < 4000; t += 16) c.frame(w, near, 1, t, true);
    assert.equal(log.shots, shots);
    assert.equal(c.busy(), false);
  });

  it("without the graphics chip the old bodies stay and nothing is asked again", async () => {
    const w = pond();
    const near = [{ o: w.orgs[0]!, r: 60 }];
    const { c, loads } = desk(true);
    for (let t = 0; t < 5; t++) {
      c.frame(w, near, 1, t * 16, false);
      await settle();
    }
    assert.equal(loads(), 1);
    assert.equal(c.shot(near[0]!.o.id, 100), null);
    assert.equal(c.busy(), false);
  });

  it("each living cell has an outline of its own body", () => {
    const w = pond();
    for (const o of w.orgs.filter((c) => !c.dead)) {
      const shop = new Workshop();
      buildCell(shop, planOf(readCellDetails(w, o.id)!, "low"));
      const line = contourOf(shop.zones);
      assert.ok(line && line.length > 20);
      assert.ok(line.every((v) => Math.abs(v) < 2));
      shop.dispose();
    }
  });

  it("three.js comes only when a cell is large", () => {
    const code = readFileSync(new URL("./closeup.ts", import.meta.url), "utf8");
    assert.ok(!/from "three"/.test(code) && /import\("\.\.\/view3d\/closeup\.ts"\)/.test(code));
    assert.ok(!/simRandom|ensureLazy|Math\.random/.test(code));
  });
});
