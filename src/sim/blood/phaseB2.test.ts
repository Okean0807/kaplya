/**
 * Stage B2: the vessel and the donor (A068 a tear of the wall, A069 and A070 a transfusion that knows the ABO groups).
 * Both exist only after a touch of their tools, so the scenarios and their fingerprints stay (blood-golden.test.ts).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyCapture, capture } from "../world/persistence.ts";
import { CX, CY, type Organism } from "../world/shared.ts";
import { conservation } from "../world/views.ts";
import { ASSUMPTIONS, falseClaim } from "../validate/registry.ts";
import { World } from "../world.ts";
import { addLymph } from "./adaptive.ts";
import { addBloodCell, countForm, cytokineTotal, enableBlood } from "./blood.ts";
import { stormOf } from "./clinic.ts";
import { ACCEPTS, BLOOD_GROUPS, CLUMP, compatible, PLUG, TEAR, workingOxygen, type BloodGroup } from "./vessel.ts";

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
/** A tear on the right side of the drop. */
const tearRight = (w: World) => w.treat("wound", CX + w.membraneRadius(0) - 8, CY);
/** Two portions of donor cells of the group, into a drop of the group `own`. */
function give(w: World, own: BloodGroup, donor: BloodGroup) {
  w.typeDrop();
  w.blood!.groups!.own = own;
  assert.equal(w.treat("transfusion", CX, CY, false, donor), true);
  assert.equal(w.treat("transfusion", CX + 40, CY, false, donor), true);
}
const wrong = (own: BloodGroup) => BLOOD_GROUPS.find((g) => !compatible(own, g))!;

/** Every book of the drop: matter, the signal of alarm, and the acid. */
function balanced(w: World, note: string) {
  const c = conservation(w);
  for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(c[key].residual) < 1e-9, `${note} ${key} ${c[key].residual}`);
  const b = w.blood!;
  assert.ok(Math.abs(b.books.cytokineMadeC - b.books.cytokineDecayedC - cytokineTotal(b)) < 1e-12, `${note} signal`);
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

describe("A069: the groups of a transfusion", () => {
  it("accepts exactly the red cells of the ABO table", () => {
    const table: Record<BloodGroup, BloodGroup[]> = { O: ["O"], A: ["O", "A"], B: ["O", "B"], AB: ["O", "A", "B", "AB"] };
    for (const own of BLOOD_GROUPS)
      for (const donor of BLOOD_GROUPS) assert.equal(compatible(own, donor), table[own].includes(donor), `${donor} into ${own}`);
    assert.equal(Object.keys(ACCEPTS).length, 4);
  });

  for (const own of BLOOD_GROUPS) {
    it(`group ${own}: a fitting donor only adds red cells, a wrong one makes them clump`, () => {
      for (const donor of BLOOD_GROUPS) {
        const w = run(healthy(), 20);
        const before = red(w);
        give(w, own, donor);
        assert.equal(red(w), before + 12, donor);
        const g = w.blood!.groups!;
        if (compatible(own, donor)) {
          assert.equal(g.stuck.size, 0, donor);
          assert.equal(g.reactions, 0, donor);
        } else {
          assert.equal(g.stuck.size, 12, donor);
          assert.equal(g.reactions, 2, donor);
          assert.ok([...g.stuck.values()].every((k) => k > 0 && k <= CLUMP.most), donor);
        }
        balanced(w, donor);
      }
    });
  }

  it("a fitting transfusion raises the oxygen in working red cells, a wrong one lowers it and starts a storm", () => {
    const after = (fits: boolean) => {
      const w = run(healthy(), 20);
      give(w, "O", fits ? "O" : "A");
      let storm = 0;
      run(w, 60, () => (storm = Math.max(storm, stormOf(w.blood!))));
      balanced(w, fits ? "fits" : "wrong");
      return { w, oxygen: workingOxygen(w)!, storm };
    };
    const good = after(true);
    const bad = after(false);
    assert.ok(good.oxygen > 1.15, String(good.oxygen));
    assert.ok(bad.oxygen < 0.85, String(bad.oxygen));
    assert.ok(good.storm < 0.5, String(good.storm));
    assert.ok(bad.storm > 1.5, String(bad.storm));
    assert.ok(bad.w.blood!.books.engulfed >= 10, "the guards clear the clumps");
  });

  it("a stuck cell lets its oxygen go and takes none", () => {
    const w = run(healthy(), 20);
    give(w, "O", "B");
    run(w, 8);
    const b = w.blood!;
    const stuck = [...b.groups!.stuck.keys()];
    assert.ok(stuck.length > 0);
    const sound = Math.max(...[...b.bound].filter(([id]) => !b.groups!.stuck.has(id)).map(([, o2]) => o2));
    for (const id of stuck) assert.ok((b.bound.get(id) ?? 0) < sound * 0.01, `${id} ${b.bound.get(id)} of ${sound}`);
  });

  it("keeps the number of clumps and their size under the ceiling", () => {
    const w = healthy();
    w.typeDrop();
    w.blood!.groups!.own = "O";
    for (let i = 0; i < 30; i++) w.treat("transfusion", CX + (i % 5) * 30 - 60, CY + (i % 3) * 30, false, "AB");
    const size = new Map<number, number>();
    for (const k of w.blood!.groups!.stuck.values()) size.set(k, (size.get(k) ?? 0) + 1);
    size.delete(0);
    assert.ok(size.size <= CLUMP.most, String(size.size));
    for (const n of size.values()) assert.ok(n <= CLUMP.size, String(n));
    run(w, 5);
    balanced(w, "crowd");
  });

  it("the save keeps the groups and resumes the reaction exactly", () => {
    const w = run(healthy(), 20);
    give(w, "B", wrong("B"));
    run(w, 8);
    assert.ok(w.blood!.groups!.stuck.size > 0);
    resumes(w, 20);
  });
});

