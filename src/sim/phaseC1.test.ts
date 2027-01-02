import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { applyEnvironmentProfile } from "../ui/environment-profiles.ts";
import { holdAge, HOLD_AGE } from "../ui/ageless.ts";
import { DynastyBook } from "../ui/dynasty.ts";
import { HALO_TOLERANCE, toleranceOf } from "./chemistry/phase21.ts";
import { bloodScenario } from "./blood/scenario.ts";
import { canRest } from "./microbial/dormancy.ts";
import { ASSUMPTIONS } from "./validate/registry.ts";
import { PRESETS, World } from "./world.ts";
import { CRYSTAL_M0, MAX_CRYSTALS, MAX_OIL, normalizeBrine, normalizeCrystals, normalizeOil, oilCover, oilMask, OIL_PASSES } from "./world/lake.ts";
import { CX, CY, type Organism } from "./world/shared.ts";
import { foundingKind, speciesByName } from "./world/species21.ts";
import { conservation } from "./world/views.ts";

/**
 * Stage C, the science core.
 * A085: the square haloarchaeon. A086: a salt crystal. A087: a film of oil. A088: the brine of a lake.
 */
const DT = 1 / 30;
const HALO = speciesByName("halo")!;
const alive = (w: World) => w.orgs.filter((o) => !o.dead);
const halos = (w: World) => alive(w).filter((o) => o.form === "halo");
const run = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) w.step(DT);
  return w;
};

/** A closed laboratory drop of a given saltiness with salt lovers and food. */
function jar(seed: number, salt: number, halo = 12) {
  const w = new World(seed);
  w.mode = "laboratory";
  w.exchange = "closed";
  w.applyLabControls({ volumeUl: 0.59, salt, organic: 0.5, populations: [{ preset: "halo", count: halo }, { preset: "algae", count: 6 }] });
  return w;
}

/** The calm salt lake of the plan: brine 0.85, 24 salt lovers, three crystals. */
function lake(seed: number) {
  const w = new World(seed);
  applyEnvironmentProfile(w, "brackish-biofilm");
  w.applyLabControls({ salt: 0.85, volumeUl: 2.5, populations: [{ preset: "halo", count: 24 }, { preset: "algae", count: 6 }] });
  w.brine = 0.85;
  w.weather = "clear";
  w.weatherLeft = 1e9;
  for (const [x, y] of [[-160, 0], [160, 0], [0, 160]] as const) w.putCrystal(CX + x, CY + y);
  return w;
}

describe("A085: the square haloarchaeon", () => {
  it("is an archaeon with its own tolerance, and comes only by seeding", () => {
    assert.deepEqual(foundingKind(HALO), { domain: "archaea", form: "halo" });
    assert.equal(toleranceOf("archaea", "halo"), HALO_TOLERANCE);
    assert.notEqual(toleranceOf("archaea"), HALO_TOLERANCE);
    assert.ok(!Object.values(PRESETS).includes(HALO));
    assert.equal(halos(new World(7)).length, 0);
    const w = new World(7);
    w.sow(HALO, CX, CY);
    const cell = halos(w)[0]!;
    assert.equal(cell.domain, "archaea");
    assert.equal(canRest({ ...cell, spore: 1, life: 1 }), false);
  });

  it("lives in brine and dies in fresh water without falling asleep", () => {
    for (const salt of [0.1, 0.35]) {
      const w = run(jar(3, salt), 90);
      assert.equal(halos(w).length, 0, `salt ${salt}`);
    }
    const w = jar(3, 0.85);
    run(w, 90);
    assert.ok(halos(w).length > 12, `${halos(w).length} in brine`);
    const fresh = run(jar(3, 0.1), 20);
    assert.ok(halos(fresh).every((o) => !o.dormant));
  });

  it("builds more of itself out of the same food in the light", () => {
    const grown = (light: number) => {
      const w = jar(5, 0.85);
      for (let i = 0; i < 90 / DT; i++) {
        w.lightPower = light;
        w.skyHold.light = 9;
        w.step(DT);
      }
      return halos(w).length;
    };
    const dark = grown(0.1);
    const lit = grown(1);
    assert.ok(lit > dark, `light ${lit}, dark ${dark}`);
  });

  it("thrives in six calm lakes", () => {
    for (const seed of [5, 6, 7, 8, 9, 10]) {
      const w = run(lake(seed), 120);
      assert.ok(halos(w).length > 24, `seed ${seed}: ${halos(w).length}`);
      assert.ok(Math.abs(w.salt - 0.85) < 0.1, `seed ${seed}: salt ${w.salt}`);
    }
  });
});

