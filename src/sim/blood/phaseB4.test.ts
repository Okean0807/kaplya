/**
 * Stage B4: the traits of a body (A073 sickle trait, A074 thick blood, A075 weak immunity, A076 an over-eager one).
 * Everything exists only in a drop that was started with a trait on, so the scenarios and their fingerprints stay
 * (blood-golden.test.ts) and a drop without traits draws not one random number more than before.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { applyCapture, capture } from "../world/persistence.ts";
import { CX, CY } from "../world/shared.ts";
import { conservation } from "../world/views.ts";
import { BLOOD_FORMS, isBloodForm } from "../world/species22.ts";
import { ASSUMPTIONS, falseClaim } from "../validate/registry.ts";
import { World } from "../world.ts";
import { addLymph } from "./adaptive.ts";
import { addBloodCell, BLOOD_LIFESPAN, BLOOD_WEIGHT, countForm, cytokineTotal, enableBlood } from "./blood.ts";
import { DISEASE_IDS } from "./clinic.ts";
import { STORM_THRESHOLD } from "./profile.ts";
import { carryShare, caughtCell, guardGate, plasmaPace, proteinTotal, setTraits, SICKLE, THICK, type TraitChoice } from "./traits.ts";

const DT = 0.1;
/** The healthy mix of the mode, of a body with these traits. */
function healthy(seed = 3, traits: TraitChoice = {}): World {
  const w = new World(seed);
  enableBlood(w);
  w.experimentHold = false;
  const comes = guardGate(traits);
  for (let i = 0; i < 40; i++) addBloodCell(w, "erythrocyte");
  for (let i = 0; i < 3; i++) if (comes()) addBloodCell(w, "macrophage");
  for (let i = 0; i < 4; i++) if (comes()) addBloodCell(w, "neutrophil");
  for (const form of ["helper", "killer", "bcell"] as const) for (let i = 0; i < 3; i++) if (comes()) addLymph(w, form);
  setTraits(w, traits);
  w.markBooks();
  return w;
}
function run(w: World, seconds: number, each?: () => void) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    each?.();
    w.step(DT);
  }
  return w;
}
const red = (w: World) => countForm(w, "erythrocyte");
const guards = (w: World) => w.orgs.filter((o) => !o.dead && ["macrophage", "neutrophil", "helper", "killer", "bcell"].includes(o.form ?? "")).length;
const sum = (a: number[]) => a.reduce((n, v) => n + v, 0);

/** Every book of the drop: matter, the signal of alarm, and the protein. */
function balanced(w: World, note: string) {
  const c = conservation(w);
  for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(c[key].residual) < 1e-9, `${note} ${key} ${c[key].residual}`);
  const b = w.blood!;
  assert.ok(Math.abs(b.books.cytokineMadeC - b.books.cytokineDecayedC - cytokineTotal(b)) < 1e-12, `${note} signal`);
  const t = b.traits;
  if (t) assert.ok(Math.abs(t.books.madeC - t.books.decayedC - t.books.washedC - proteinTotal(t)) < 1e-12, `${note} protein`);
  for (const [id, r] of Object.entries(w.chemicals.lazy!.reagentResiduals(w.geometry.volumeUl))) assert.ok(Math.abs(r) < 1e-12, `${note} ${id} ${r}`);
}

/** Saves the drop in the middle and runs both on: the save is an exact resume point. */
function resumes(w: World, seconds: number) {
  const raw = JSON.stringify(capture(w));
  const twin = new World(1);
  assert.equal(applyCapture(twin, raw), true);
  assert.equal(JSON.stringify(capture(twin)), raw);
  run(w, seconds);
  run(twin, seconds);
  assert.equal(JSON.stringify(capture(twin)), JSON.stringify(capture(w)));
}

/** Touches of a procedure or a drug all over the middle of the drop. */
function sweep(w: World, id: "filter" | "ultrasound" | "chemo" | "cooler") {
  for (const [dx, dy] of [[0, 0], [110, 0], [-110, 0], [0, 110], [0, -110], [80, 80], [-80, -80], [80, -80], [-80, 80]] as const) w.treat(id, CX + dx, CY + dy, false);
}

