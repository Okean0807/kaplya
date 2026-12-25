import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ASSUMPTIONS, falseClaim, LIMITATIONS } from "../validate/registry.ts";
import { World } from "../world.ts";
import { applyCapture, capture } from "../world/persistence.ts";
import { conservation } from "../world/views.ts";
import { addBloodCell, countForm, cytokineTotal, enableBlood, packBlood, unpackBlood } from "./blood.ts";
import { infectBacteria, infectMalaria, oxygenFactor, parasitemia, setTreatment, stepParasites, STAGE_SECONDS, STORM_THRESHOLD, type TreatLevel } from "./disease.ts";

function plasma(red: number, mac: number, neu: number, seed = 7) {
  const w = new World(seed);
  enableBlood(w);
  for (let i = 0; i < red; i++) addBloodCell(w, "erythrocyte");
  for (let i = 0; i < mac; i++) addBloodCell(w, "macrophage");
  for (let i = 0; i < neu; i++) addBloodCell(w, "neutrophil");
  w.markBooks();
  return w;
}

function run(w: World, seconds: number) {
  for (let i = 0; i < seconds * 10; i++) w.step(0.1);
}

function sepsis(mac: number, neu: number, abx: TreatLevel, seconds: number) {
  const w = plasma(12, mac, neu);
  infectBacteria(w, 6);
  setTreatment(w, "antibiotic", abx);
  w.markBooks();
  run(w, seconds);
  return w;
}

function malaria(treat: TreatLevel, seconds: number) {
  const w = plasma(60, 2, 0);
  infectMalaria(w, 3);
  setTreatment(w, "antimalarial", treat);
  w.markBooks();
  run(w, seconds);
  return w;
}

function balanced(w: World) {
  const c = conservation(w);
  const r = [c.carbon.residual, c.nitrogen.residual, c.phosphorus.residual, c.oxygen.residual];
  return r.every((x) => Math.abs(x) < 1e-9) ? null : JSON.stringify(r);
}

describe("Phase 22B: sepsis", () => {
  it("bacteria with no defence and no drug multiply", () => {
    const w = sepsis(0, 0, 0, 150);
    assert.ok(countForm(w, "bacterium") >= 18);
    assert.ok(w.blood!.disease.books.bacteriaBorn > 0);
  });

  it("the antibiotic is bacteriostatic: a higher level never gives more bacteria, the strongest stops growth", () => {
    const counts = ([0, 1, 2, 3] as TreatLevel[]).map((l) => countForm(sepsis(0, 0, l, 150), "bacterium"));
    for (let i = 1; i < counts.length; i++) assert.ok(counts[i]! <= counts[i - 1]!, counts.join(","));
    assert.equal(counts[3], 6);
  });

  it("phagocytes plus a medium antibiotic leave fewer bacteria than phagocytes alone", () => {
    const alone = countForm(sepsis(3, 3, 0, 300), "bacterium");
    const both = countForm(sepsis(3, 3, 2, 300), "bacterium");
    assert.ok(both < alone, `${both} vs ${alone}`);
  });

  it("growth stopped by the drug spares the erythrocytes that the storm takes without it", () => {
    assert.ok(countForm(sepsis(3, 3, 2, 300), "erythrocyte") > countForm(sepsis(3, 3, 0, 300), "erythrocyte"));
  });

  it("the immune response raises cytokines, and the storm drains erythrocytes only above the threshold", () => {
    const sick = sepsis(3, 3, 0, 300);
    assert.ok(sick.blood!.books.cytokineMadeC > 0);
    assert.ok(sick.blood!.disease.books.stormDrain > 0);
    const calm = sepsis(0, 0, 0, 120);
    assert.equal(calm.blood!.disease.books.stormDrain, 0);
    assert.ok(cytokineTotal(calm.blood!) < STORM_THRESHOLD);
  });

  it("closed plasma with sepsis keeps C/N/P/O₂ below 1e-9", () => {
    assert.equal(balanced(sepsis(3, 3, 0, 300)), null);
    assert.equal(balanced(sepsis(0, 0, 0, 300)), null);
  });
});