describe("A086: a salt crystal", () => {
  const saltIn = (w: World) => w.chemicals.dissolvedSolids.mean() * w.geometry.volumeUl + (w.crystals ?? []).reduce((a, k) => a + k.m, 0);

  it("gives its salt to the water, loses none of it, and does not oversaturate", () => {
    const w = jar(1, 0.2, 0);
    const before = saltIn(w);
    assert.equal(w.putCrystal(CX, CY), "placed");
    assert.ok(Math.abs(saltIn(w) - before - CRYSTAL_M0) < 1e-12);
    run(w, 30);
    assert.ok(Math.abs(saltIn(w) - before - CRYSTAL_M0) < 1e-9, `${saltIn(w) - before}`);
    assert.ok(w.salt > 0.2 && w.crystals![0]!.r < 44);
    for (const v of w.chemicals.dissolvedSolids.values) assert.ok(v <= 1 + 1e-12);
    run(w, 200);
    assert.equal(w.crystals, null, "dissolved to the end");
    assert.ok(Math.abs(saltIn(w) - before - CRYSTAL_M0) < 1e-4);
  });

  it("dissolves faster in fresh water than in strong brine", () => {
    const left = (salt: number) => {
      const w = jar(1, salt, 0);
      w.putCrystal(CX, CY);
      run(w, 20);
      return w.crystals?.[0]?.m ?? 0;
    };
    assert.ok(left(0.05) < left(0.9));
  });

  it("is an obstacle to the cells, holds four places and stays out of the blood", () => {
    const w = new World(7);
    w.putCrystal(CX, CY);
    run(w, 5);
    const k = w.crystals![0]!;
    for (const o of alive(w)) assert.ok(Math.hypot(o.x - k.x, o.y - k.y) > k.r, "a cell inside the crystal");
    for (let i = 0; i < 6; i++) w.putCrystal(CX + i * 20, CY);
    assert.equal(w.crystals!.length, MAX_CRYSTALS);
    assert.equal(w.putCrystal(NaN, CY), null);
    assert.equal(w.putCrystal(-1e6, CY), null);
    const blood = bloodScenario(1);
    assert.equal(blood.putCrystal(CX, CY), null);
    assert.equal(blood.toggleOil(CX, CY), null);
  });

  it("keeps a salt lover alive for a while in a fresh drop", () => {
    const count = (crystal: boolean) => {
      let sum = 0;
      for (const seed of [1, 2, 3, 4]) {
        const w = new World(seed);
        applyEnvironmentProfile(w, "glass-slide");
        w.weather = "clear";
        w.weatherLeft = 1e9;
        if (crystal) w.putCrystal(CX + 90, CY);
        for (let k = 0; k < 8; k++) w.sow(HALO, CX + 90 + 70 * Math.cos(k * 0.785), CY + 70 * Math.sin(k * 0.785));
        run(w, 60);
        sum += halos(w).length;
      }
      return sum;
    };
    const without = count(false);
    const beside = count(true);
    assert.ok(beside > without, `${beside} beside a crystal, ${without} without`);
  });
});

describe("A087: a film of oil", () => {
  const drop = (cover: "none" | "half" | "full") => {
    const w = new World(1);
    applyEnvironmentProfile(w, "glass-slide");
    if (cover !== "none") w.oil = [{ x: CX, y: CY, r: cover === "full" ? 2000 : w.geometry.footprintRadiusWorld * Math.SQRT1_2 }];
    return w;
  };
  const dry = (w: World, seconds: number) => {
    for (let i = 0; i < seconds / DT; i++) {
      w.weather = "drought";
      w.weatherLeft = 99;
      w.step(DT);
    }
    return w;
  };

  it("is put and taken away by a second press, three spots at most", () => {
    const w = new World(7);
    assert.equal(w.toggleOil(CX, CY), "placed");
    assert.ok(oilCover(w) > 0 && oilCover(w) < 1);
    assert.ok(oilMask(w).includes(OIL_PASSES));
    assert.equal(w.toggleOil(CX + 10, CY), "removed");
    assert.equal(w.oil, null);
    for (const dx of [-240, 0, 240, 120]) w.toggleOil(CX + dx, CY + (dx === 120 ? 200 : 0));
    assert.equal(w.oil!.length, MAX_OIL);
  });

  it("slows the exchange of gases under it", () => {
    const oxygen = (cover: "none" | "full") => {
      const w = drop(cover);
      w.chemicals.oxygen.scaleToMean(0.3);
      run(w, 30);
      return w.chemicals.oxygen.mean();
    };
    assert.ok(oxygen("full") < oxygen("none"));
  });

  it("saves water from a drought, by the share that it covers", () => {
    const lost = (cover: "none" | "half" | "full") => dry(drop(cover), 30).water.evaporated;
    const [none, half, full] = [lost("none"), lost("half"), lost("full")];
    assert.ok(full < half && half < none, `${full} ${half} ${none}`);
    assert.ok(full < none * 0.3);
  });
});

describe("A088: the brine of a lake", () => {
  it("holds under a clear sky, while an ordinary open drop goes fresh", () => {
    const salt = (brine: number | null) => {
      const w = lake(4);
      w.crystals = null;
      w.brine = brine;
      for (let i = 0; i < 90 / DT; i++) {
        w.weather = "clear";
        w.weatherLeft = 99;
        w.step(DT);
      }
      return w.salt;
    };
    const held = salt(0.85);
    const gone = salt(null);
    assert.ok(held > 0.75, `${held}`);
    assert.ok(gone < held - 0.2, `${gone}`);
  });
});