/** A carrier with a crowd of blasts that turn the plasma sour. */
function sour(seed = 3, seconds = 70) {
  const w = healthy(seed, { sickle: true });
  w.treat("blasts", CX, CY, false);
  run(w, seconds);
  return w;
}

describe("A073: the sickle trait", () => {
  it("leaves the red cells round in a healthy drop", () => {
    for (const seed of [3, 11]) {
      const w = run(healthy(seed, { sickle: true }), 60);
      assert.equal(w.blood!.traits!.books.bent, 0, `${seed}`);
    }
  });

  it("bends them where the oxygen runs short, and lets them straighten again", () => {
    const w = run(healthy(3, { sickle: true }), 5);
    const level = w.chemicals.oxygen.mean();
    w.chemicals.oxygen.scaleToMean(0.2);
    w.step(DT);
    assert.equal(w.blood!.traits!.sickled.size, red(w));
    w.chemicals.oxygen.scaleToMean(level);
    w.step(DT);
    assert.equal(w.blood!.traits!.sickled.size, 0);
  });

  it("bends them in acid plasma", () => {
    const w = sour();
    assert.ok(w.chemicals.pHMean() < SICKLE.back, `pH ${w.chemicals.pHMean()}`);
    assert.ok(w.chemicals.oxygen.mean() > SICKLE.lowBack, "it is the acid and not the oxygen");
    assert.ok(w.blood!.traits!.sickled.size > 10, `bent ${w.blood!.traits!.sickled.size}`);
    // and no drop without the trait bends anything
    const plain = healthy(3);
    plain.treat("blasts", CX, CY, false);
    run(plain, 70);
    assert.equal(plain.blood!.traits, undefined);
  });

  it("slows the parasite of malaria inside the bent cell", () => {
    const grown = (traits: TraitChoice) => {
      const w = healthy(3, traits);
      w.treat("malaria", CX, CY, false);
      const b = w.blood!;
      for (let i = 0; i < 300 && b.disease.parasites.size === 0; i++) w.step(DT);
      const [id, p] = [...b.disease.parasites][0]!;
      const [stage, from] = [p.stage, p.t];
      // a short while: a longer one would take a usual parasite into its next stage, where its count starts again
      run(w, 1);
      const now = b.disease.parasites.get(id)!;
      assert.equal(now.stage, stage);
      return now.t - from;
    };
    const usual = grown({});
    const bent = grown({ sickle: true });
    assert.ok(usual > 0 && bent < usual * 0.6, `usual ${usual} bent ${bent}`);
  });

  it("holds the loss of red cells to malaria back", () => {
    const left = (traits: TraitChoice) =>
      sum(
        [3, 11, 19].map((seed) => {
          const w = healthy(seed, traits);
          w.treat("malaria", CX, CY, false);
          run(w, 100);
          balanced(w, `malaria ${seed}`);
          return red(w);
        }),
      );
    const usual = left({});
    const carrier = left({ sickle: true });
    assert.ok(carrier > usual + 10, `usual ${usual} carrier ${carrier}`);
  });

  it("pays for it with a microclot, under its ceilings", () => {
    const w = sour();
    const b = w.blood!;
    const t = b.traits!;
    assert.ok(t.links.length > 3, `links ${t.links.length}`);
    assert.ok(t.links.length <= SICKLE.links);
    const holds = new Map<number, number>();
    for (const link of t.links) for (const id of link) holds.set(id, (holds.get(id) ?? 0) + 1);
    assert.ok(Math.max(...holds.values()) <= SICKLE.perCell);
    const [caught] = t.links[0]!;
    assert.equal(caughtCell(b, caught), true);
    assert.equal(carryShare(b, caught), SICKLE.carry);
    balanced(w, "microclot");
  });

  it("lets ultrasound break the microclot", () => {
    const w = sour();
    const before = w.blood!.traits!.links.length;
    sweep(w, "ultrasound");
    // the strokes do not reach every corner of the drop, so some links stay
    assert.ok(w.blood!.traits!.links.length < before * 0.7, `${before} -> ${w.blood!.traits!.links.length}`);
  });
});