describe("Phase 22B: malaria", () => {
  it("one infection passes ring, growth, division and a synchronous burst", () => {
    const w = plasma(60, 0, 0);
    infectMalaria(w, 3);
    w.markBooks();
    const stageOf = () => [...w.blood!.disease.parasites.values()].map((p) => p.stage);
    assert.deepEqual(stageOf(), [0, 0, 0]);
    run(w, STAGE_SECONDS[0] + 1);
    assert.deepEqual(stageOf(), [1, 1, 1]);
    run(w, STAGE_SECONDS[1]);
    assert.deepEqual(stageOf(), [2, 2, 2]);
    assert.equal(w.blood!.disease.books.bursts, 0);
    run(w, STAGE_SECONDS[2] + 2);
    assert.equal(w.blood!.disease.books.bursts, 3);
  });

  it("without treatment parasitemia grows, the erythrocytes fall, and the acid lowers the pH", () => {
    const control = plasma(60, 2, 0);
    run(control, 120);
    const w = malaria(0, 480);
    assert.ok(w.blood!.disease.books.infections > 3);
    assert.ok(countForm(w, "erythrocyte") < 60);
    assert.ok(w.blood!.disease.books.acidMade > 0);
    assert.ok(w.chemicals.pHMean() < control.chemicals.pHMean());
  });

  it("only erythrocytes are infected, and the bursts come in waves", () => {
    const w = plasma(60, 3, 3);
    infectMalaria(w, 3);
    w.markBooks();
    const cycle = STAGE_SECONDS[0] + STAGE_SECONDS[1] + STAGE_SECONDS[2];
    const perSecond: number[] = [];
    for (let t = 0; t < cycle * 3; t++) {
      const before = w.blood!.disease.books.bursts;
      run(w, 1);
      perSecond.push(w.blood!.disease.books.bursts - before);
      const red = new Set(w.orgs.filter((o) => o.form === "erythrocyte").map((o) => o.id));
      for (const id of w.blood!.disease.parasites.keys()) assert.ok(red.has(id));
    }
    const sum = (a: number, b: number) => perSecond.slice(a, b).reduce((x, y) => x + y, 0);
    assert.equal(sum(0, cycle - 2), 0);
    assert.equal(sum(cycle - 2, cycle + 3), 3);
    assert.equal(sum(cycle + 3, cycle * 2 - 2), 0, "quiet between the waves");
    assert.ok(sum(cycle * 2 - 2, cycle * 2 + 30) > 3, "the second wave is larger");
  });

  it("draws no random number when there is no parasite", () => {
    const w = plasma(6, 1, 1);
    const before = w.rng.state;
    stepParasites(w, w.blood!, 0.1);
    assert.equal(w.rng.state, before);
  });

  it("the acid of the parasites closes in the reagent book", () => {
    const w = malaria(0, 200);
    assert.ok(Math.abs(w.chemicals.lazy!.reagentResiduals(w.geometry.volumeUl).acid!) < 1e-12);
  });

  it("an infected erythrocyte carries less oxygen", () => {
    const w = plasma(10, 0, 0);
    infectMalaria(w, 1);
    const id = [...w.blood!.disease.parasites.keys()][0]!;
    const other = w.orgs.find((o) => o.form === "erythrocyte" && o.id !== id)!;
    assert.equal(oxygenFactor(w.blood!, other.id), 1);
    w.blood!.disease.parasites.get(id)!.stage = 2;
    assert.ok(oxygenFactor(w.blood!, id) < 0.5);
    w.blood!.disease.parasites.get(id)!.t = -60;
    run(w, 30);
    assert.ok(w.blood!.bound.get(id)! < 0.6 * w.blood!.bound.get(other.id)!);
  });

  it("the antimalarial level clears young parasites: strong ends at 0, none keeps them", () => {
    const strong = malaria(3, 200);
    assert.equal(parasitemia(strong), 0);
    assert.ok(strong.blood!.disease.books.cleared > 0);
    const none = malaria(0, 200);
    assert.ok(parasitemia(none) > 0);
  });

  it("closed plasma with malaria keeps C/N/P/O₂ below 1e-9", () => {
    assert.equal(balanced(malaria(0, 480)), null);
    assert.equal(balanced(malaria(2, 300)), null);
  });
});

describe("Phase 22B: save and records", () => {
  it("a plasma save without a disease key loads with the disease off", () => {
    const w = plasma(6, 1, 1);
    const pack = packBlood(w.blood!);
    assert.equal("disease" in pack, false);
    const back = unpackBlood(pack);
    assert.equal(back.disease.active, false);
  });

  it("a save in the middle of an infection resumes exactly", () => {
    const a = plasma(40, 2, 2);
    infectMalaria(a, 3);
    infectBacteria(a, 4);
    setTreatment(a, "antibiotic", 1);
    a.markBooks();
    run(a, 70);
    const raw = JSON.stringify(capture(a));
    const b = new World(1);
    applyCapture(b, raw);
    run(a, 30);
    run(b, 30);
    assert.equal(JSON.stringify(capture(b)), JSON.stringify(capture(a)));
  });

  it("A043–A046 and L009 exist, the treatment note is there, no banned claim", () => {
    for (const id of ["A043", "A044", "A045", "A046"]) {
      const a = ASSUMPTIONS.find((x) => x.id === id);
      assert.ok(a, id);
      assert.equal(falseClaim(`${a.description} ${a.approximation}`), null);
    }
    assert.match(ASSUMPTIONS.find((x) => x.id === "A044")!.description, /учебная модель, не медицинский совет/);
    assert.ok(LIMITATIONS.some((x) => x.id === "L009"));
  });
});