describe("A088: rain over a lake", () => {
  it("thins the brine while it lasts, and the brine comes back", () => {
    const w = lake(4);
    w.crystals = null;
    const under = (weather: "clear" | "rain", seconds: number) => {
      for (let i = 0; i < seconds / DT; i++) {
        w.weather = weather;
        w.weatherLeft = 99;
        w.step(DT);
      }
      return w.salt;
    };
    const before = under("clear", 5);
    const rained = under("rain", 45);
    const after = under("clear", 60);
    assert.ok(rained < before - 0.2, `${before} → ${rained}`);
    assert.ok(after > rained + 0.15, `${rained} → ${after}`);
  });
});

describe("stage C: saves, books and the ordinary drop", () => {
  it("adds no key to the save of a drop that has none of it", () => {
    const text = run(new World(7), 2).capture();
    const data = JSON.parse(typeof text === "string" ? text : JSON.stringify(text)) as Record<string, unknown>;
    for (const key of ["crystals", "oil", "brine"]) assert.ok(!(key in data), key);
  });

  it("continues exactly after a save with crystals, oil, brine and salt lovers", () => {
    const a = lake(2);
    a.toggleOil(CX, CY - 100);
    run(a, 10);
    const saved = JSON.stringify(a.capture());
    const b = new World(999);
    assert.equal(b.applyCapture(JSON.stringify(a.capture())), true);
    assert.equal(JSON.stringify(b.capture()), saved);
    assert.ok(halos(b).length > 0);
    run(a, 10);
    run(b, 10);
    assert.equal(b.rng.state, a.rng.state);
    assert.equal(JSON.stringify(b.capture()), JSON.stringify(a.capture()));
  });

  it("throws broken and foreign values of a save away", () => {
    assert.equal(normalizeCrystals("salt"), null);
    assert.equal(normalizeCrystals([{ x: 1, y: 1, r0: 44, r: 90, m0: 0.04, m: 0.04 }, null]), null);
    assert.equal(normalizeOil([{ x: 1, y: Infinity, r: 5 }]), null);
    assert.equal(normalizeOil(Array.from({ length: 9 }, () => ({ x: 1, y: 1, r: 5, extra: 1 })))!.length, MAX_OIL);
    assert.deepEqual([normalizeBrine(2), normalizeBrine("1"), normalizeBrine(0.5)], [null, null, 0.5]);
  });

  it("loads a save of before and a new drop forgets the lake", () => {
    const fixture = readFileSync(new URL("./fixtures/save-v4-seed7-200.json", import.meta.url), "utf8");
    const w = lake(1);
    assert.equal(w.applyCapture(fixture), true);
    assert.deepEqual([w.crystals, w.oil, w.brine], [null, null, null]);
    const again = lake(1);
    again.genesis();
    assert.deepEqual([again.crystals, again.oil, again.brine], [null, null, null]);
  });

  it("makes and loses no matter with salt lovers and a crystal in a closed drop", () => {
    const w = jar(5, 0.6);
    w.putCrystal(CX, CY);
    run(w, 100);
    for (const key of ["water", "carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(conservation(w)[key].residual) < 1e-9, `${key} ${conservation(w)[key].residual}`);
  });

  it("keeps the step fast with four crystals and oil", () => {
    const median = (w: World) => {
      run(w, 2);
      const times: number[] = [];
      for (let i = 0; i < 200; i++) {
        const t = performance.now();
        w.step(DT);
        times.push(performance.now() - t);
      }
      return times.sort((a, b) => a - b)[100]!;
    };
    const plain = median(new World(7));
    const full = new World(7);
    for (const [x, y] of [[-110, 0], [110, 0], [0, 110], [0, -110]] as const) full.putCrystal(CX + x, CY + y);
    full.toggleOil(CX, CY);
    const loaded = median(full);
    assert.ok(loaded < plain * 1.5 + 1, `${loaded.toFixed(2)} ms against ${plain.toFixed(2)} ms`);
  });

  it("goes with «★ не стареет» and with the dynasty", () => {
    const w = lake(6);
    const star = halos(w)[0]!;
    const book = new DynastyBook();
    book.look(w, [star.id]);
    const seen = new Set<Organism>();
    for (let i = 0; i < 60 / DT; i++) {
      holdAge(w, [star]);
      w.step(DT);
      if (i % 30 === 0) {
        book.look(w, [star.id]);
        for (const o of book.read(star.id).living) seen.add(o);
      }
    }
    assert.ok(!star.dead && star.age < HOLD_AGE + 2 * DT, `age ${star.age}, dead ${star.dead}`);
    assert.ok(seen.size > 0, "no descendant found");
    for (const o of seen) assert.equal(o.form, "halo");
  });

  it("A085 to A088 are written down", () => {
    for (const id of ["A085", "A086", "A087", "A088"]) assert.ok(ASSUMPTIONS.some((x) => x.id === id), id);
  });
});
