import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addBloodCell, enableBlood } from "./blood/blood.ts";
import { World } from "./world.ts";
import { GLIDE_PATH, GLIDE_SPEED, PART_SPEED, RELAX, SoftContact } from "./world/contact.ts";
import { PRESETS } from "./world/shared.ts";
import type { Organism } from "./world/shared.ts";

/** Phase 23: contact of cells at a low Reynolds number. */
const body = (id: number, x: number, y: number, radius = 10, vx = 0, vy = 0) => ({ id, x, y, radius, vx, vy }) as unknown as Organism;
const meet = (cells: Organism[], dt: number) => {
  const soft = new SoftContact();
  soft.begin();
  for (let i = 0; i < cells.length; i++)
    for (let j = i + 1; j < cells.length; j++) {
      const [a, b] = [cells[i]!, cells[j]!];
      const min = (a.radius + b.radius) * 0.9;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (Math.hypot(dx, dy) < min) soft.press(a, b, dx, dy, min, dt);
    }
  soft.settle(dt);
};
const gap = (a: Organism, b: Organism) => Math.hypot(b.x - a.x, b.y - a.y);

describe("phase 23: soft contact at a low Reynolds number", () => {
  it("an overlap fades smoothly and the bodies stop at the contact", () => {
    const a = body(1, 500, 500);
    const b = body(2, 504, 500);
    let before = gap(a, b);
    for (let i = 0; i < 150; i++) {
      meet([a, b], 1 / 30);
      const now = gap(a, b);
      assert.ok(now >= before && now <= 18 + 1e-9, "never closer again, never beyond the contact");
      assert.ok(now - before <= (2 * PART_SPEED) / 30 + 1e-9);
      before = now;
    }
    assert.ok(before > 17.9);
  });

  it("the result depends on the time, not on the length of the step", () => {
    const run = (dt: number) => {
      const a = body(1, 500, 500);
      const b = body(2, 515, 500);
      for (let i = 0; i < Math.round(0.6 / dt); i++) meet([a, b], dt);
      return gap(a, b);
    };
    assert.ok(Math.abs(run(1 / 30) - run(0.15)) < 1e-9);
    assert.ok(Math.abs(run(1 / 30) - run(1 / 120)) < 1e-9);
  });

  it("the smaller cell gives way more, and the centre weighted by drag stays", () => {
    const big = body(1, 500, 500, 15);
    const small = body(2, 514, 500, 5);
    const centre = big.x * 15 + small.x * 5;
    meet([big, small], 1 / 30);
    assert.ok(Math.abs(small.x - 514) > 2.9 * Math.abs(big.x - 500));
    assert.ok(Math.abs(big.x * 15 + small.x * 5 - centre) < 1e-9);
  });

  it("a cell pressed from all sides is not thrown out: the shift has one limit for all contacts", () => {
    const cells = [body(1, 500, 500), ...Array.from({ length: 30 }, (_, i) => body(i + 2, 501 + (i % 6), 497 + (i % 5)))];
    const from = cells.map((o) => [o.x, o.y] as const);
    for (const dt of [1 / 120, 1 / 30, 0.15]) {
      cells.forEach((o, i) => ([o.x, o.y] = from[i]!));
      meet(cells, dt);
      cells.forEach((o, i) => assert.ok(Math.hypot(o.x - from[i]![0], o.y - from[i]![1]) <= PART_SPEED * dt + 1e-9));
    }
  });

  it("the order of the cells does not matter", () => {
    const make = () => [body(1, 500, 500), body(2, 509, 503, 8), body(3, 495, 508, 12), body(4, 504, 492, 7)];
    const one = make();
    const two = make();
    meet(one, 1 / 30);
    meet([two[2]!, two[0]!, two[3]!, two[1]!], 1 / 30);
    one.forEach((o, i) => assert.ok(Math.hypot(o.x - two[i]!.x, o.y - two[i]!.y) < 1e-9));
  });

  it("after a touch both cells swim aside over 9 overlaps each, slow down and stay apart: no bounce back", () => {
    for (const dt of [1 / 120, 1 / 30]) {
      const a = body(1, 500, 500, 10, 0, 12);
      const b = body(2, 517, 500, 10, 0, -12);
      meet([a, b], dt);
      assert.deepEqual([a.vy, b.vy], [12, -12], "sliding past is not braked");
      let fastest = 0;
      for (let t = 0; t < 4; t += dt) {
        fastest = Math.max(fastest, b.vx);
        for (const o of [a, b]) {
          o.x += o.vx * dt;
          o.vx -= o.vx * RELAX * dt;
        }
        meet([a, b], dt);
      }
      assert.ok(Math.abs(b.x - 517 - GLIDE_PATH / 2) < 1, `path of one cell ${b.x - 517}`);
      assert.ok(fastest <= GLIDE_SPEED / 2);
    }
  });

  it("the speed of parting has a limit, and a pair that already leaves is not pushed again", () => {
    const a = body(1, 500, 500);
    const b = body(2, 501, 500);
    for (let i = 0; i < 5; i++) meet([a, b], 1 / 30);
    assert.ok(Math.abs(b.vx - a.vx - GLIDE_SPEED) < 1e-9);
    const c = body(1, 500, 500, 10, -40);
    const d = body(2, 517, 500, 10, 40);
    meet([c, d], 1 / 30);
    assert.deepEqual([c.vx, d.vx], [-40, 40]);
  });

  it("two cells in one point part too, always the same way", () => {
    const run = () => {
      const [a, b] = [body(4, 500, 500), body(9, 500, 500)];
      for (let i = 0; i < 90; i++) meet([a, b], 1 / 30);
      return [a.x, a.y, b.x, b.y];
    };
    const [ax, ay, bx, by] = run();
    assert.ok(Math.hypot(bx! - ax!, by! - ay!) > 17);
    assert.deepEqual(run(), [ax, ay, bx, by]);
  });

  it("a dense crowd in the drop spreads without jumps, keeps its matter and stays inside", () => {
    const w = new World(5);
    w.orgs = [];
    w.setBirthCap(300);
    for (let i = 0; i < 60; i++) w.sow(i % 3 ? PRESETS.algae : PRESETS.symbiont, 500 + (i % 8) * 3, 500 + Math.floor(i / 8) * 3);
    const books = () => (["carbon", "nitrogen", "phosphorus"] as const).map((k) => w.conservation()[k].residual);
    const before = books();
    let worst = 0;
    for (let i = 0; i < 90; i++) {
      const old = new Map(w.orgs.map((o) => [o.id, [o.x, o.y, Math.hypot(o.vx, o.vy)] as const]));
      w.step(1 / 30);
      for (const o of w.orgs) {
        const p = old.get(o.id);
        if (!p || o.host >= 0) continue;
        worst = Math.max(worst, Math.hypot(o.x - p[0], o.y - p[1]) - Math.max(p[2], Math.hypot(o.vx, o.vy)) / 30);
        assert.ok(w.contains(o.x, o.y, 0));
      }
    }
    assert.ok(worst < (PART_SPEED + GLIDE_SPEED) / 30, `the contact adds no jump, got ${worst}`);
    books().forEach((r, i) => assert.ok(Math.abs(r - before[i]!) < 1e-9));
  });

  it("blood cells part in the same soft way", () => {
    const w = new World(5);
    enableBlood(w);
    w.orgs = [];
    const a = addBloodCell(w, "erythrocyte", 500, 500)!;
    const b = addBloodCell(w, "erythrocyte", 503, 500)!;
    const from = gap(a, b);
    w.step(1 / 30);
    assert.ok(gap(a, b) - from < 8, "no throw in one step");
    for (let i = 0; i < 60; i++) w.step(1 / 30);
    assert.ok(gap(a, b) > (a.radius + b.radius) * 0.6);
  });
});