describe("A074: thick blood", () => {
  it("brings the plasma cells, whose protein slows every cell", () => {
    const w = healthy(3, { thick: true });
    assert.equal(countForm(w, "plasmocyte"), THICK.cells);
    assert.equal(plasmaPace(w.blood!), 1);
    run(w, 90);
    assert.ok(plasmaPace(w.blood!) < 0.6, `pace ${plasmaPace(w.blood!)}`);
    assert.ok(plasmaPace(w.blood!) >= THICK.floor);
    balanced(w, "thick");
  });

  it("makes the white cells cover less ground", () => {
    const path = (traits: TraitChoice) => {
      const w = run(healthy(3, traits), 90);
      let total = 0;
      let n = 0;
      let last = new Map<number, [number, number]>();
      run(w, 20, () => {
        const now = new Map<number, [number, number]>();
        for (const o of w.orgs) if (!o.dead && (o.form === "neutrophil" || o.form === "macrophage")) now.set(o.id, [o.x, o.y]);
        for (const [id, [x, y]] of now) {
          const was = last.get(id);
          if (!was) continue;
          total += Math.hypot(x - was[0], y - was[1]);
          n++;
        }
        last = now;
      });
      return total / n;
    };
    const thin = path({});
    const thick = path({ thick: true });
    assert.ok(thick < thin * 0.75, `thin ${thin} thick ${thick}`);
  });

  it("is thinned by the blood filter, and the books stay closed", () => {
    const w = run(healthy(3, { thick: true }), 90);
    const before = proteinTotal(w.blood!.traits);
    sweep(w, "filter");
    run(w, 4);
    const after = proteinTotal(w.blood!.traits);
    assert.ok(after < before * 0.5, `${before} -> ${after}`);
    assert.ok(w.blood!.traits!.books.washedC > 0);
    balanced(w, "filtered");
  });

  it("stays thin once the plasma cells are struck down and the filter has washed it", () => {
    const w = run(healthy(3, { thick: true }), 60);
    for (let i = 0; i < 60 && countForm(w, "plasmocyte") > 0; i++) {
      sweep(w, "chemo");
      run(w, 2);
    }
    assert.equal(countForm(w, "plasmocyte"), 0);
    sweep(w, "filter");
    run(w, 40);
    assert.ok(plasmaPace(w.blood!) > 0.9, `pace ${plasmaPace(w.blood!)}`);
    balanced(w, "cured");
  });

  it("is hunted by the trained guards too", () => {
    const w = run(healthy(3, { thick: true }), 20);
    assert.equal(w.treat("cart", CX, CY, false), true);
    run(w, 80);
    assert.ok(countForm(w, "plasmocyte") < THICK.cells, `left ${countForm(w, "plasmocyte")}`);
    balanced(w, "cart");
  });
});

describe("A075: weak immunity", () => {
  it("starts a drop with half the guards and all the red cells", () => {
    const usual = healthy(3);
    const weak = healthy(3, { weak: true });
    assert.equal(guards(usual), 16);
    assert.equal(guards(weak), 8);
    assert.equal(red(weak), red(usual));
    balanced(run(weak, 20), "weak");
  });

  it("lets the germs grow further", () => {
    const germs = (traits: TraitChoice) =>
      sum(
        [3, 11, 19].map((seed) => {
          const w = run(healthy(seed, traits), 45);
          w.treat("sepsis", CX, CY, false);
          run(w, 30);
          return countForm(w, "bacterium");
        }),
      );
    const usual = germs({});
    const weak = germs({ weak: true });
    assert.ok(weak > usual * 1.3, `usual ${usual} weak ${weak}`);
  });
});

