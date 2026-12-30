/**
 * Stage B1: the price of a treatment mistake, sandbox of the plasma only (A065 steroid, A066 antibiotic, A067 drip).
 * The four scenarios never touch the sandbox, so their fingerprints stay (blood-golden.test.ts).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyCapture, capture } from "../world/persistence.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import { conservation } from "../world/views.ts";
import { falseClaim, ASSUMPTIONS } from "../validate/registry.ts";
import { World } from "../world.ts";
import { addLymph } from "./adaptive.ts";
import { addBloodCell, countForm, cytokineTotal, enableBlood } from "./blood.ts";
import { FILTER_WASHES, PATCH, SHOCK, SOUREST, STEROID_ACTS, stormOf, type ClinicId } from "./clinic.ts";
import { countBlasts } from "./leukemia.ts";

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
const at = (w: World, id: ClinicId, dx = 0, dy = 0) => w.treat(id, CX + dx, CY + dy);
/** Steps for `seconds`; `every` seconds the tool touches the middle of the drop. */
function run(w: World, seconds: number, tool?: ClinicId, every = 6) {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    if (tool && i % Math.round(every / DT) === 0) at(w, tool);
    w.step(DT);
  }
  return w;
}
const clinic = (w: World) => w.blood!.clinic!;
const virus = (w: World) => w.blood!.adaptive.particles.length + w.blood!.adaptive.infected.size;
const red = (w: World) => countForm(w, "erythrocyte");

/** Every book of the drop: matter, the signal, and the acid the germs and the blasts give. */
function balanced(w: World, note: string, washed = false) {
  const c = conservation(w);
  for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(c[key].residual) < 1e-9, `${note} ${key} ${c[key].residual}`);
  const b = w.blood!;
  // the signal that a filter takes out of the drop stands in `carbonOut`, not in the book of its decay
  if (!washed) assert.ok(Math.abs(b.books.cytokineMadeC - b.books.cytokineDecayedC - cytokineTotal(b)) < 1e-12, `${note} signal`);
  for (const [id, r] of Object.entries(w.chemicals.lazy!.reagentResiduals(w.geometry.volumeUl))) assert.ok(Math.abs(r) < 1e-12, `${note} ${id} ${r}`);
}

describe("A065: the steroid holds the guards down", () => {
  for (const id of ["spyVirus", "stormVirus"] as const) {
    it(`${id}: under the steroid the virus does not burn out`, () => {
      const left = (tool?: ClinicId) => {
        const w = healthy();
        at(w, id);
        run(w, 20);
        return virus(run(w, 100, tool));
      };
      const alone = left();
      const calmed = left("steroid");
      assert.ok(calmed > alone * 1.3, `${calmed} vs ${alone}`);
    });
  }

  it("the antiviral still holds the virus under a steroid", () => {
    const w = healthy();
    at(w, "stormVirus");
    for (let i = 0; i < 600; i++) {
      if (i % 60 === 0) {
        at(w, "steroid");
        for (const p of w.blood!.adaptive.particles.slice(0, 3)) w.treat("antiviral", p.x, p.y);
      }
      w.step(DT);
    }
    assert.equal(virus(w), 0);
  });

  it("a yeast blooms under it and takes more of the red cells than the drug of its own would let it", () => {
    const drop = (tool: ClinicId) => {
      const w = healthy();
      at(w, "candida");
      run(w, 20);
      const before = countForm(w, "candida");
      for (let i = 0; i < 1000; i++) {
        if (i % 60 === 0) {
          const y = w.orgs.find((o) => !o.dead && o.form === "candida");
          if (tool === "antifungal" && y) w.treat(tool, y.x, y.y);
          else if (tool === "steroid") at(w, tool);
        }
        w.step(DT);
      }
      return { before, yeasts: countForm(w, "candida"), red: red(w) };
    };
    const calmed = drop("steroid");
    const cured = drop("antifungal");
    assert.ok(calmed.yeasts > calmed.before * 1.5, `${calmed.before} -> ${calmed.yeasts}`);
    assert.equal(cured.yeasts, 0);
    assert.ok(cured.red >= calmed.red + 4, `${cured.red} vs ${calmed.red}`);
  });

  it("with no germ and no virus it is still the right help", () => {
    const after = (tool?: ClinicId) => {
      const w = healthy();
      at(w, "autoimmune");
      return run(w, 30, tool);
    };
    const alone = after();
    const calmed = after("steroid");
    assert.ok(red(calmed) >= red(alone) + 10, `${red(calmed)} vs ${red(alone)}`);
    assert.ok(stormOf(calmed.blood!) < stormOf(alone.blood!) * 0.2);
  });

  it(`calms for ${STEROID_ACTS} s and holds for the rest of the patch`, () => {
    const w = healthy();
    at(w, "stormVirus");
    run(w, 4);
    at(w, "steroid");
    run(w, STEROID_ACTS + 1);
    assert.ok(clinic(w).patches.some((p) => p.kind === "steroid"));
    assert.equal(clinic(w).now.damped, true);
    const calm = stormOf(w.blood!);
    run(w, 6);
    assert.ok(stormOf(w.blood!) > calm, "the storm comes back while the guards are still held");
    run(w, PATCH.steroid.life);
    assert.equal(clinic(w).patches.some((p) => p.kind === "steroid"), false);
  });
});

