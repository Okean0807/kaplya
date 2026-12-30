import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ASSUMPTIONS } from "./validate/registry.ts";
import { World } from "./world.ts";
import { PUFF_VENOM, toxinLoad } from "./world/organisms.ts";
import { applyCapture, capture } from "./world/persistence.ts";
import { conservation } from "./world/views.ts";
import type { Organism } from "./world/shared.ts";

/**
 * A079: a jelly does not die of the stinging clouds that its own kind makes.
 * A080: the air over an open drop follows the temperature that a hand holds.
 * A closed drop, where no water comes or goes, gives its heat back too.
 */
const DT = 0.05;
const jellies = (w: World) => w.orgs.filter((o) => !o.dead && o.venom > 0.62);
const run = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) w.step(DT);
  return w;
};
/** What a cloud does to a jelly, or to the same cell with another strength of venom, in the middle of it. */
const inCloud = (kind: "puffs" | "toxins", venom?: number) => {
  const w = new World(7);
  const o = w.orgs.find((x) => x.venom > 0.62)!;
  const cell: Organism = { ...o, ...(venom === undefined ? {} : { venom }) };
  w.puffs = [];
  w.toxins = [];
  w[kind].push({ x: cell.x, y: cell.y, r: 40, power: 10, life: 1, max: 1 });
  return { load: toxinLoad(w, cell), hit: w.toxinConcentration(cell) };
};

describe("A079: the venom of a jelly", () => {
  it("does not hurt a cell that makes such clouds, and hurts the others as before", () => {
    assert.deepEqual(inCloud("puffs"), { load: 0, hit: 0 });
    assert.deepEqual(inCloud("puffs", PUFF_VENOM), { load: 0, hit: 0 });
    for (const c of [inCloud("puffs", 0), inCloud("puffs", PUFF_VENOM - 0.01)]) assert.ok(c.load > 5 && c.hit > 0.5);
  });

  it("does not shield a jelly from a drop of toxin", () => {
    const c = inCloud("toxins");
    assert.ok(c.load > 5 && c.hit > 0.5);
  });

  it("the first jellies of a drop live past the first half minute, and none dies of poison", () => {
    let alive = 0;
    let first = 0;
    for (const seed of [1, 2, 7, 42]) {
      const w = new World(seed);
      const start = jellies(w);
      first += start.length;
      run(w, 35);
      alive += start.filter((o) => !o.dead).length;
      for (const o of start) assert.ok(!o.dead || o.toxinStress <= 0.55, `seed ${seed}: died of poison`);
      for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(conservation(w)[key].residual) < 1e-9, key);
    }
    assert.equal(first, 12);
    // before A079 one of twelve lived so long
    assert.ok(alive >= 10, `${alive} of ${first}`);
  });
});

describe("A080: the air follows the hand", () => {
  const heat = (vol = false) => {
    const w = run(new World(7), 2);
    w.temp = 1.45;
    w.holdSky("temp");
    if (vol) w.holdSky("vol");
    return w;
  };

  it("the surface of a heated drop stays warm while the hand holds, then cools again", () => {
    const w = run(heat(), 5);
    assert.ok(w.temperature.surfaceC > 28, `${w.temperature.surfaceC}`);
    run(w, 20);
    assert.ok(w.temperature.surfaceC < 24, `${w.temperature.surfaceC}`);
  });

  it("a drop of a held size keeps its water and still gives its heat back", () => {
    const w = heat(true);
    const size = w.geometry.volumeUl;
    run(w, 5);
    assert.ok(w.temperature.celsius > 28);
    for (let i = 0; i < 20 / DT; i++) {
      w.skyHold.vol = 1;
      w.step(DT);
    }
    assert.ok(Math.abs(w.geometry.volumeUl / size - 1) < 1e-9);
    assert.ok(w.temperature.surfaceC < 24 && w.temperature.celsius < 26, `${w.temperature.surfaceC} ${w.temperature.celsius}`);
  });

  it("a save in the middle of the heat continues exactly, and the books close", () => {
    const a = run(heat(), 3);
    const b = new World(1);
    assert.equal(applyCapture(b, JSON.stringify(capture(a))), true);
    for (const w of [a, b]) run(w, 10);
    assert.equal(JSON.stringify(capture(b)), JSON.stringify(capture(a)));
    for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(conservation(a)[key].residual) < 1e-9, key);
  });

  it("a closed drop that was heated cools down to the air, and keeps its water", () => {
    for (const close of [
      (w: World) => w.setMode("laboratory"),
      (w: World) => {
        w.exchange = "closed";
        w.flux = { gasExchange: false, rainInput: 0, dustInput: 0, nutrientInput: 0, organismInput: 0 };
      },
    ]) {
      const w = new World(7);
      close(w);
      run(w, 2);
      const size = w.geometry.volumeUl;
      w.temp = 1.45;
      w.holdSky("temp");
      run(w, 1);
      assert.ok(w.temperature.surfaceC > 28, `not heated: ${w.temperature.surfaceC}`);
      run(w, 30);
      // before the fix the surface stayed at 32.3 °C for good
      assert.ok(Math.abs(w.temperature.surfaceC - w.temperature.airC) < 1, `${w.temperature.surfaceC} over air of ${w.temperature.airC}`);
      assert.ok(w.temperature.surfaceC < 24, `${w.temperature.surfaceC}`);
      assert.equal(w.geometry.volumeUl, size);
      for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(conservation(w)[key].residual) < 1e-9, key);
    }
  });

  it("A079, A080 and A081 are written down", () => {
    for (const id of ["A079", "A080", "A081"]) assert.ok(ASSUMPTIONS.some((x) => x.id === id), id);
  });
});
