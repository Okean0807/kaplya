import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ASSUMPTIONS, falseClaim } from "../validate/registry.ts";
import { World } from "../world.ts";
import { applyCapture, capture } from "../world/persistence.ts";
import { kill } from "../world/reproduction.ts";
import { conservation } from "../world/views.ts";
import { addLymph, ANTIBODY_HALF, antibodyTotal, countState, entryFactor, EXPANSION_CAP, helpFactor, phagocyteVigor, releaseVirus, silenced, type VirusKind } from "./adaptive.ts";
import { addBloodCell, countForm, cytokineTotal, enableBlood, packBlood } from "./blood.ts";
import { infectBacteria, setTreatment, STORM_THRESHOLD, type TreatLevel } from "./disease.ts";
import { ScalarField } from "../physics/diffusion.ts";
import { GRID_NZ } from "../chemistry/environment.ts";

type Mix = { red?: number; mac?: number; neu?: number; help?: number; kill?: number; bcell?: number; seed?: number };

function plasma({ red = 12, mac = 3, neu = 3, help = 5, kill = 4, bcell = 4, seed = 7 }: Mix = {}) {
  const w = new World(seed);
  enableBlood(w);
  for (let i = 0; i < red; i++) addBloodCell(w, "erythrocyte");
  for (let i = 0; i < mac; i++) addBloodCell(w, "macrophage");
  for (let i = 0; i < neu; i++) addBloodCell(w, "neutrophil");
  for (let i = 0; i < help; i++) addLymph(w, "helper");
  for (let i = 0; i < kill; i++) addLymph(w, "killer");
  for (let i = 0; i < bcell; i++) addLymph(w, "bcell");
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

function sepsis(count: number, abx: TreatLevel, seconds: number, mix?: Mix) {
  const w = plasma(mix);
  infectBacteria(w, count);
  setTreatment(w, "antibiotic", abx);
  w.markBooks();
  return run(w, seconds);
}

function virus(kind: VirusKind, count: number, seconds: number, mix?: Mix) {
  const w = plasma(mix);
  releaseVirus(w, kind, count);
  return run(w, seconds);
}

function assertBalanced(w: World) {
  const c = conservation(w);
  for (const [k, r] of Object.entries({ C: c.carbon, N: c.nitrogen, P: c.phosphorus, O: c.oxygen })) assert.ok(Math.abs(r.residual) < 1e-9, `${k} ${r.residual}`);
  const a = w.blood!.adaptive;
  assert.ok(Math.abs(a.books.antibodyMadeC - a.books.antibodyDecayedC - antibodyTotal(a)) < 1e-12);
}

const books = (w: World) => w.blood!.adaptive.books;

describe("Phase 22C: calibrated phagocytes", () => {
  it("with able helpers a small infection is cleared and every erythrocyte lives", () => {
    for (const seed of [7, 1, 2]) {
      const w = sepsis(6, 0, 60, { seed });
      assert.equal(countForm(w, "bacterium"), 0, `seed ${seed}`);
      assert.equal(countForm(w, "erythrocyte"), 12, `seed ${seed}`);
    }
  });

  it("a massive infection still wins without a drug, and a strong antibiotic turns it", () => {
    const alone = sepsis(120, 0, 240);
    const drug = sepsis(120, 3, 240);
    assert.ok(countForm(alone, "bacterium") > 100);
    assert.equal(countForm(alone, "erythrocyte"), 0);
    assert.ok(countForm(drug, "bacterium") < 0.2 * countForm(alone, "bacterium"));
    assertBalanced(alone);
  });

  it("the phagocytes lose their priming with the helpers", () => {
    const vigor = (help: number) => {
      const w = plasma({ help });
      return phagocyteVigor(w, w.blood!);
    };
    assert.equal(vigor(5), 1);
    assert.ok(vigor(1) > 0 && vigor(1) < 0.5);
    assert.equal(vigor(0), 0);
    const depleted = sepsis(6, 0, 150, { help: 0, kill: 0, bcell: 0 });
    assert.ok(countForm(depleted, "bacterium") > 6);
  });
});

describe("Phase 22C: adaptive answer", () => {
  it("lymphocytes rest without an antigen", () => {
    const w = run(plasma(), 60);
    assert.equal(books(w).activated, 0);
    assert.equal(countState(w, "helper", "resting"), 5);
    assert.equal(antibodyTotal(w.blood!.adaptive), 0);
  });

  it("activation, expansion under the caps, then memory after the antigen is gone", () => {
    const w = plasma();
    infectBacteria(w, 120);
    run(w, 150, () => {
      for (const f of ["helper", "killer", "bcell"] as const) assert.ok(countForm(w, f) <= EXPANSION_CAP);
      assert.ok(w.living() <= w.birthCap);
    });
    assert.ok(books(w).activated > 0);
    assert.ok(books(w).expanded > 0);
    assert.ok(books(w).antibodyMadeC > 0);
    const most = countForm(w, "helper") + countForm(w, "killer");
    for (const o of w.orgs) if (o.form === "bacterium" && !o.dead) kill(w, o, false, "starvation");
    run(w, 80);
    assert.ok(books(w).memory > 0);
    assert.ok(countForm(w, "helper") + countForm(w, "killer") < most, "the answer contracts");
  });

  it("a memory cell answers sooner than a resting one", () => {
    const w = plasma({ help: 6 });
    const helpers = w.orgs.filter((o) => o.form === "helper");
    const a = w.blood!.adaptive;
    for (const o of helpers.slice(0, 3)) a.lymph.get(o.id)!.state = "memory";
    infectBacteria(w, 120);
    const at = new Map<number, number>();
    run(w, 60, () => {
      for (const o of helpers) if (!at.has(o.id) && a.lymph.get(o.id)?.state === "activated") at.set(o.id, w.time);
    });
    const first = (list: typeof helpers) => Math.min(...list.map((o) => at.get(o.id) ?? Infinity));
    assert.ok(first(helpers.slice(0, 3)) < first(helpers.slice(3)));
  });

  it("antibody lowers the entry of particles; without the field the factor is exactly 1", () => {
    const entered = (level: number) => {
      const w = plasma();
      const b = w.blood!;
      if (level > 0) {
        b.adaptive.anti = new ScalarField(16, 16, GRID_NZ, level, 9);
        assert.ok(entryFactor(b, 0.5, 0.5, 0.5) < 0.05);
      } else assert.equal(entryFactor(b, 0.5, 0.5, 0.5), 1);
      releaseVirus(w, "helperVirus", 24);
      run(w, 20);
      return { inside: books(w).entered, blocked: books(w).blocked };
    };
    const open = entered(0);
    const shut = entered(ANTIBODY_HALF * 40);
    assert.ok(open.inside >= 3);
    assert.equal(open.blocked, 0);
    assert.ok(shut.inside < open.inside);
    assert.ok(shut.blocked > 0);
  });
});

describe("Phase 22C: helperVirus", () => {
  it("enters only cells with CD4: no helper, no infection", () => {
    const none = virus("helperVirus", 24, 60, { help: 0 });
    assert.equal(books(none).entered, 0);
    const w = plasma();
    releaseVirus(w, "helperVirus", 24);
    let seen = 0;
    run(w, 60, () => {
      for (const id of w.blood!.adaptive.infected.keys()) {
        const o = w.orgs.find((x) => x.id === id);
        if (o && !o.dead) assert.equal(o.form, "helper");
        seen++;
      }
    });
    assert.ok(seen > 0);
  });

  it("takes the helpers, and with them the help for killers and B cells", () => {
    const w = virus("helperVirus", 24, 300);
    assert.ok(books(w).budded > 0);
    assert.ok(helpFactor(w) < 0.5 * helpFactor(plasma()));
    assertBalanced(w);
  });

  it("a hidden infection is not seen by the killers and makes no particle", () => {
    const w = plasma({ help: 1, kill: 6, bcell: 0 });
    const host = w.orgs.find((o) => o.form === "helper")!;
    const a = w.blood!.adaptive;
    a.infected.set(host.id, { kind: "helperVirus", elapsed: 100, hidden: true, budded: 0 });
    for (let i = 0; i < 300; i++) {
      const inf = a.infected.get(host.id);
      if (inf) inf.hidden = true;
      w.step(0.1);
      if (inf) inf.hidden = true;
    }
    assert.equal(host.dead, false);
    assert.equal(books(w).lysed, 0);
  });
});

describe("Phase 22C: macrophageVirus", () => {
  it("kills macrophages only, delays the activation, and its bursts raise a storm", () => {
    const w = plasma({ mac: 6 });
    releaseVirus(w, "macrophageVirus", 9);
    let peak = 0;
    run(w, 60, () => {
      peak = Math.max(peak, cytokineTotal(w.blood!));
      for (const id of w.blood!.adaptive.infected.keys()) {
        const o = w.orgs.find((x) => x.id === id);
        if (o && !o.dead) assert.equal(o.form, "macrophage");
      }
    });
    assert.equal(books(w).activated, 0);
    // Phase 23 (rule 8a): the comparison with sepsis is made on 10 drops. Whether the alarm sounds within a minute is a matter of
    // chance: it did so in 6 drops of 10 before the soft contact and does so in 5 of 10 after it.
    let alarm = 0;
    let silent = 0;
    for (const seed of [7, 1, 2, 3, 4, 5, 6, 8, 9, 10]) {
      if (books(sepsis(60, 0, 60, { mac: 6, seed })).activated > 0) alarm++;
      const sick = plasma({ mac: 6, seed });
      releaseVirus(sick, "macrophageVirus", 9);
      if (books(run(sick, 60)).activated > 0) silent++;
    }
    assert.ok(alarm >= 4 && silent <= 2 && alarm >= 2 * silent, `activated in ${alarm} drops with bacteria, ${silent} with the virus`);
    assert.ok(countForm(w, "macrophage") <= 2);
    assert.ok(peak > 2 * STORM_THRESHOLD);
    assertBalanced(w);
  });

  it("an infected macrophage gives no alarm", () => {
    const made = (sick: boolean) => {
      const w = plasma({ mac: 1, neu: 0, red: 0 });
      const mac = w.orgs.find((o) => o.form === "macrophage")!;
      infectBacteria(w, 1);
      const bact = w.orgs.find((o) => o.form === "bacterium")!;
      bact.x = mac.x + 40;
      bact.y = mac.y;
      if (sick) w.blood!.adaptive.infected.set(mac.id, { kind: "macrophageVirus", elapsed: 0, hidden: false, budded: 0 });
      assert.equal(silenced(w.blood!, mac), sick);
      run(w, 1);
      return w.blood!.books.cytokineMadeC;
    };
    assert.ok(made(false) > 0);
    assert.equal(made(true), 0);
  });
});

describe("Phase 22C: save and records", () => {
  it("a plasma world without lymphocytes saves no adaptive key", () => {
    assert.equal("adaptive" in packBlood(plasma({ help: 0, kill: 0, bcell: 0 }).blood!), false);
  });

  it("a save in the middle of an answer resumes exactly", () => {
    const a = plasma({ mac: 5 });
    infectBacteria(a, 120);
    releaseVirus(a, "helperVirus", 24);
    releaseVirus(a, "macrophageVirus", 3);
    a.markBooks();
    run(a, 45);
    assert.ok(a.blood!.adaptive.anti && a.blood!.adaptive.infected.size > 0);
    const b = new World(1);
    applyCapture(b, JSON.stringify(capture(a)));
    run(a, 30);
    run(b, 30);
    assert.equal(JSON.stringify(capture(b)), JSON.stringify(capture(a)));
    assertBalanced(a);
  });

  it("A047 and A052–A055 are registered and use no banned claim", () => {
    for (const id of ["A047", "A052", "A053", "A054", "A055"]) {
      const a = ASSUMPTIONS.find((x) => x.id === id);
      assert.ok(a, id);
      assert.equal(falseClaim(`${a.description} ${a.approximation}`), null);
    }
  });
});
