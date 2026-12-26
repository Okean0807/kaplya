import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addLymph } from "../sim/blood/adaptive.ts";
import { infectMalaria } from "../sim/blood/disease.ts";
import { World, type Organism } from "../sim/world.ts";
import { barren, canMend, lossOf, normalizeLost } from "../sim/world/surgery.ts";
import { planKey, planOf } from "../view3d/xray/plan.ts";
import { buildCell } from "../view3d/xray/cells.ts";
import { Workshop } from "../view3d/xray/paint.ts";
import { startBlood } from "./blood.ts";
import { readCellDetails } from "./inspect.ts";
import { cloneBar, cutDeath, cutState, cutText, mendText, operate, withLost } from "./surgery.ts";
import { kindOf, type CellKind } from "./xray-kind.ts";
import { PART_IDS, type PartId } from "./xray-parts.ts";

const DT = 1 / 30;
const run = (w: World, seconds: number) => {
  for (let i = 0; i < seconds / DT; i++) w.step(DT);
};
const pond = (seed = 7) => {
  const w = new World(seed);
  run(w, 1);
  return w;
};
const blood = () => {
  const w = new World(3);
  startBlood(w, "malaria");
  addLymph(w, "killer");
  run(w, 0.3);
  return w;
};
const kind = (w: World, id: number): CellKind => kindOf(readCellDetails(w, id)!);
const first = (w: World, k: CellKind): Organism => {
  const o = w.orgs.find((c) => !c.dead && kind(w, c.id) === k);
  assert.ok(o, `a ${k} in the drop`);
  return o;
};
/** The same drop twice, one of them operated on. */
const twins = (k: CellKind, part: string, seconds: number, seed = 7) => {
  const cut = pond(seed);
  const id = first(cut, k).id;
  cut.find(id)!.energy = 60;
  const whole = new World(1);
  assert.ok(whole.applyCapture(JSON.stringify(cut.capture())));
  assert.ok(cut.removePart(id, part));
  run(cut, seconds);
  run(whole, seconds);
  return { cut, whole, id, a: cut.find(id), b: whole.find(id) };
};
function gap(w: World): number {
  const m = w.conservation();
  return Math.max(...(["carbon", "nitrogen", "phosphorus", "oxygen"] as const).map((k) => Math.abs(m[k].residual)));
}

describe("surgery: what a living cell loses with a part", () => {
  it("without the tail it only drifts", () => {
    const { a, b } = twins("flagellate", "flagellum", 1);
    assert.ok(Math.hypot(a!.vx, a!.vy) < 0.5 * Math.hypot(b!.vx, b!.vy), `${Math.hypot(a!.vx, a!.vy)} against ${Math.hypot(b!.vx, b!.vy)}`);
  });

  it("without the power stations it weakens fast", () => {
    // three seconds of the model are half a minute for the person
    const { a, b } = twins("ciliate", "mitochondria", 3);
    assert.ok((!a || a.dead) && b && !b.dead);
  });

  it("without the green layers light feeds it no more", () => {
    const { a, b } = twins("cyano", "thylakoids", 3);
    assert.ok(!a || a.energy < b!.energy);
  });

  it("without the nucleus it fades slowly and has no children, by itself or by the button", () => {
    const { cut, a, b, id } = twins("ciliate", "macronucleus", 2);
    assert.ok(a && b && a.energy < b.energy && a.age > b.age + 1);
    assert.equal(cut.cloneCell(id), null);
    cut.selectedId = id;
    const before = cut.living();
    cut.splitSelected();
    assert.equal(cut.living(), before);
    assert.ok(cloneBar(a.lost, false) && cloneBar(undefined, true));
    assert.equal(cloneBar(undefined, false), null);
  });

  it("without ribosomes it does not grow and cannot divide", () => {
    const { a, b } = twins("spirillum", "ribosomes", 4);
    assert.ok(a && b && a.structuralC <= b.structuralC);
    assert.ok(barren(a));
  });

  it("without the membrane it bursts within seconds, and the reason is told", () => {
    const w = pond();
    const o = first(w, "ciliate");
    w.removePart(o.id, "membrane");
    run(w, 2);
    assert.ok(o.dead);
    assert.match(cutDeath(o)!, /лопнула/);
  });

  it("without the wall nothing protects it", () => {
    const w = pond();
    const o = w.orgs.find((c) => !c.dead && c.armor > 0)!;
    const had = o.armor;
    w.removePart(o.id, "wall");
    run(w, 0.2);
    assert.equal(o.armor, 0);
    w.restorePart(o.id, "wall");
    assert.ok(Math.abs(o.armor - had) < 0.2 && o.armor > 0);
  });

  it("viruses and the parasite leave, and the cell is healthy", () => {
    const w = pond();
    const o = first(w, "spirillum");
    o.lysogenic = true;
    assert.ok(readCellDetails(w, o.id));
    assert.ok(w.removePart(o.id, "viruses"));
    assert.equal(o.lysogenic, false);
    assert.equal(o.infection, null);
    assert.equal(o.lost, undefined, "a guest is not missed");
    assert.equal(w.removePart(o.id, "viruses"), false);

    const b = blood();
    infectMalaria(b, 5);
    const host = [...b.blood!.disease.parasites.keys()][0]!;
    assert.ok(b.removePart(host, "parasite"));
    assert.equal(b.blood!.disease.parasites.has(host), false);
  });

  it("the matter of the drop stays in the books", () => {
    for (const make of [pond, blood]) {
      const w = make();
      if (w.blood) infectMalaria(w, 5);
      const start = gap(w);
      const parts = ["granules", "membrane", "flagellum", "nucleus", "parasite", "ribosomes", "oil", "hemoglobin"];
      w.orgs.filter((o) => !o.dead).slice(0, 30).forEach((o, i) => w.removePart(o.id, parts[i % parts.length]!));
      run(w, 4);
      assert.ok(gap(w) < Math.max(1e-6, start * 5), `gap ${gap(w)}, before ${start}`);
    }
  });
});

