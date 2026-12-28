import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { enableBlood } from "./blood/blood.ts";
import { ChemicalEnvironment } from "./chemistry/environment.ts";
import { DEGRADE_RATE, degradeShare, ENZYME_REACH, layerLight, LOW_OXYGEN, lowOxygenBoost } from "./chemistry/phase24.ts";
import { ASSUMPTIONS } from "./validate/registry.ts";
import { CX, CY, World } from "./world.ts";
import { ActivityBook } from "./world/activity.ts";
import { speciesByName } from "./world/species21.ts";

/** Phase 24: the drop gets its oxygen back, cleaners destroy the drug, and a view can read what each cell does. */
const DT = 1 / 20;
const LOW = 0.16;

type Setup = { algae?: number; cleaners?: number; rods?: number; light?: number; closed?: boolean; seed?: number };
function drop({ algae = 0, cleaners = 0, rods = 0, light = 1, closed = false, seed = 2 }: Setup = {}): World {
  const w = new World(seed);
  const sow = (id: string, n: number, far: number) => {
    for (let i = 0; i < n; i++) {
      const a = i * 2.399;
      const r = Math.sqrt((i + 0.5) / n) * far;
      w.sow(speciesByName(id)!, CX + Math.cos(a) * r, CY + Math.sin(a) * r);
    }
  };
  sow("spore", algae, 330);
  sow("cleaner", cleaners, 220);
  sow("scavenger", rods, 260);
  w.holdSky("light");
  w.lightPower = light;
  if (closed) {
    w.exchange = "closed";
    w.flux = { gasExchange: false, rainInput: 0, dustInput: 0, nutrientInput: 0, organismInput: 0 };
  }
  run(w, 1, light);
  return w;
}
function run(w: World, seconds: number, light = w.lightPower) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    w.lightPower = light;
    w.step(DT);
  }
}
const dose = (w: World, mean = 0.15) => w.chemicals.addSubstanceUniform("antibiotic", mean * w.geometry.volumeUl, w.geometry.volumeUl);
const drug = (w: World) => w.chemicals.anyField("antibiotic")!.mean();
const books = (w: World) => w.chemicals.lazy!.books;
const balanced = (w: World) => {
  const m = w.conservation();
  for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(m[key].residual) < 1e-9, `${key} ${m[key].residual}`);
  const lazy = w.lazyBalance();
  if (lazy) {
    assert.ok(Math.abs(lazy.antibiotic) < 1e-12, `drug ${lazy.antibiotic}`);
    assert.ok(Math.abs(lazy.copper) < 1e-12, `copper ${lazy.copper}`);
  }
};
const json = (w: World) => JSON.stringify(w.capture());

describe("phase 24: oxygen comes back", () => {
  it("the boost of photosynthesis is 1 at normal oxygen, 2.5 at none, and grows evenly between", () => {
    assert.equal(lowOxygenBoost(LOW_OXYGEN), 1);
    assert.equal(lowOxygenBoost(2), 1);
    assert.equal(lowOxygenBoost(0), 2.5);
    assert.equal(lowOxygenBoost(-1), 2.5);
    assert.ok(Math.abs(lowOxygenBoost(LOW_OXYGEN / 2) - 1.75) < 1e-12);
  });

  it("rain does not suffocate the drop: the new water brings the gases of the air", () => {
    const w = drop({ algae: 40, rods: 10, light: 1.2 });
    const before = w.chemicals.oxygen.mean();
    for (let i = 0; i < 3; i++) w.disturb("dilution");
    assert.ok(w.chemicals.oxygen.mean() > before * 0.6, `${before} -> ${w.chemicals.oxygen.mean()}`);
    assert.ok(w.chemicals.oxygen.mean() > LOW);
    run(w, 4);
    assert.ok(w.chemicals.oxygen.mean() > LOW);
    balanced(w);
  });

  it("algae lift the oxygen of a closed drop in the light and not in the dark", () => {
    const after = (light: number) => {
      const w = drop({ algae: 80, light, closed: true });
      w.disturb("oxygenCrash");
      const from = w.chemicals.oxygen.mean();
      run(w, 12);
      balanced(w);
      return { from, to: w.chemicals.oxygen.mean() };
    };
    const day = after(1.2);
    const night = after(0);
    assert.ok(day.from < LOW, `${day.from}`);
    assert.ok(day.to > LOW, `${day.from} -> ${day.to}`);
    assert.ok(night.to < LOW && night.to < day.to, `${night.from} -> ${night.to}`);
  });
});

