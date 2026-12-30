import assert from "node:assert/strict";
import { availableParallelism } from "node:os";
import { describe, it } from "node:test";
import { Worker } from "node:worker_threads";
import { surfaceHeightUm } from "../physics/droplet.ts";
import { UM_PER_WORLD } from "../physics/units.ts";
import { ASSUMPTIONS } from "../validate/registry.ts";
import { CX, CY, PRESETS, World } from "../world.ts";
import { forage } from "../world/interactions.ts";
import { sporeHeight, SPORE_RADIUS_UM, tickSpores } from "../world/particles.ts";
import { launchSpore } from "../world/reproduction.ts";
import { cloneGenome, type Organism } from "../world/shared.ts";
import type { EdgeCount } from "./phase25.worker.ts";

/**
 * Phase 25: the drop is seen from above, so gravity acts along `z` only. Spores sink to the glass instead of sliding
 * down the screen, and no cell is pushed up or down the screen by a force of its own.
 */
const DT = 1 / 30;
const live = (w: World) => w.orgs.filter((o) => !o.dead);
const run = (w: World, seconds: number, before?: () => void) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    before?.();
    w.step(DT);
  }
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const surfaceAt = (w: World, p: { x: number; y: number }) => surfaceHeightUm(w.geometry, Math.hypot(p.x - CX, p.y - CY) * UM_PER_WORLD);
/** A still lamp in the middle: the lamp is the one thing that may draw cells to one side of the drop. */
const centreLamp = (w: World) => {
  w.orbit = false;
  w.light.x = CX;
  w.light.y = CY;
};

/** Spores thrown off by one cell in the middle of the drop, high above the glass. */
function thrown(seed: number, count = 24) {
  const w = new World(seed);
  centreLamp(w);
  w.spores.length = 0;
  const parent = live(w)[0]!;
  parent.x = CX;
  parent.y = CY;
  parent.z = w.geometry.heightUm * 0.6;
  for (let i = 0; i < count; i++) launchSpore(w, parent, cloneGenome(parent), parent.genes);
  return { w, parent };
}

describe("phase 25: spores sink to the glass", () => {
  it("a spore keeps the height of its parent at the start and lies on the glass a moment later", () => {
    const { w, parent } = thrown(3);
    for (const s of w.spores) assert.ok(s.z === Math.min(parent.z, surfaceAt(w, s)), `${s.z}`);
    run(w, 1);
    assert.equal(w.spores.length, 24);
    for (const s of w.spores) {
      assert.equal(s.z, SPORE_RADIUS_UM);
      assert.equal(s.banked, true);
    }
  });

  it("it does not slide down the screen while it sinks", () => {
    const dy: number[] = [];
    for (const seed of [1, 2, 3]) {
      const { w } = thrown(seed);
      run(w, 10);
      dy.push(...w.spores.map((s) => s.y - CY));
    }
    // before Phase 25 they were all at the lower edge, about 380 units down
    assert.ok(Math.abs(mean(dy)) < 30, `mean way down ${mean(dy).toFixed(1)}`);
  });

  it("a spore stays inside the dome when the drop shrinks, and when salt water lifts it", () => {
    const { w } = thrown(5);
    run(w, 1);
    const inside = () => {
      for (const s of w.spores) {
        assert.ok(w.contains(s.x, s.y, 0), `outline ${s.x} ${s.y}`);
        assert.ok(s.z >= 0 && s.z <= surfaceAt(w, s) + 1e-9, `dome ${s.z} > ${surfaceAt(w, s)}`);
      }
    };
    w.adoptVolume(0.4, true);
    run(w, 1);
    inside();
    w.salt = 1;
    w.organic = 1;
    run(w, 1, () => {
      w.salt = 1;
      w.organic = 1;
    });
    assert.ok(w.spores.some((s) => s.z > SPORE_RADIUS_UM), "dense water lifts spores");
    inside();
    w.adoptVolume(2.4, true);
    run(w, 1);
    inside();
  });

  it("a spore germinates where it lay, and the new cell lies on the glass", () => {
    const { w } = thrown(7, 1);
    const spore = w.spores[0]!;
    spore.x = CX - 90;
    spore.y = CY - 60;
    spore.z = SPORE_RADIUS_UM;
    spore.age = spore.hatch + 1;
    w.organic = 0.3;
    w.mineralRich = 0.5;
    w.temp = 1;
    w.weather = "clear";
    tickSpores(w, DT);
    assert.equal(w.pending.length, 1);
    const born = w.pending[0]!;
    assert.ok(Math.hypot(born.x - (CX - 90), born.y - (CY - 60)) < 1e-9);
    assert.equal(born.z, born.radius * UM_PER_WORLD);
    assert.ok(born.z >= SPORE_RADIUS_UM && born.z < w.geometry.heightUm * 0.2, `${born.z}`);
  });

  // A few cells that stay at the edge make most of the count, so a small sample is noise: with 8 drops the share of edge cells
  // broke the limit by chance even in the model before A078 (0.36 for seeds 17-24, against 0.25 over 80 drops).
  const DROPS = 80;
  it("over many drops neither spores nor cells at the edge gather in the lower quarter", async () => {
    const hands = Math.min(4, availableParallelism());
    const parts = await Promise.all(
      Array.from(
        { length: hands },
        (_, k) =>
          new Promise<EdgeCount>((done, fail) => {
            const seeds = Array.from({ length: DROPS }, (_s, i) => i + 1).filter((s) => s % hands === k);
            const worker = new Worker(new URL("./phase25.worker.ts", import.meta.url), { workerData: seeds });
            worker.once("message", done);
            worker.once("error", fail);
          }),
      ),
    );
    const sum = (key: keyof EdgeCount) => parts.reduce((a, p) => a + p[key], 0);
    const spores = sum("spores");
    const edge = sum("edge");
    const low = sum("low");
    const edgeLow = sum("edgeLow");
    const way = sum("way") / spores;
    assert.equal(sum("drops"), DROPS);
    assert.ok(spores > 500 && edge > 200, `${spores} ${edge}`);
    // a quarter is the fair share; before Phase 25: spores above 0.95, edge cells above 0.4
    assert.ok(low / spores > 0.15 && low / spores < 0.35, `spores below ${(low / spores).toFixed(2)}`);
    assert.ok(edgeLow / edge < 0.35, `edge cells below ${(edgeLow / edge).toFixed(2)}`);
    assert.ok(Math.abs(way) < 0.2, `mean way down ${way.toFixed(2)}`);
  });
});