describe("A076: an over-eager immunity", () => {
  const SEEDS = [3, 11, 19];
  const trial = (seed: number, traits: TraitChoice) => {
    const w = run(healthy(seed, traits), 10);
    w.treat("sepsis", CX, CY, false);
    let early = 0;
    let t = 0;
    run(w, 90, () => {
      if ((t += DT) < 15) early += (cytokineTotal(w.blood!) / STORM_THRESHOLD) * DT;
    });
    balanced(w, `strong ${seed}`);
    return { germs: countForm(w, "bacterium"), early, failures: w.blood!.traits?.books.failures ?? 0 };
  };
  const usual = SEEDS.map((s) => trial(s, {}));
  const strong = SEEDS.map((s) => trial(s, { strong: true }));

  it("clears the germs better", () => {
    assert.ok(sum(strong.map((t) => t.germs)) < sum(usual.map((t) => t.germs)) * 0.5, `usual ${usual.map((t) => t.germs)} strong ${strong.map((t) => t.germs)}`);
  });

  it("raises the alarm faster", () => {
    assert.ok(sum(strong.map((t) => t.early)) > sum(usual.map((t) => t.early)) * 1.3, `usual ${usual.map((t) => t.early)} strong ${strong.map((t) => t.early)}`);
  });

  it("sometimes turns on its own cells, which a usual defence never does here", () => {
    assert.ok(sum(strong.map((t) => t.failures)) > 0, `failures ${strong.map((t) => t.failures)}`);
    assert.equal(sum(usual.map((t) => t.failures)), 0);
  });
});

describe("B4: nothing changes while every trait is off", () => {
  it("draws not one random number more and keeps nothing", () => {
    // the state of the generator after 300 steps, the same numbers as before stages B3 and B4
    const a = healthy(3, {});
    run(a, 30);
    assert.equal(a.rng.state, 1536500349);
    const b = healthy(5, { sickle: false, thick: false });
    b.treat("sepsis", CX, CY, false);
    b.treat("steroid", CX, CY, false);
    b.treat("antibiotic", CX + 30, CY, false);
    run(b, 30);
    assert.equal(b.rng.state, 873634052);
    for (const w of [a, b]) {
      assert.equal(w.blood!.traits, undefined);
      assert.equal(JSON.stringify(capture(w)).includes('"traits"'), false);
      assert.equal(JSON.stringify(capture(w)).includes("plasmocyte"), false);
    }
  });

  it("keeps the eight illnesses of the duty cases and adds one form of cell", () => {
    assert.equal(DISEASE_IDS.length, 8);
    assert.ok(BLOOD_FORMS.includes("plasmocyte"));
    assert.equal(isBloodForm("plasmocyte"), true);
    assert.ok(BLOOD_WEIGHT.plasmocyte > 0 && BLOOD_LIFESPAN.plasmocyte > 0);
  });
});

describe("B4: saves", () => {
  it("resumes exactly without traits, with each of them and with all at once", () => {
    for (const traits of [{}, { sickle: true }, { thick: true }, { weak: true }, { strong: true }, { sickle: true, thick: true, strong: true }] as TraitChoice[]) {
      const w = healthy(3, traits);
      w.treat("blasts", CX, CY, false);
      w.treat("sepsis", CX + 60, CY, false);
      run(w, 40);
      resumes(w, 15);
      balanced(w, JSON.stringify(traits));
    }
  });

  it("writes the traits only when one is on, and old saves load", () => {
    const w = healthy(3, { thick: true });
    run(w, 3);
    assert.equal(JSON.stringify(capture(w)).includes('"traits"'), true);
    assert.equal(JSON.stringify(capture(run(healthy(3), 3))).includes('"traits"'), false);
    const old = readFileSync(new URL("../fixtures/save-v4-seed7-200.json", import.meta.url), "utf8");
    assert.equal(applyCapture(new World(1), old), true);
  });
});

describe("B4: the registry", () => {
  it("holds A073 to A076 without a false claim", () => {
    for (const id of ["A073", "A074", "A075", "A076"]) {
      const a = ASSUMPTIONS.find((x) => x.id === id);
      assert.ok(a, id);
      assert.equal(falseClaim(a.description), null);
      assert.ok(a.approximation);
    }
  });
});