describe("phase 24: the drop gets rid of the drug", () => {
  it("the enzyme is weaker with the distance and stops at its reach", () => {
    assert.ok(Math.abs(degradeShare(0.1) - (1 - Math.exp(-DEGRADE_RATE * 0.1))) < 1e-12);
    assert.ok(degradeShare(0.1, 1) < degradeShare(0.1) && degradeShare(0.1, 1) > 0);
    assert.equal(degradeShare(0.1, ENZYME_REACH ** 2 + 0.01), 0);
    assert.equal(degradeShare(0), 0);
  });

  it("cleaners destroy the drug, other bacteria do not, and the books close", () => {
    const withCleaners = drop({ cleaners: 16 });
    const without = drop({ rods: 16 });
    for (const w of [withCleaners, without]) {
      dose(w);
      run(w, 20);
      balanced(w);
    }
    assert.ok(books(withCleaners).antibioticDegraded > 0);
    assert.equal(books(without).antibioticDegraded, 0);
    assert.ok(drug(withCleaners) < drug(without) * 0.9, `${drug(withCleaners)} / ${drug(without)}`);
  });

  it("the remains of the drug feed nobody: only its own book grows", () => {
    const env = new ChemicalEnvironment();
    env.addSubstanceUniform("antibiotic", 1, 5);
    const doc = env.doc.mean();
    const gone = env.degradeDrug(0.5, 0.5, 0.2, 1, 5);
    assert.ok(gone > 0);
    assert.equal(env.lazy!.books.antibioticDegraded, gone);
    assert.equal(env.doc.mean(), doc);
    assert.ok(Math.abs(env.lazy!.drugResidual(5)) < 1e-12);
  });

  it("bright light and UV break the drug, the usual daylight adds nothing", () => {
    const at = (light: number) => {
      const w = drop({ light });
      dose(w);
      run(w, 10);
      return w;
    };
    const [day, bright] = [at(0.9), at(1.3)];
    assert.equal(books(day).antibioticPhotolysed, 0);
    assert.ok(books(bright).antibioticPhotolysed > 0);
    assert.ok(drug(bright) < drug(day));
    const before = drug(day);
    day.uvPulse(CX, CY, 200, 2);
    assert.ok(drug(day) < before);
    assert.ok(books(day).antibioticPhotolysed > 0);
    balanced(day);
    balanced(bright);
    assert.ok(layerLight(0, 6) < layerLight(5, 6) && layerLight(5, 6) === 1);
  });

  it("a cleaner lives a little poorer than the same bacterium without the enzyme", () => {
    const energy = (form: "cleaner" | undefined) => {
      const w = drop({ cleaners: 10 });
      // the same cells in both runs, only the enzyme is taken away
      if (!form) for (const o of w.orgs) delete o.form;
      for (const o of w.orgs) o.energy = 20;
      run(w, 1);
      return w.orgs.filter((o) => !o.dead).reduce((s, o) => s + o.energy, 0);
    };
    assert.ok(energy("cleaner") < energy(undefined));
  });
});

describe("phase 24: rain washes poisons out", () => {
  it("the dose does not come back when the drop shrinks to its size again", () => {
    const w = drop();
    dose(w);
    const before = drug(w);
    w.disturb("dilution");
    w.disturb("dilution");
    run(w, 30);
    assert.ok(books(w).antibioticOut > 0);
    assert.ok(drug(w) < before * 0.55, `${before} -> ${drug(w)}`);
    balanced(w);
  });

  it("free copper and peroxide leave, copper in slime and in EDTA stays", () => {
    const env = new ChemicalEnvironment();
    const v = 5;
    env.addSubstanceUniform("copper", 1, v);
    env.addSubstanceUniform("peroxide", 1, v);
    env.addSubstanceUniform("chelator", 0.3, v);
    env.eps.shiftMean(0.05);
    for (let i = 0; i < 40; i++) env.stepLazy(0.1, v);
    const lazy = env.lazy!;
    const held = () => [lazy.copperEps?.mean() ?? 0, lazy.copperChelate?.mean() ?? 0];
    const bound = held();
    const free = lazy.fields.copper!.mean();
    const peroxide = lazy.fields.peroxide!.mean();
    assert.ok(bound.every((x) => x > 0), `${bound}`);
    lazy.washOut(0.4, v);
    assert.deepEqual(held(), bound);
    assert.ok(Math.abs(lazy.fields.copper!.mean() - free * 0.6) < 1e-12);
    assert.ok(Math.abs(lazy.fields.peroxide!.mean() - peroxide * 0.6) < 1e-12);
    assert.ok(Math.abs(lazy.copperResidual(v, 0)) < 1e-12);
    assert.ok(Math.abs(lazy.reagentResiduals(v).peroxide) < 1e-12);
  });
});

