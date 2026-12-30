import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { bloodScenario } from "./blood/scenario.ts";
import { poolCarbon } from "./chemistry/environment.ts";
import { ASSUMPTIONS } from "./validate/registry.ts";
import { PRESETS, World } from "./world.ts";
import { BODY_LIMIT, MEAL_KEPT, MEAL_PAUSE, PUFF_POWER, REFUGE_BELOW, openBody, puff, refuge, resolvePairs } from "./world/interactions.ts";
import { CYST_SLEEP, CYST_WAKE, sleepsHungry, toxinLoad } from "./world/organisms.ts";
import { applyCapture, capture } from "./world/persistence.ts";
import { presetDomain, type Genome, type Organism } from "./world/shared.ts";
import { conservation } from "./world/views.ts";

/**
 * The honest food chain of the water drop.
 * A082: a bite takes the reserve and then the body, the eater digests, an empty bite leaves no wound and no sparks.
 * A083: few algae are hard to find, the first algae are of mixed ages, a hungry grazer waits as a cyst.
 * A084: the stinging cloud of a jelly is ten times weaker in water.
 */
const DT = 1 / 30;
const ELEMENTS = ["carbon", "nitrogen", "phosphorus", "oxygen"] as const;
const isAlga = (o: Organism) => !o.dead && o.photo >= 0.45;
const isGrazer = (o: Organism) => !o.dead && o.graze > 0.45 && o.photo < 0.45;
const run = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) w.step(DT);
  return w;
};
const put = (w: World, g: Genome): Organism => {
  const o = w.makeOrg(g, w.foundLineage(g, 1, false, null), 1, undefined, presetDomain(g));
  w.orgs.push(o);
  return o;
};
/** A grazer on an alga, both alone in the drop; `producers` is what the drop is said to hold. */
function meal(w: World, reserve: number, producers = 100) {
  w.orgs.length = 0;
  const prey = put(w, PRESETS.algae!);
  const eater = put(w, PRESETS.grazer!);
  Object.assign(prey, { energy: 40, reduced: reserve, reducedN: reserve * 0.16, reducedP: reserve * 0.03, wound: 0 });
  Object.assign(eater, { energy: 20, sated: 0, x: prey.x + prey.radius * 0.5, y: prey.y });
  w.producers = producers;
  w["rebuildGrid"]();
  return { prey, eater };
}
const matter = (o: Organism) => [o.structuralC + o.reduced, o.structuralN + o.reducedN, o.structuralP + o.reducedP];

describe("A082: an honest bite", () => {
  it("takes the reserve first and then the body, and no matter is lost or made", () => {
    const w = new World(7);
    const { prey, eater } = meal(w, 0);
    const before = [matter(prey), matter(eater)];
    const buried: number[][] = [];
    const bury = w.chemicals.bury.bind(w.chemicals);
    w.chemicals.bury = (c, n, p) => (buried.push([c, n, p]), bury(c, n, p));
    resolvePairs(w, DT);
    assert.ok(matter(prey)[0]! < before[0]![0]!, "the body paid for the meal");
    assert.ok(eater.reduced > 0 && prey.wound > 0);
    assert.equal(eater.sated, MEAL_PAUSE);
    for (const i of [0, 1, 2]) {
      const lost = before[0]![i]! - matter(prey)[i]!;
      const got = matter(eater)[i]! - before[1]![i]!;
      const waste = buried.reduce((a, b) => a + b[i]!, 0);
      assert.ok(Math.abs(lost - got - waste) < 1e-15, `element ${i}: ${lost} = ${got} + ${waste}`);
      if (i === 0) assert.ok(Math.abs(got / lost - (MEAL_KEPT + eater.hunt * 0.15)) < 1e-9, `kept ${got / lost}`);
    }
  });

  it("leaves the body alone while the reserve is enough, and kills a prey that has almost no body left", () => {
    const w = new World(7);
    const { prey } = meal(w, 1e-3);
    const body = prey.structuralC;
    openBody(prey, 1e-4);
    assert.equal(prey.structuralC, body);
    prey.reduced = 0;
    prey.structuralC = poolCarbon(prey.biomass) * BODY_LIMIT * 1.01;
    openBody(prey, prey.structuralC * 0.5);
    assert.ok(prey.energy <= 0.01);
  });

  it("an empty bite leaves no wound, no sparks and no pause", () => {
    const w = new World(7);
    let sparks = 0;
    w.burst = () => void sparks++;
    const { prey, eater } = meal(w, 0);
    prey.structuralC = 0;
    const had = eater.reduced;
    for (let i = 0; i < 300; i++) resolvePairs(w, DT);
    assert.deepEqual([prey.wound, eater.sated, sparks, eater.reduced], [0, 0, 0, had]);
  });

  it("the books of the whole drop close through bites, cysts and stings, and a run repeats itself", () => {
    const run60 = (seed: number) => run(new World(seed), 60);
    for (const seed of [1, 7]) {
      const w = run60(seed);
      for (const key of ELEMENTS) assert.ok(Math.abs(conservation(w)[key].residual) < 1e-9, `${key} ${conservation(w)[key].residual}`);
      if (seed === 7) assert.equal(JSON.stringify(capture(run60(7))), JSON.stringify(capture(w)));
    }
  });
});