describe("phase 25: no force of a cell's own points down or up the screen", () => {
  const colony = (seed: number, preset: keyof typeof PRESETS, y: number) => {
    const w = new World(seed);
    w.orgs.length = 0;
    w.spores.length = 0;
    for (let i = 0; i < 40; i++) w.sow(PRESETS[preset], CX + ((i % 8) - 3.5) * 14, y + (Math.floor(i / 8) - 2) * 14);
    return w;
  };
  const wayDown = (w: World, cells: Organism[], seconds: number, before?: () => void) => {
    const start = cells.map((o) => o.y);
    run(w, seconds, before);
    return mean(cells.map((o, i) => o.y - start[i]!));
  };

  it("dormant cells do not creep down", () => {
    const moved = [1, 2, 3].map((seed) => {
      const w = colony(seed, "algae", CY);
      centreLamp(w);
      const cells = live(w);
      return wayDown(w, cells, 15, () => {
        for (const o of cells) o.dormant = true;
      });
    });
    // the water carries them a few units; before Phase 25 their own push took them some 20 units down in this time
    assert.ok(Math.abs(mean(moved)) < 12, `mean way down ${mean(moved).toFixed(1)}`);
  });

  it("algae low on the screen are not pushed up it", () => {
    const moved = [1, 2, 3].map((seed) => {
      const low = CY + 392 * 0.55;
      const w = colony(seed, "algae", low);
      w.orbit = false;
      w.light.x = CX;
      w.light.y = low;
      return wayDown(w, live(w), 5);
    });
    assert.ok(Math.abs(mean(moved)) < 8, `mean way down ${mean(moved).toFixed(1)}`);
  });
});

describe("phase 25: saves and books", () => {
  const balanced = (w: World) => {
    const m = w.conservation();
    for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(m[key].residual) < 1e-9, `${key} ${m[key].residual}`);
    const lazy = w.lazyBalance();
    if (lazy) {
      assert.ok(Math.abs(lazy.antibiotic) < 1e-12);
      assert.ok(Math.abs(lazy.copper) < 1e-12);
    }
  };
  const stocked = () => {
    const { w, parent } = thrown(11, 12);
    parent.reduced = 0.4;
    parent.reducedN = 0.08;
    parent.reducedP = 0.02;
    w.markBooks();
    for (let i = 0; i < 6; i++) launchSpore(w, parent, cloneGenome(parent), parent.genes);
    return w;
  };

  it("matter is kept while spores sink, lie and germinate", () => {
    const w = stocked();
    // by 130 s every one of them is ripe; a germinated spore leaves the list
    const mine = [...w.spores];
    run(w, 130);
    assert.ok(mine.some((s) => !w.spores.includes(s)), "some germinated");
    balanced(w);
  });

  it("an eaten spore that holds no carbon still gives its nitrogen and phosphorus back", () => {
    const w = stocked();
    w.sow(PRESETS.scavenger, CX, CY);
    run(w, 1);
    const eater = live(w).find((o) => o.scavenge > 0.35)!;
    const spore = w.spores[0]!;
    w.chemicals.bury(spore.carbon, 0, 0);
    Object.assign(spore, { x: eater.x, y: eater.y, age: 40, banked: false, carbon: 0 });
    assert.ok(spore.n > 1e-6 && spore.p > 1e-7, `${spore.n} ${spore.p}`);
    balanced(w);
    for (const o of w.orgs) o.sated = o === eater ? 0 : 9;
    forage(w, DT);
    assert.ok(!w.spores.includes(spore), "eaten");
    balanced(w);
  });

  it("a restored drop goes on exactly as the one that was never saved", () => {
    const a = stocked();
    run(a, 0.5);
    const b = new World(99);
    assert.equal(b.applyCapture(JSON.stringify(a.capture())), true);
    run(a, 20);
    run(b, 20);
    assert.equal(JSON.stringify(b.capture()), JSON.stringify(a.capture()));
  });

  it("an older save without a height lays its spores on the glass, inside the dome", () => {
    const a = stocked();
    run(a, 2);
    const old = JSON.parse(JSON.stringify(a.capture())) as { spores: { z?: number; x: number; y: number }[] };
    for (const s of old.spores) delete s.z;
    const b = new World(99);
    assert.equal(b.applyCapture(JSON.stringify(old)), true);
    assert.equal(b.spores.length, old.spores.length);
    b.spores.forEach((s, i) => {
      assert.equal(s.x, old.spores[i]!.x);
      assert.equal(s.z, sporeHeight(b, s.x, s.y, SPORE_RADIUS_UM));
      assert.ok(s.z >= 0 && s.z <= surfaceAt(b, s) + 1e-9);
    });
    run(b, 5);
    balanced(b);
  });

  it("the two new assumptions are written down", () => {
    for (const id of ["A063", "A064"]) assert.ok(ASSUMPTIONS.some((a) => a.id === id), id);
  });
});