describe("phase 24: saves", () => {
  it("a drop with cleaners and the drug goes on exactly from a save", () => {
    const a = drop({ algae: 20, cleaners: 10, rods: 10, light: 1.2 });
    dose(a);
    a.disturb("dilution");
    run(a, 3);
    const saved = json(a);
    const b = new World(77);
    assert.equal(b.applyCapture(saved), true);
    assert.equal(json(b), saved);
    assert.ok(b.orgs.some((o) => o.form === "cleaner"));
    run(a, 4, 1.2);
    run(b, 4, 1.2);
    assert.equal(json(b), json(a));
    balanced(b);
  });

  it("a save from before this phase opens with empty new books", () => {
    const w = drop({ rods: 6 });
    dose(w);
    run(w, 1);
    const old = JSON.parse(json(w)) as unknown;
    const strip = (v: unknown): void => {
      if (!v || typeof v !== "object") return;
      for (const key of ["antibioticDegraded", "antibioticPhotolysed", "antibioticOut", "peroxideOut"]) delete (v as Record<string, unknown>)[key];
      Object.values(v).forEach(strip);
    };
    strip(old);
    assert.ok(!JSON.stringify(old).includes("antibioticDegraded"));
    const back = new World(5);
    assert.equal(back.applyCapture(JSON.stringify(old)), true);
    assert.equal(books(back).antibioticDegraded, 0);
    assert.equal(books(back).antibioticOut, 0);
    run(back, 2);
    balanced(back);
  });
});

describe("phase 24: the record of what cells do is only read", () => {
  it("a drop with the record on is the same to the last bit, and the save does not hold it", () => {
    const setup = { algae: 20, cleaners: 8, rods: 8, light: 1.2 };
    const [plain, watched] = [drop(setup), drop(setup)];
    watched.activity = new ActivityBook();
    for (const w of [plain, watched]) {
      dose(w);
      run(w, 5);
    }
    assert.equal(json(watched), json(plain));
    assert.ok(!("activity" in (watched.capture() as object)));
  });

  it("it tells the truth: light work only in the light, cleaning only with the drug", () => {
    const w = drop({ algae: 10, cleaners: 6, light: 1.2 });
    w.activity = new ActivityBook();
    run(w, 1);
    const of = (form: string | null) => w.orgs.filter((o) => !o.dead && (form ? o.form === form : o.photo > 0.5)).map((o) => w.activity!.read(o.id)!);
    const given = () => of(null).reduce((sum, f) => sum + f.oxygen, 0) / of(null).length;
    const day = given();
    assert.ok(of(null).filter((f) => f.oxygen > 0 && f.carbon < 0).length >= 8, "algae give oxygen");
    assert.ok(of("cleaner").every((f) => f.drug === 0));
    dose(w);
    run(w, 0.5);
    assert.ok(of("cleaner").some((f) => f.drug > 0));
    assert.ok(of(null).every((f) => f.drug === 0));
    run(w, 1, 0);
    // the model leaves the algae a little of their light work at zero light; the view does not show it
    assert.ok(given() < day * 0.4, `${day} -> ${given()}`);
  });

  it("records of dead cells go back to the pool", () => {
    const w = drop({ algae: 10 });
    w.activity = new ActivityBook();
    run(w, 0.2);
    const gone = w.orgs[0]!;
    assert.ok(w.activity.read(gone.id));
    gone.dead = true;
    run(w, 0.2);
    assert.equal(w.activity.read(gone.id), undefined);
  });
});

describe("phase 24: borders", () => {
  it("plasma keeps its own rules: no boost, no gases from the rain", () => {
    const w = new World(3);
    enableBlood(w);
    let called = 0;
    const gas = w.chemicals.gasWithWater.bind(w.chemicals);
    w.chemicals.gasWithWater = (...a) => (called++, gas(...a));
    run(w, 1);
    assert.equal(called, 0);
  });

  it("every simplification is written down", () => {
    for (const id of ["A059", "A060", "A061", "A062"]) assert.ok(ASSUMPTIONS.some((a) => a.id === id), id);
    assert.match(ASSUMPTIONS.find((a) => a.id === "A060")!.description, /Варбурга/);
    assert.match(ASSUMPTIONS.find((a) => a.id === "A059")!.description, /игровое упрощение/);
  });
});