describe("A066: a heap torn open poisons the plasma", () => {
  /** Twenty-five touches of germs, then 40 s: the dense blood poisoning of the sandbox. */
  const dense = (seed = 3) => {
    const w = healthy(seed);
    for (let k = 0; k < 5; k++) at(w, "sepsis", k * 20);
    return run(w, 40);
  };
  const dose = (w: World) => {
    for (const [dx, dy] of [[0, 0], [90, 0], [-90, 0], [0, 90], [0, -90]] as const) at(w, "antibiotic", dx, dy);
  };
  const clouds = (w: World) => clinic(w).patches.filter((p) => p.kind === "toxin" && p.r === SHOCK.r).length;

  it("mass death of bacteria leaves clouds of poison and costs red cells", () => {
    let spared = 0;
    let dosed = 0;
    for (const seed of [3, 7, 11]) {
      const a = dense(seed);
      const b = dense(seed);
      assert.ok(countForm(a, "bacterium") >= SHOCK.germs);
      dose(b);
      let most = 0;
      for (let i = 0; i < 80; i++) {
        a.step(DT);
        b.step(DT);
        most = Math.max(most, clouds(b));
      }
      assert.ok(most >= 5 && most <= SHOCK.clouds, `${most} clouds`);
      assert.equal(clouds(a), 0);
      spared += red(a);
      dosed += red(b);
    }
    assert.ok(spared >= dosed + 6, `${spared} vs ${dosed}`);
  });

  it("A081: a filter given with the antibiotic saves the red cells, one that comes late does not", () => {
    const seeds = [3, 7, 11, 19];
    /** Red cells left after 8 s; `filter` is the second of the touch, at the rim of the drop's middle. */
    const left = (treated: boolean, filter: number | null) => {
      let n = 0;
      for (const seed of seeds) {
        const w = dense(seed);
        if (treated) dose(w);
        for (let i = 0; i < 80; i++) {
          if (filter !== null && i === Math.round(filter / DT)) at(w, "filter", 150);
          w.step(DT);
          if (treated && i === 30) balanced(w, `filter ${filter}`, filter !== null);
        }
        n += red(w);
      }
      return n;
    };
    const untouched = left(false, null);
    const alone = left(true, null);
    const saved = left(true, 0.5);
    const late = left(true, 6);
    assert.ok(alone <= untouched - 8, `the price stays: ${alone} vs ${untouched}`);
    assert.ok(saved >= alone + 6 && saved >= untouched - 6, `${saved} with the filter, ${alone} without, ${untouched} untouched`);
    assert.ok(late <= alone + 2, `late ${late} vs ${alone}`);
  });

  it("A081: a touch of the filter washes for a moment and binds poison longer", () => {
    const w = healthy();
    at(w, "filter");
    const shot = () => clinic(w).patches.push({ kind: "toxin", x: CX + 300, y: CY, r: SHOCK.r, life: SHOCK.life });
    run(w, FILTER_WASHES + 1);
    shot();
    run(w, 0.5);
    assert.equal(clouds(w), 0);
    run(w, PATCH.filter.life);
    shot();
    run(w, 0.5);
    assert.equal(clouds(w), 1);
  });

  it("a few germs die without a shock", () => {
    const w = healthy();
    at(w, "sepsis");
    run(w, 2);
    const germ = (o: Organism) => !o.dead && o.form === "bacterium" && !clinic(w).resistant.has(o.id);
    const first = w.orgs.filter(germ).map((o) => o.id);
    assert.ok(first.length >= 3 && first.length < SHOCK.germs);
    for (let i = 0; i < 100; i++) {
      if (i % 20 === 0) for (const o of w.orgs.filter(germ).slice(0, 4)) w.treat("antibiotic", o.x, o.y);
      w.step(DT);
      assert.equal(clouds(w), 0);
    }
    const left = first.filter((id) => w.orgs.some((o) => o.id === id && !o.dead));
    assert.ok(left.length < first.length / 2, `${left.length} of ${first.length} left`);
  });

  it("the books close at every step of the mass death, and a save in the middle of it continues exactly", () => {
    const w = dense();
    balanced(w, "before");
    dose(w);
    balanced(w, "dose");
    let twin: World | null = null;
    for (let i = 0; i < 60; i++) {
      w.step(DT);
      balanced(w, `step ${i}`);
      twin?.step(DT);
      if (!twin && clouds(w) >= 3) {
        const raw = JSON.stringify(capture(w));
        twin = new World(1);
        assert.equal(applyCapture(twin, raw), true);
        assert.equal(JSON.stringify(capture(twin)), raw);
      }
    }
    assert.ok(twin, "the save was taken while the heap was dying");
    assert.equal(JSON.stringify(capture(twin)), JSON.stringify(capture(w)));
  });
});