describe("A068: a tear of the vessel wall", () => {
  it("is made at the edge only; a touch elsewhere changes nothing", () => {
    const w = healthy();
    const dice = w.rng.state;
    assert.equal(w.treat("wound", CX, CY), false);
    assert.equal(w.blood!.wound, undefined);
    assert.equal(w.blood!.clinic, undefined);
    assert.equal(w.rng.state, dice);
    assert.equal(tearRight(w), true);
    assert.equal(w.blood!.wound!.wounds.length, 1);
    assert.equal(tearRight(w), false, "not twice in one place");
  });

  it("keeps at most a few tears", () => {
    const w = healthy();
    let made = 0;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = w.membraneRadius(a) - 8;
      if (w.treat("wound", CX + Math.cos(a) * r, CY + Math.sin(a) * r)) made++;
    }
    assert.equal(made, TEAR.max);
    assert.equal(w.blood!.wound!.wounds.length, TEAR.max);
  });

  it("platelets gather, fibrin closes it, and the germs that got in are booked as input", () => {
    const w = run(healthy(), 10);
    const carbon = w.chemicals.books.carbonIn;
    assert.equal(tearRight(w), true);
    let germs = 0;
    let threads = 0;
    run(w, 12, () => {
      germs = Math.max(germs, w.blood!.wound?.germsIn ?? 0);
      threads = Math.max(threads, w.blood!.clinic!.threads.length);
    });
    assert.ok(germs > 0, "germs slipped in");
    assert.ok(w.chemicals.books.carbonIn > carbon, "their matter is input");
    assert.ok(countForm(w, "platelet") >= PLUG.need);
    assert.ok(threads > 0, "fibrin");
    balanced(w, "open");
    run(w, 30);
    assert.equal(w.blood!.wound, undefined, "closed and gone");
    assert.equal(red(w), 40, "no red cell left the drop");
    balanced(w, "closed");
  });

  it("without platelets it stays open, and the germs are capped", () => {
    const w = run(healthy(), 10);
    assert.equal(tearRight(w), true);
    run(w, 60, () => {
      for (const o of w.orgs) if (o.form === "platelet") o.energy = -1;
    });
    const wound = w.blood!.wound!.wounds[0]!;
    assert.equal(wound.seal, 0);
    assert.equal(wound.germs, PLUG.germs);
    balanced(w, "bare");
  });

  it("the save keeps the tear and resumes the closing exactly", () => {
    const w = run(healthy(), 10);
    assert.equal(tearRight(w), true);
    run(w, 6);
    assert.ok(w.blood!.wound!.wounds[0]!.seal < 1);
    resumes(w, 30);
  });
});

describe("stage B2 asks for nothing until it is used", () => {
  const saved = (w: World) => JSON.parse(JSON.stringify(capture(w))) as { blood: Record<string, unknown> };
  const cells = (w: World) => JSON.stringify(w.orgs.map((o: Organism) => [o.id, o.x, o.y, o.energy]));

  it("adds no field to the save of a drop without it", () => {
    const w = run(healthy(), 30);
    w.treat("transfusion", CX, CY);
    run(w, 10);
    assert.equal("wound" in saved(w).blood, false);
    assert.equal("groups" in saved(w).blood, false);
  });

  it("taking the transfusion in hand and a fitting one throw no extra dice", () => {
    const drop = (typed: boolean) => {
      const w = run(healthy(), 10);
      const dice = w.rng.state;
      if (typed) w.typeDrop();
      assert.equal(w.rng.state, dice);
      w.treat("transfusion", CX, CY, false, typed ? w.blood!.groups!.own : undefined);
      return run(w, 30);
    };
    const plain = drop(false);
    const typed = drop(true);
    assert.equal(typed.rng.state, plain.rng.state);
    assert.equal(cells(typed), cells(plain));
  });

  it("resumes a drop without the new fields exactly", () => {
    const w = run(healthy(), 20);
    w.treat("transfusion", CX, CY);
    resumes(w, 15);
  });
});

describe("assumptions of stage B2", () => {
  it("A068-A070 are registered and use no banned claim", () => {
    for (const id of ["A068", "A069", "A070"]) {
      const a = ASSUMPTIONS.find((x) => x.id === id);
      assert.ok(a, id);
      assert.equal(a.confidence, "low");
      assert.equal(falseClaim(`${a.description} ${a.approximation}`), null, id);
    }
  });
});