describe("A083: scarce algae and hungry grazers", () => {
  it("below 24 algae a bite gets smaller, above it is whole", () => {
    assert.equal(REFUGE_BELOW, 24);
    assert.deepEqual([refuge(0), refuge(12), refuge(24), refuge(39)], [0, 0.25, 1, 1]);
    const eaten = (algae: number) => {
      const w = new World(7);
      const { prey } = meal(w, 1e-2, algae);
      resolvePairs(w, DT);
      return 1e-2 - prey.reduced;
    };
    assert.ok(eaten(30) > 0);
    assert.ok(Math.abs(eaten(12) / eaten(30) - 0.25) < 1e-6, `${eaten(12) / eaten(30)}`);
  });

  it("the first algae are of all ages up to 0.8 of a life", () => {
    const shares = new World(7).orgs.filter(isAlga).map((o) => o.age / (20 + o.life * 64)).sort((a, b) => a - b);
    assert.ok(shares.length >= 14 && shares[0]! < 0.05 && shares.at(-1)! > 0.7 && shares.at(-1)! < 0.8);
    for (let i = 1; i < shares.length; i++) assert.ok(shares[i]! - shares[i - 1]! < 0.1);
  });

  /** A drop with a few algae and grazers that are hungry. */
  const hungry = () => {
    const w = new World(7);
    w.orgs.filter(isAlga).slice(5).forEach((o) => (o.dead = true));
    for (const o of w.orgs) if (isGrazer(o)) o.energy = 10;
    return run(w, 0.5);
  };

  it("a hungry grazer sleeps while algae are few, and wakes young when they are back", () => {
    assert.ok(CYST_SLEEP < CYST_WAKE);
    const w = hungry();
    const asleep = w.orgs.filter((o) => isGrazer(o) && o.dormant);
    assert.ok(asleep.length >= 3, `${asleep.length}`);
    for (const o of asleep) assert.ok(sleepsHungry(w, o));
    run(w, 10);
    assert.ok(asleep.every((o) => o.dead || o.dormant), "they sleep on");
    for (const o of asleep) Object.assign(o, { energy: 13, age: 40 });
    for (let i = 0; i < CYST_WAKE + 10; i++) put(w, PRESETS.algae!);
    run(w, 12);
    const woke = asleep.filter((o) => !o.dead && !o.dormant);
    assert.ok(woke.length > 0, "nobody woke");
    for (const o of woke) assert.ok(o.age < 25, `age ${o.age}`);
  });

  it("a save with sleeping grazers continues exactly", () => {
    const a = hungry();
    assert.ok(a.orgs.some((o) => isGrazer(o) && o.dormant));
    const b = new World(1);
    assert.equal(applyCapture(b, JSON.stringify(capture(a))), true);
    for (const w of [a, b]) run(w, 20);
    assert.equal(JSON.stringify(capture(b)), JSON.stringify(capture(a)));
  });
});

describe("A084: the stinging cloud", () => {
  const cloud = (w: World) => {
    w.puffs = [];
    for (let i = 0; i < 100 && w.puffs.length === 0; i++) puff(w, 500, 500, 0.8);
    return w.puffs[0]!;
  };

  it("is ten times weaker in water and the same as before in blood", () => {
    assert.equal(PUFF_POWER, 0.1);
    assert.ok(Math.abs(cloud(new World(7)).power - 1.06) < 1e-9);
    assert.ok(Math.abs(cloud(bloodScenario(1)).power - 10.6) < 1e-9);
  });

  it("still hurts an alga and still does not hurt a jelly (A079)", () => {
    const w = new World(7);
    const c = cloud(w);
    const load = (o: Organism) => toxinLoad(w, { ...o, x: c.x, y: c.y });
    assert.ok(load(w.orgs.find(isAlga)!) > 0);
    assert.equal(load(w.orgs.find((o) => o.venom > 0.62)!), 0);
  });
});

describe("the first minutes of a drop", () => {
  it("grazers live through the first minute, which before A082-A084 they did in none of these drops", () => {
    const left = [1, 2, 7, 42].map((seed) => run(new World(seed), 60).orgs.filter(isGrazer).length);
    assert.ok(left.every((n) => n > 0), left.join(" "));
  });

  it("blood keeps its old bite, pause and refuge", () => {
    const w = bloodScenario(1);
    const { prey, eater } = meal(w, 0);
    const body = prey.structuralC;
    resolvePairs(w, DT);
    assert.equal(prey.structuralC, body);
    assert.equal(prey.wound, 2.2);
    prey.reduced = 1e-2;
    resolvePairs(w, DT);
    assert.equal(eater.sated, 0.5);
  });

  it("A082, A083 and A084 are written down", () => {
    for (const id of ["A082", "A083", "A084"]) assert.ok(ASSUMPTIONS.some((x) => x.id === id), id);
  });
});
