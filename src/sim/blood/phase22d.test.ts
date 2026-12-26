import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ASSUMPTIONS, falseClaim } from "../validate/registry.ts";
import { World } from "../world.ts";
import { applyCapture, capture } from "../world/persistence.ts";
import { conservation } from "../world/views.ts";
import { addLymph } from "./adaptive.ts";
import { addBloodCell, countForm, cytokineTotal, enableBlood, packBlood } from "./blood.ts";
import { STORM_THRESHOLD, type TreatLevel } from "./disease.ts";
import { chemoTotal, countBlasts, giveChemo, killerPh, seedBlasts, setCarT, supplyBrake } from "./leukemia.ts";

function plasma(blasts = 6, stem = 2, seed = 7) {
  const w = new World(seed);
  enableBlood(w);
  for (let i = 0; i < 12; i++) addBloodCell(w, "erythrocyte");
  for (let i = 0; i < 3; i++) addBloodCell(w, "macrophage");
  for (const form of ["helper", "killer", "bcell"] as const) for (let i = 0; i < 4; i++) addLymph(w, form);
  if (blasts > 0) seedBlasts(w, blasts, stem);
  w.markBooks();
  return w;
}

function run(w: World, seconds: number, each?: () => void) {
  for (let i = 0; i < seconds * 10; i++) {
    w.step(0.1);
    each?.();
  }
  return w;
}

function chemo(level: TreatLevel, seconds: number, blasts = 6, stem = 2, seed = 7) {
  const w = plasma(blasts, stem, seed);
  giveChemo(w, level);
  return run(w, seconds);
}

const leuk = (w: World) => w.blood!.leukemia;

function assertBalanced(w: World) {
  const c = conservation(w);
  for (const [k, r] of Object.entries({ C: c.carbon, N: c.nitrogen, P: c.phosphorus, O: c.oxygen })) assert.ok(Math.abs(r.residual) < 1e-9, `${k} ${r.residual}`);
  const { books } = leuk(w);
  assert.ok(Math.abs(books.chemoIn - books.chemoDecayed - chemoTotal(leuk(w))) < 1e-12);
  if (w.chemicals.lazy) assert.ok(Math.abs(w.chemicals.lazy.reagentResiduals(w.geometry.volumeUl).acid ?? 0) < 1e-12);
}

describe("Phase 22D: blasts", () => {
  it("blasts divide without a brake but never pass birthCap", () => {
    const w = run(plasma(), 150);
    assert.ok(countBlasts(w) > 5 * 6);
    assertBalanced(w);
    const tight = plasma();
    tight.birthCap = tight.living() + 5;
    run(tight, 100, () => assert.ok(tight.living() <= tight.birthCap));
    assert.ok(leuk(tight).books.born >= 5);
  });

  it("a blast ferments although oxygen is there, and the acid lowers the pH", () => {
    const w = run(plasma(), 250);
    const control = run(plasma(0), 250);
    assert.ok(w.chemicals.oxygen.mean() > 0.05);
    assert.ok(leuk(w).books.acidMade > 0);
    // Phase 23 (rule 8a): the mean of 6 drops instead of one, the same margin of 0.03
    const drops = [7, 1, 2, 3, 4, 5];
    const fall = drops.map((seed) => run(plasma(0, 2, seed), 250).chemicals.pHMean() - run(plasma(6, 2, seed), 250).chemicals.pHMean());
    assert.ok(w.chemicals.pHMean() < control.chemicals.pHMean() && fall.every((x) => x > 0));
    assert.ok(fall.reduce((s, x) => s + x, 0) / drops.length > 0.03, `${fall}`);
    assert.equal(killerPh(7.4), 1);
    assert.ok(killerPh(7.2) < 0.8 && killerPh(7.2) > killerPh(7));
  });

  it("the marker is lost rarely, only at division, and the traits stay in 0..1", () => {
    const w = plasma(24, 0);
    run(w, 120);
    const { books, blasts } = leuk(w);
    assert.ok(books.escaped > 0 && books.escaped < 0.15 * books.born, `${books.escaped} of ${books.born}`);
    for (const b of blasts.values()) assert.ok(b.marker >= 0 && b.marker <= 1 && b.shield >= 0 && b.shield <= 1);
  });

  it("phagocytes do not take a blast for a foreign cell", () => {
    const w = run(plasma(), 60);
    assert.equal(w.blood!.books.engulfed, 0);
  });
});