describe("A067: the sugar of the drip feeds the blasts", () => {
  const drop = (tool?: ClinicId) => {
    const w = healthy();
    at(w, "blasts");
    let full = Infinity;
    for (let i = 0; i < 1200; i++) {
      if (tool && i % 40 === 0) at(w, tool);
      w.step(DT);
      if (full === Infinity && countBlasts(w) >= 60) full = i * DT;
    }
    return { full, pH: w.chemicals.pHMean(), w };
  };

  it("they fill the drop sooner and the plasma turns sourer", () => {
    const calm = drop();
    const fed = drop("drip");
    assert.ok(fed.full < calm.full * 0.85, `${fed.full} vs ${calm.full}`);
    assert.ok(fed.pH < calm.pH - 0.15, `${fed.pH} vs ${calm.pH}`);
    balanced(fed.w, "drip");
  });

  it(`the blasts stop souring the plasma at pH ${SOUREST}, with the drip or without it`, () => {
    for (const tool of [undefined, "drip"] as const) {
      const w = run(drop(tool).w, 180, tool, 4);
      let low = w.chemicals.pHMean();
      for (let i = 0; i < 200; i++) {
        if (tool && i % 40 === 0) at(w, tool);
        w.step(DT);
        low = Math.min(low, w.chemicals.pHMean());
      }
      assert.ok(low > SOUREST - 0.05 && w.chemicals.pHMean() < SOUREST + 0.05, `${tool ?? "no drip"}: ${low} ${w.chemicals.pHMean()}`);
      balanced(w, "floor");
      const raw = JSON.stringify(capture(w));
      const twin = new World(1);
      assert.equal(applyCapture(twin, raw), true);
      run(w, 5);
      run(twin, 5);
      assert.equal(JSON.stringify(capture(twin)), JSON.stringify(capture(w)));
    }
  });

  it("adds no field to the save", () => {
    const saved = JSON.parse(JSON.stringify(drop("drip").w.capture())) as { blood: { clinic: object } };
    assert.deepEqual(Object.keys(saved.blood.clinic).sort(), ["cart", "fever", "lysis", "patches", "phages", "rage", "resistant", "sticky", "tags", "threads", "toxinClock", "trained"]);
  });
});

describe("assumptions of stage B1", () => {
  it("A065-A067 are registered and use no banned claim", () => {
    for (const id of ["A065", "A066", "A067"]) {
      const a = ASSUMPTIONS.find((x) => x.id === id);
      assert.ok(a, id);
      assert.equal(falseClaim(`${a.description} ${a.approximation}`), null);
    }
  });
});