describe("surgery: putting back, saves, neighbours", () => {
  it("a part comes back and the cell works again", () => {
    const w = pond();
    const o = first(w, "flagellate");
    w.removePart(o.id, "flagellum");
    run(w, 0.5);
    const drift = Math.hypot(o.vx, o.vy);
    assert.ok(w.restorePart(o.id, "flagellum"));
    assert.equal("lost" in o, false);
    run(w, 1);
    assert.ok(Math.hypot(o.vx, o.vy) > drift);
    assert.equal(w.restorePart(o.id, "flagellum"), false);
  });

  it("a save keeps the cuts and goes on exactly", () => {
    const w = pond();
    first(w, "flagellate").energy = 50;
    w.removePart(first(w, "flagellate").id, "flagellum");
    w.removePart(first(w, "cyano").id, "thylakoids");
    const save = JSON.stringify(w.capture());
    const next = new World(99);
    assert.ok(next.applyCapture(save));
    run(w, 3);
    run(next, 3);
    assert.equal(JSON.stringify(next.capture()), JSON.stringify(w.capture()));
  });

  it("strange lists in a save are cleaned, and an old save has no list", () => {
    assert.deepEqual(normalizeLost(["flagellum", "flagellum", 4, "constructor", "viruses", "x"]), ["flagellum"]);
    for (const bad of [undefined, null, [], "flagellum", ["parasite"]]) assert.equal(normalizeLost(bad), undefined);
    assert.equal(JSON.stringify(pond().capture()).includes('"lost"'), false);
  });

  it("a drop that nobody operated on runs as before, and a refused cut leaves no trace", () => {
    const a = pond();
    const b = pond();
    assert.equal(b.removePart(-4, "flagellum"), false);
    assert.equal(b.removePart(b.orgs[0]!.id, "chain"), false);
    assert.equal(b.restorePart(b.orgs[0]!.id, "nucleus"), false);
    run(a, 1);
    run(b, 1);
    assert.equal(JSON.stringify(a.capture()), JSON.stringify(b.capture()));
  });

  it("a copy of an operated cell is whole", () => {
    const w = pond();
    const o = first(w, "flagellate");
    w.removePart(o.id, "flagellum");
    const copy = w.cloneCell(o.id);
    assert.ok(copy);
    assert.equal(copy.lost, undefined);
  });
});

describe("surgery: words and pictures", () => {
  it("each part that can be taken has a hint without bare gene names, and each loss has its button", () => {
    for (const p of PART_IDS) {
      const loss = lossOf(p);
      if (!loss) {
        assert.equal(cutState(p, 1, []), null, p);
        continue;
      }
      assert.ok(cutText(p).length > 15 && !/[A-Za-z]/.test(cutText(p)), p);
      assert.ok(mendText(p).includes("снова на месте"));
      assert.equal(cutState(p, 1, [])!.can, "cut");
      if (canMend(p)) assert.equal(cutState(p, 1, [p])!.can, "mend");
    }
    assert.match(cutText("flagellum"), /^Без жгутика клетка больше не сможет плыть/);
  });

  it("the button takes out, then puts back; the hint of a cured cell stays without a button", () => {
    const w = pond();
    const o = first(w, "flagellate");
    const cut = operate(w, o.id, "flagellum");
    assert.ok(cut.ok);
    assert.equal(cutState("flagellum", o.id, o.lost!, cut)!.can, "mend");
    const back = operate(w, o.id, "flagellum");
    assert.ok(back.ok && back.text.startsWith("Готово"));
    assert.equal(cutState("flagellum", o.id, [], back)!.note, back.text);
    assert.equal(cutState("flagellum", o.id + 1, [], back)!.note, null, "said about another cell");
    o.lysogenic = true;
    const cure = operate(w, o.id, "viruses");
    assert.deepEqual(cutState("viruses", o.id, [], cure), { can: null, label: "", note: cure.text });
    assert.equal(operate(w, o.id, "viruses").ok, false);
  });

  it("a removed part stays in the list in its usual place", () => {
    const parts = PART_IDS.slice(0, 8).filter((_, i) => i !== 3) as PartId[];
    assert.deepEqual(withLost(parts, [PART_IDS[3]!]), PART_IDS.slice(0, 8));
    assert.deepEqual(withLost(parts, []), parts);
  });

  it("the section has no trace of a removed part and is built anew at once", () => {
    const w = pond();
    const o = first(w, "flagellate");
    const plan = () => planOf(readCellDetails(w, o.id)!, "low");
    const whole = plan();
    for (const part of ["flagellum", "mitochondria", "nucleus"] as const) w.removePart(o.id, part);
    const cut = plan();
    assert.notEqual(planKey(cut), planKey(whole));
    const has = (p: typeof cut) => {
      const shop = new Workshop(p.lost);
      buildCell(shop, p);
      const seen = new Set(shop.zones.map((z) => z.part));
      shop.dispose();
      return seen;
    };
    const before = has(whole);
    const after = has(cut);
    for (const part of ["flagellum", "mitochondria", "nucleus", "chromatin"] as const) {
      assert.ok(before.has(part), part);
      assert.ok(!after.has(part), part);
    }
    assert.ok(after.has("membrane"));
  });
});
