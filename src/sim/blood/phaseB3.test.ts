/**
 * Stage B3: allergy (A071 mast cells, pollen and the cloud of histamine, A072 the antihistamine against the calming drug).
 * Everything exists only after the pollen of the clinic has been used, so the scenarios and their fingerprints stay
 * (blood-golden.test.ts) and a drop without pollen draws not one random number more than before.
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
import { HIS, HISTAMINE_N, histamineTotal } from "./allergy.ts";
import { addBloodCell, BLOOD_LIFESPAN, BLOOD_WEIGHT, countForm, cytokineTotal, enableBlood } from "./blood.ts";
import { ALLERGY_IDS, DISEASE_IDS, DRUG_IDS, stormOf } from "./clinic.ts";
import { STORM_THRESHOLD } from "./profile.ts";

const DT = 0.1;
/** The healthy mix of the mode. */
function healthy(seed = 3): World {
  const w = new World(seed);
  enableBlood(w);
  for (let i = 0; i < 40; i++) addBloodCell(w, "erythrocyte");
  for (let i = 0; i < 3; i++) addBloodCell(w, "macrophage");
  for (let i = 0; i < 4; i++) addBloodCell(w, "neutrophil");
  for (const form of ["helper", "killer", "bcell"] as const) for (let i = 0; i < 3; i++) addLymph(w, form);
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
/** Two touches of pollen in the middle of the drop. */
function dust(w: World) {
  assert.equal(w.treat("pollen", CX, CY, false), true);
  assert.equal(w.treat("pollen", CX + 30, CY, false), true);
}
const avg = (a: number[]) => a.reduce((n, v) => n + v, 0) / a.length;

/** Every book of the drop: matter, the signal of alarm, and the histamine. */
function balanced(w: World, note: string) {
  const c = conservation(w);
  for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(c[key].residual) < 1e-9, `${note} ${key} ${c[key].residual}`);
  const b = w.blood!;
  assert.ok(Math.abs(b.books.cytokineMadeC - b.books.cytokineDecayedC - cytokineTotal(b)) < 1e-12, `${note} signal`);
  if (b.allergy) assert.ok(Math.abs(b.allergy.books.madeC - b.allergy.books.decayedC - histamineTotal(b.allergy)) < 1e-12, `${note} histamine`);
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

/** A drop of the given seed, dusted, with the drug at once; what the plasma did in `seconds`. */
function trial(seed: number, drug: "antihistamine" | "steroid" | null, seconds = 60, virus = false) {
  const w = healthy(seed);
  run(w, 10);
  const before = red(w);
  if (virus) w.treat("spyVirus", CX, CY, false);
  dust(w);
  if (drug) w.treat(drug, CX, CY, false);
  let storm = 0;
  let peak = 0;
  let total = 0;
  run(w, seconds, () => {
    const s = cytokineTotal(w.blood!) / STORM_THRESHOLD;
    storm += s * DT;
    peak = Math.max(peak, s);
    total = Math.max(total, histamineTotal(w.blood!.allergy));
  });
  return { w, storm, peak, histamine: total, lost: before - red(w), infected: w.blood!.adaptive.infected.size };
}

describe("A071: the mast cell is a cell of the plasma", () => {
  it("is a blood form with a weight and a lifespan, and is never one of the scenarios", () => {
    assert.ok(BLOOD_FORMS.includes("mast"));
    assert.equal(isBloodForm("mast"), true);
    assert.ok(BLOOD_WEIGHT.mast > 0 && BLOOD_LIFESPAN.mast > 0);
    assert.equal(countForm(healthy(), "mast"), 0);
  });

  it("keeps the old lists: the cases of the duty doctor still follow the same eight illnesses", () => {
    assert.equal(DISEASE_IDS.length, 8);
    assert.deepEqual([...DISEASE_IDS].slice(0, 2), ["sepsis", "malaria"]);
    assert.deepEqual([...ALLERGY_IDS], ["pollen"]);
    assert.equal(DRUG_IDS[DRUG_IDS.length - 1], "antihistamine");
  });

  it("draws not one random number more in a drop without pollen", () => {
    // the state of the generator after 300 steps, taken from the drop before stage B3 existed
    const a = healthy(3);
    run(a, 30);
    assert.equal(a.rng.state, 1536500349);
    const b = healthy(5);
    b.treat("sepsis", CX, CY, false);
    b.treat("steroid", CX, CY, false);
    b.treat("antibiotic", CX + 30, CY, false);
    run(b, 30);
    assert.equal(b.rng.state, 873634052);
    for (const w of [a, b]) {
      assert.equal(w.blood!.allergy, undefined);
      assert.equal(JSON.stringify(capture(w)).includes("allergy"), false);
    }
  });
});

describe("A071: pollen wakes the mast cells", () => {
  it("brings the mast cells of the tissue once, and a few grains with every touch", () => {
    const w = healthy();
    dust(w);
    assert.equal(countForm(w, "mast"), HIS.mast);
    const a = w.blood!.allergy!;
    assert.ok(a.pollen.length > 0 && a.pollen.length <= HIS.most);
    // more touches never plant more cells and never pass the ceiling of grains
    for (let i = 0; i < 20; i++) w.treat("pollen", CX + i, CY, i > 0);
    assert.equal(countForm(w, "mast"), HIS.mast);
    assert.ok(a.pollen.length <= HIS.most);
    balanced(w, "arrival");
  });

  it("makes a cloud of histamine, calls the guards and rouses the alarm", () => {
    const w = healthy();
    dust(w);
    let peak = 0;
    let storm = 0;
    run(w, 30, () => {
      peak = Math.max(peak, histamineTotal(w.blood!.allergy));
      storm = Math.max(storm, stormOf(w.blood!));
    });
    const a = w.blood!.allergy!;
    assert.ok(a.books.bursts >= 1 && a.books.bursts <= HIS.mast * 2, `bursts ${a.books.bursts}`);
    assert.ok(peak > HIS.ref, `cloud ${peak}`);
    assert.ok(storm > 0.2, `storm ${storm}`);
  });

  it("closes the books of matter and of histamine through the burst and the decay", () => {
    for (const seed of [3, 11]) {
      const w = healthy(seed);
      run(w, 5);
      dust(w);
      for (const at of [2, 8, 20, 60]) {
        run(w, at === 2 ? 2 : at - (at === 8 ? 2 : at === 20 ? 8 : 20));
        balanced(w, `${seed} at ${at} s`);
      }
      // the cloud goes back into the solution as it decays
      run(w, 90);
      balanced(w, `${seed} at the end`);
      assert.ok(histamineTotal(w.blood!.allergy) < 1e-6 * w.blood!.allergy!.books.madeC + 1e-12, "the cloud is gone");
      assert.ok(w.blood!.allergy!.books.decayedC > 0.9 * w.blood!.allergy!.books.madeC);
    }
  });

  it("gives the carbon and the nitrogen of the cloud from the reserve of the cell, in the ratio of the molecule", () => {
    const w = healthy();
    dust(w);
    const cells = w.orgs.filter((o) => o.form === "mast");
    const had = cells.reduce((n, o) => n + o.reduced, 0);
    const hadN = cells.reduce((n, o) => n + o.reducedN, 0);
    const a = w.blood!.allergy!;
    // the very step of the first burst, before the cell has filled its granules again
    for (let i = 0; i < 100 && a.books.bursts === 0; i++) w.step(DT);
    assert.equal(a.books.bursts, 1);
    const gave = a.books.madeC;
    assert.ok(gave > 0);
    const left = cells.reduce((n, o) => n + o.reduced, 0);
    const leftN = cells.reduce((n, o) => n + o.reducedN, 0);
    assert.ok(Math.abs(had - left - gave) < gave * 0.05, "the carbon came from the cells");
    assert.ok(Math.abs(hadN - leftN - gave * HISTAMINE_N) < gave * HISTAMINE_N * 0.1, "and the nitrogen with it");
  });

  it("lets a cell that has burst rest before it can burst again", () => {
    const w = healthy();
    dust(w);
    run(w, 6);
    const a = w.blood!.allergy!;
    const done = a.books.bursts;
    assert.ok(a.rest.size > 0 && a.rest.size === done);
    // new grains fall on resting cells only: nothing bursts until the rest is over
    w.treat("pollen", CX, CY, false);
    run(w, 3);
    assert.equal(a.books.bursts, done);
  });

  it("hurts the red cells that stand in the cloud", () => {
    const lost = [3, 11, 19, 23, 31].map((seed) => trial(seed, null).lost);
    assert.ok(avg(lost) >= 1, `red lost ${lost}`);
  });
});

describe("A072: the antihistamine, the calming drug and doing nothing", () => {
  const SEEDS = [3, 11, 19];
  it("the antihistamine quiets the storm and the red cells; the calming drug does less; nothing does most", () => {
    const none = SEEDS.map((s) => trial(s, null));
    const anti = SEEDS.map((s) => trial(s, "antihistamine"));
    const calm = SEEDS.map((s) => trial(s, "steroid"));
    const storm = (a: ReturnType<typeof trial>[]) => avg(a.map((t) => t.storm));
    assert.ok(storm(anti) < 0.15 * storm(none), `antihistamine ${storm(anti)} nothing ${storm(none)}`);
    assert.ok(storm(calm) <= storm(none), `steroid ${storm(calm)} nothing ${storm(none)}`);
    assert.ok(storm(anti) < storm(calm), `antihistamine ${storm(anti)} steroid ${storm(calm)}`);
    assert.ok(avg(anti.map((t) => t.lost)) <= avg(none.map((t) => t.lost)));
    for (const t of [...none, ...anti, ...calm]) balanced(t.w, "trial");
  });

  it("the antihistamine binds the cloud faster than it would fade", () => {
    const at = (drug: "antihistamine" | null) => {
      const w = healthy(11);
      run(w, 5);
      dust(w);
      if (drug) w.treat(drug, CX, CY, false);
      run(w, 5);
      return histamineTotal(w.blood!.allergy);
    };
    assert.ok(at("antihistamine") < 0.7 * at(null));
  });

  it("the antihistamine leaves the defence alone, the calming drug holds it down", () => {
    const w = healthy();
    dust(w);
    w.treat("antihistamine", CX, CY, false);
    run(w, 2);
    assert.equal(w.blood!.clinic!.now.blocked, true);
    assert.equal(w.blood!.clinic!.now.damped, false);
    const s = healthy();
    dust(s);
    s.treat("steroid", CX, CY, false);
    run(s, 2);
    assert.equal(s.blood!.clinic!.now.damped, true);
    assert.equal(s.blood!.clinic!.now.blocked, false);
  });

  it("the calming drug keeps its price against a hidden infection, the antihistamine does not", () => {
    // the same trial as the one of A065: a virus, then a drug every 6 s
    const virus = (w: World) => w.blood!.adaptive.particles.length + w.blood!.adaptive.infected.size;
    const left = (seed: number, drug: "antihistamine" | "steroid" | null, pollen: boolean) => {
      const w = healthy(seed);
      w.treat("spyVirus", CX, CY, false);
      run(w, 20);
      if (pollen) dust(w);
      let i = 0;
      run(w, 100, () => {
        if (drug && i++ % 60 === 0) w.treat(drug, CX, CY, false);
      });
      return virus(w);
    };
    for (const seed of [3, 11]) {
      // without pollen the antihistamine changes nothing at all, and the steroid still lets the virus grow (A065)
      const alone = left(seed, null, false);
      assert.equal(left(seed, "antihistamine", false), alone, `antihistamine ${seed}`);
      assert.ok(left(seed, "steroid", false) > alone * 1.3, `steroid ${seed}`);
      // with pollen the calming drug never does better against the virus than the antihistamine
      assert.ok(left(seed, "steroid", true) >= left(seed, "antihistamine", true), `with pollen ${seed}`);
    }
  });
});

describe("B3: saves", () => {
  it("resumes exactly, with the cloud of histamine in the middle of a burst and without any", () => {
    const quiet = healthy();
    run(quiet, 5);
    resumes(quiet, 15);
    const loud = healthy();
    run(loud, 5);
    dust(loud);
    run(loud, 3);
    assert.ok(histamineTotal(loud.blood!.allergy) > 0, "the cloud is there when the save is taken");
    assert.ok(loud.blood!.allergy!.pollen.length > 0 || loud.blood!.allergy!.rest.size > 0);
    resumes(loud, 25);
    balanced(loud, "resumed");
  });

  it("writes the allergy only when pollen was used, and an old save loads", () => {
    const w = healthy();
    run(w, 3);
    assert.equal(JSON.stringify(capture(w)).includes('"allergy"'), false);
    dust(w);
    assert.equal(JSON.stringify(capture(w)).includes('"allergy"'), true);
    const old = readFileSync(new URL("../fixtures/save-v4-seed7-200.json", import.meta.url), "utf8");
    assert.equal(applyCapture(new World(1), old), true);
  });
});

describe("B3: the registry", () => {
  it("holds A071 and A072 without a false claim", () => {
    for (const id of ["A071", "A072"]) {
      const a = ASSUMPTIONS.find((x) => x.id === id);
      assert.ok(a, id);
      assert.equal(falseClaim(a.description), null);
      assert.ok(a.approximation);
    }
    assert.ok(/адреналин/i.test(ASSUMPTIONS.find((x) => x.id === "A072")!.description), "says there is no adrenaline");
  });
});