describe("Phase 22D: chemotherapy", () => {
  it("a weak dose leaves the stem blasts, and the population grows back from them", () => {
    const w = plasma();
    giveChemo(w, 1);
    run(w, 60);
    assert.equal(countBlasts(w, false), 0, "the fast blasts are gone");
    assert.equal(countBlasts(w, true), 2);
    assert.ok(w.orgs.filter((o) => !o.dead && o.form === "blast").every((o) => o.physio === "persister"));
    run(w, 340);
    assert.ok(leuk(w).books.woken > 0);
    assert.ok(countBlasts(w) > 12, `relapse ${countBlasts(w)}`);
    assertBalanced(w);
  });

  it("a strong dose leaves no blast to grow back", () => {
    const w = chemo(3, 400);
    assert.equal(countBlasts(w), 0);
    assert.equal(leuk(w).books.chemoDeaths, 6);
    assertBalanced(w);
  });

  it("healthy cells that divide fast suffer too: activated lymphocytes die, resting ones live", () => {
    const after = (state: "activated" | "resting") => {
      const w = plasma(0);
      giveChemo(w, 3);
      const a = w.blood!.adaptive;
      run(w, 40, () => {
        for (const v of a.lymph.values()) {
          v.state = state;
          v.clock = 0;
        }
      });
      return { left: countForm(w, "helper") + countForm(w, "killer") + countForm(w, "bcell"), hit: leuk(w).books.bystanders };
    };
    const active = after("activated");
    assert.equal(active.left, 0);
    assert.equal(active.hit, 12);
    assert.deepEqual(after("resting"), { left: 12, hit: 0 });
  });

  it("the drug holds back the supply of neutrophils and lets go as it decays", () => {
    const w = plasma(0);
    assert.equal(supplyBrake(leuk(w)), 1);
    giveChemo(w, 3);
    const early = supplyBrake(leuk(w));
    run(w, 200);
    assert.ok(early < 0.2);
    assert.ok(supplyBrake(leuk(w)) > early);
  });
});

describe("Phase 22D: CAR-T / BiTE", () => {
  it("lyses blasts by the marker and raises the cytokines above the storm threshold", () => {
    const w = plasma(24, 2);
    setCarT(w, 3);
    let peak = 0;
    run(w, 100, () => (peak = Math.max(peak, cytokineTotal(w.blood!))));
    const control = run(plasma(24, 2), 100);
    assert.ok(leuk(w).books.lysed > 0);
    assert.ok(countBlasts(w) < countBlasts(control));
    assert.ok(peak > STORM_THRESHOLD);
    assert.equal(cytokineTotal(control.blood!), 0);
    assertBalanced(w);
  });

  it("without the marker no blast is lysed, and a full shield stops the killer", () => {
    for (const trait of [{ marker: 0 }, { shield: 1 }]) {
      const w = plasma(24, 0);
      setCarT(w, 3);
      for (const b of leuk(w).blasts.values()) Object.assign(b, trait);
      run(w, 60);
      assert.equal(leuk(w).books.lysed, 0);
      assert.ok(countBlasts(w) > 24);
    }
  });

  it("antigen escape: the treatment raises the share of blasts without a marker", () => {
    const share = (level: TreatLevel) => {
      const w = plasma(24, 0);
      let i = 0;
      for (const b of leuk(w).blasts.values()) if (i++ % 4 === 0) b.marker = 0;
      setCarT(w, level);
      run(w, 100);
      const all = [...leuk(w).blasts.values()];
      return all.filter((b) => b.marker === 0).length / all.length;
    };
    assert.ok(share(3) > share(0) + 0.1);
  });
});

describe("Phase 22D: save and records", () => {
  it("a plasma world without leukaemia saves no leukemia key", () => {
    assert.equal("leukemia" in packBlood(plasma(0).blood!), false);
  });

  it("a save in the middle of the treatment resumes exactly", () => {
    const a = plasma(12, 2);
    giveChemo(a, 1);
    setCarT(a, 2);
    run(a, 20);
    const b = new World(1);
    applyCapture(b, JSON.stringify(capture(a)));
    assert.ok(countBlasts(b) > 0 && chemoTotal(leuk(b)) > 0);
    run(a, 150);
    run(b, 150);
    assert.equal(JSON.stringify(capture(b)), JSON.stringify(capture(a)));
    assertBalanced(a);
  });

  it("plasma does not nitrify: the ammonium is not lost to a pond process", () => {
    const w = plasma(0);
    const before = w.chemicals.nitrate.mean();
    run(w, 60);
    assert.ok(w.chemicals.nitrate.mean() <= before + 1e-12);
  });

  it("A048–A051 are registered with the treatment note and no banned claim", () => {
    for (const id of ["A048", "A049", "A050", "A051"]) {
      const a = ASSUMPTIONS.find((x) => x.id === id);
      assert.ok(a, id);
      assert.equal(falseClaim(`${a.description} ${a.approximation}`), null);
    }
    for (const id of ["A050", "A051"]) assert.match(ASSUMPTIONS.find((x) => x.id === id)!.description, /учебная модель, не медицинский совет/);
    assert.match(ASSUMPTIONS.find((x) => x.id === "A048")!.description, /костном мозге/);
  });
});
