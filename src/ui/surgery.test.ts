import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addLymph } from "../sim/blood/adaptive.ts";
import { addBloodCell } from "../sim/blood/blood.ts";
import { infectMalaria } from "../sim/blood/disease.ts";
import { World, type Organism } from "../sim/world.ts";
import { PRESETS } from "../sim/world/shared.ts";
import { barren, canMend, guestsOf, isCounted, lossOf, normalizeCuts, normalizeLost, shareLeft } from "../sim/world/surgery.ts";
import { planKey, planOf } from "../view3d/xray/plan.ts";
import { buildCell } from "../view3d/xray/cells.ts";
import { cellAnatomy } from "../view3d/xray/part-list.ts";
import { Workshop } from "../view3d/xray/paint.ts";
import { startBlood } from "./blood.ts";
import { readBloodLook } from "./blood-look.ts";
import { readCellDetails, type CellDetails } from "./inspect.ts";
import { cloneBar, cutDeath, cutState, cutText, litPiece, mendText, operate, operatePiece, piecesOf, piecesText, withLost } from "./surgery.ts";
import { kindOf, type CellKind } from "./xray-kind.ts";
import { cellCard, readCellFacts, sampleCellCard } from "./xray-cards.ts";
import { PART_IDS, partName, type PartId } from "./xray-parts.ts";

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

describe("surgery: one piece at a time", () => {
  const drawn = (w: World, id: number, part: PartId) => cellAnatomy(readCellDetails(w, id)!, readBloodLook(w, id)).pieces[part]!;
  const build = (w: World, id: number) => {
    const plan = planOf(readCellDetails(w, id)!, "low", undefined, readBloodLook(w, id));
    const shop = new Workshop(plan.lost, plan.cuts);
    buildCell(shop, plan);
    return { plan, shop };
  };

  it("only the chosen power station leaves the section, the others stay where they were", () => {
    const w = pond();
    const o = first(w, "ciliate");
    const spots = () => build(w, o.id).shop.zones.filter((z) => z.part === "mitochondria").map((z) => ({ piece: z.piece, at: z.points.map((p) => p.toArray()) }));
    const before = spots();
    const of = drawn(w, o.id, "mitochondria");
    assert.equal(before.length, of);
    const key = planKey(build(w, o.id).plan);
    assert.ok(w.removePiece(o.id, "mitochondria", 2, of));
    assert.deepEqual(spots(), before.filter((z) => z.piece !== 2));
    assert.notEqual(planKey(build(w, o.id).plan), key);
    assert.equal(o.lost, undefined);
    assert.equal(w.removePiece(o.id, "mitochondria", 2, of), false, "it is gone already");
    for (const bad of [-1, of, 1.5]) assert.equal(w.removePiece(o.id, "mitochondria", bad, of), false);
    const { shop } = build(w, o.id);
    assert.equal(shop.stations.length, of - 1);
  });

  it("only the chosen piece is lit", () => {
    const w = pond();
    const { shop } = build(w, first(w, "ciliate").id);
    shop.focus("mitochondria", 1, 1);
    const lit = () => [...(shop as unknown as { picks: Map<string, { part: PartId; piece?: number; value: number }> }).picks.values()].filter((p) => p.value > 0.5);
    assert.deepEqual(lit().map((p) => [p.part, p.piece]), [["mitochondria", 1]]);
    shop.focus("mitochondria", 1);
    assert.equal(lit().length, shop.pieces.get("mitochondria"));
  });

  it("each kind of work goes on at the share that is left", () => {
    const o = { cuts: { mitochondria: { of: 3, gone: [1] }, flagellum: { of: 2, gone: [0] } } };
    assert.ok(Math.abs(shareLeft(o, "power") - 2 / 3) < 1e-12);
    assert.equal(shareLeft(o, "motor"), 0.5);
    assert.equal(shareLeft(o, "leaf"), 1);
    assert.equal(shareLeft({ lost: ["mitochondria"], ...o }, "power"), 0);
  });

  /** The same drop with 0, 1, ... pieces of one part taken out of the same cell. */
  const row = (k: CellKind, part: PartId, counts: readonly number[], seconds: number, read: (o: Organism) => number, prepare?: (o: Organism) => void) => {
    const source = pond();
    const o = first(source, k);
    prepare?.(o);
    const save = JSON.stringify(source.capture());
    return counts.map((n) => {
      const w = new World(1);
      assert.ok(w.applyCapture(save));
      const of = drawn(w, o.id, part);
      for (let i = 0; i < n; i++) assert.ok(w.removePiece(o.id, part, null, of));
      run(w, seconds);
      return read(w.find(o.id)!);
    });
  };
  const falls = (list: number[]) => assert.ok(list.every((x, i) => i === 0 || x < list[i - 1]!), list.join(" > "));

  it("fewer power stations give less energy, step by step, and without any the cell dies", () => {
    const of = 5;
    const e = row("ciliate", "mitochondria", [0, 1, 2, 4], 1, (o) => o.energy, (o) => ((o.energy = 50), (o.graze = 0.9)));
    falls(e);
    // equal pieces cost the cell equally: two are twice one
    assert.ok(Math.abs((e[0]! - e[2]!) / (e[0]! - e[1]!) - 2) < 0.35, e.join(" "));
    const w = pond();
    const o = first(w, "ciliate");
    for (let i = 0; i < of; i++) w.removePiece(o.id, "mitochondria", null, of);
    assert.deepEqual([o.lost, o.cuts], [["mitochondria"], undefined], "the last one makes it the whole part");
    run(w, 3);
    assert.ok(o.dead);
    assert.match(cutDeath(o)!, /без энергостанций/);
  });

  it("ribosomes slow the growth, whips slow the swimming", () => {
    falls(row("spirillum", "ribosomes", [0, 3, 5], 1.5, (o) => o.structuralC + o.reduced));
    const speed = row("flagellate", "flagellum", [0, 1, 2], 0.6, (o) => Math.hypot(o.vx, o.vy));
    falls(speed);
  });

  it("pieces come back one by one, the last taken first, or all at once", () => {
    const w = pond();
    const o = first(w, "ciliate");
    const of = drawn(w, o.id, "mitochondria");
    for (const i of [3, 0, 4]) w.removePiece(o.id, "mitochondria", i, of);
    assert.ok(w.restorePiece(o.id, "mitochondria", of));
    assert.deepEqual(o.cuts!.mitochondria!.gone, [3, 0]);
    assert.ok(w.restorePart(o.id, "mitochondria"));
    assert.equal("cuts" in o, false);
    assert.equal(w.restorePiece(o.id, "mitochondria", of), false);
    w.removePart(o.id, "mitochondria");
    assert.ok(w.restorePiece(o.id, "mitochondria", of));
    assert.equal(o.lost, undefined);
    assert.equal(o.cuts!.mitochondria!.gone.length, of - 1);
  });

  it("a save keeps every piece and goes on exactly; strange records are cleaned; a copy and a daughter are whole", () => {
    const w = pond();
    const a = first(w, "ciliate");
    const b = first(w, "flagellate");
    w.removePiece(a.id, "mitochondria", 3, 5);
    w.removePiece(a.id, "ribosomes", 1, 6);
    w.removePiece(b.id, "flagellum", 1, 2);
    const next = new World(99);
    assert.ok(next.applyCapture(JSON.stringify(w.capture())));
    assert.deepEqual(next.find(a.id)!.cuts, a.cuts);
    assert.notEqual(next.find(a.id)!.cuts, a.cuts);
    run(w, 3);
    run(next, 3);
    assert.equal(JSON.stringify(next.capture()), JSON.stringify(w.capture()));
    assert.equal(w.cloneCell(b.id)?.cuts, undefined);

    assert.deepEqual(normalizeCuts({ mitochondria: { of: 3, gone: [1, 1, 7, "x"] }, nucleus: { of: 3, gone: [1] }, constructor: { of: 3, gone: [1] }, ribosomes: { of: 6, gone: [] }, flagellum: null }), { mitochondria: { of: 3, gone: [1] } });
    assert.equal(normalizeCuts({ mitochondria: { of: 3, gone: [0, 1, 2] } }), undefined);
    assert.equal(normalizeCuts({ mitochondria: { of: 3, gone: [0] } }, ["mitochondria"]), undefined);
    for (const bad of [null, undefined, [], "x", 3]) assert.equal(normalizeCuts(bad), undefined);
    assert.equal(JSON.stringify(pond().capture()).includes('"cuts"'), false);
  });

  it("viruses are pulled out one by one and the assembly is set back; the last one cures the cell", () => {
    const w = pond();
    const o = first(w, "spirillum");
    o.infection = { genome: { latent: 10 } as NonNullable<Organism["infection"]>["genome"], elapsed: 1.7, lysogenic: false };
    const had = guestsOf(w, o.id, "viruses")!.left;
    assert.equal(had, 4);
    for (let left = had - 1; left > 0; left--) {
      const cut = operatePiece(w, o.id, "viruses", "one", null, 24);
      assert.ok(cut.ok);
      assert.equal(guestsOf(w, o.id, "viruses")!.left, left);
    }
    assert.ok(o.infection.elapsed < 1.7);
    assert.match(operatePiece(w, o.id, "viruses", "one", null, 24).text, /вылечена/);
    assert.equal(o.infection, null);
    assert.equal(guestsOf(w, o.id, "viruses"), null);
  });

  it("young parasites are pulled out singly: fewer come out of the burst, the matter stays in the books, the save keeps them", () => {
    const w = blood();
    infectMalaria(w, 5);
    const [host, p] = [...w.blood!.disease.parasites.entries()][0]!;
    assert.deepEqual(guestsOf(w, host, "parasite"), { left: 1, of: 1 }, "a parasite that has not divided is one");
    w.blood!.disease.parasites.set(host, { ...p, stage: 2, t: 0 });
    const start = gap(w);
    assert.equal(piecesOf(w, host, "parasite", undefined)!.of, 6);
    assert.ok(w.removePiece(host, "parasite", 4, 6) && w.removePiece(host, "parasite", 1, 6));
    assert.equal(w.removePiece(host, "parasite", 4, 6), false);
    assert.ok(Math.abs(gap(w) - start) < 1e-9);
    const { shop } = build(w, host);
    assert.deepEqual([...new Set(shop.zones.filter((z) => z.part === "parasite").map((z) => z.piece))], [0, 2, 3, 5]);
    const next = new World(4);
    assert.ok(next.applyCapture(JSON.stringify(w.capture())));
    assert.deepEqual(next.blood!.disease.parasites.get(host)!.gone, [4, 1]);
    w.blood!.disease.parasites.get(host)!.t = 1e9;
    const had = new Set(w.blood!.disease.free);
    w.step(DT);
    const free = w.blood!.disease.free.filter((f) => !had.has(f));
    assert.ok(free.length === 1 && free[0]!.n <= 4 && free[0]!.n >= 3, JSON.stringify(free));
  });

  it("the card counts, names the piece and tells what the cell feels now", () => {
    const at = (left: number, one = false) => cutState("mitochondria", 1, left ? [] : ["mitochondria"], null, { left, of: 3 }, one)!;
    assert.equal(at(3, true).title, "Энергостанция · осталось 3 из 3");
    assert.deepEqual([at(3, true).label, at(3).label], ["Удалить эту", "Удалить одну"]);
    assert.deepEqual(at(3).more, []);
    assert.equal(at(2).note, "Осталось 2 из 3 — энергии вырабатывается меньше");
    assert.equal(at(1).note, "Осталась 1 из 3 — клетка быстро устаёт");
    assert.equal(at(0).note, "Энергостанций не осталось — клетка скоро погибнет");
    assert.deepEqual(at(2).more!.map((m) => m.label), ["Вернуть одну"]);
    assert.deepEqual(at(1).more!.map((m) => m.label), ["Вернуть одну", "Вернуть все"]);
    assert.deepEqual([at(0).can, at(0).act], ["mend", "mendAll"]);
    assert.match(piecesText("viruses", { left: 9, of: 24 }), /^Осталось 9 — вирусы собираются/);
    assert.match(piecesText("viruses", { left: 2, of: 24 }), /почти чиста/);
    assert.equal(piecesOf(pond(), 1, "nucleus", undefined), null, "a single part stays as it was");
    for (const p of PART_IDS) {
      if (piecesOf({ find: () => ({ lost: undefined }) } as unknown as World, 1, p, 4) === null) continue;
      for (const left of [0, 1, 3]) assert.doesNotMatch(piecesText(p, { left, of: 4 }), /[A-Za-z]|undefined/);
    }
  });
});

/** A whole cell of every kind that the section can open: the water templates, the three rare forms and the blood cells. */
function templates(): { name: string; details: CellDetails }[] {
  const sown = (preset: keyof typeof PRESETS) => {
    const w = new World(1);
    w.sow(PRESETS[preset], 500, 500);
    return readCellDetails(w, w.orgs.at(-1)!.id)!;
  };
  const green = (d: CellDetails) => ({
    ...d,
    traits: d.traits.map((t) => (t.key === "photo" ? { ...t, value: 0.8 } : t)),
    loci: [...d.loci.filter((l) => l.locus !== "photo"), { ...d.loci[0]!, locus: "photo" as const, present: true, allele: 1, expression: 1 }],
  });
  return [
    ...(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((name) => ({ name, details: sown(name) })),
    { name: "yeast", details: { ...sown("hunter"), form: "yeast" as const, children: 3 } },
    { name: "archaeon", details: { ...sown("sip"), domain: "archaea" as const, mobileCount: 3 } },
    { name: "cyano", details: green(sown("sip")) },
    { name: "with rings", details: { ...sown("sip"), mobileCount: 3 } },
    ...(["erythrocyte", "macrophage", "neutrophil", "platelet", "helper", "killer", "bcell", "blast"] as const).map((form) => ({ name: form, details: { ...sown("hunter"), form, domain: "eukaryote" as const } })),
  ];
}
/** What is one whole in a cell. Everything that is drawn as two or more goes piece by piece. */
const SINGLE: readonly PartId[] = [
  "nucleus", "nucleoid", "macronucleus", "micronucleus", "nucleolus", "membrane", "etherMembrane", "plasm", "slime", "wall", "sLayer",
  "chitinWall", "pellicle", "frustule", "cystWall", "golgi", "reticulum", "mouth", "sapVacuole", "bud", "shieldCoat", "acidCloud",
];

describe("surgery: every part of several goes one by one", () => {
  const several = () => templates().map((t) => ({ ...t, anatomy: cellAnatomy(t.details, null) }));
  const drawnZones = (details: CellDetails, part: PartId) => {
    const plan = planOf(details, "low");
    const shop = new Workshop(plan.lost, plan.cuts);
    buildCell(shop, plan);
    return shop.zones.filter((z) => z.part === part).map((z) => ({ piece: z.piece, at: z.points.map((p) => p.toArray()) }));
  };

  it("in every template each part is one whole or a row of pieces, and one cut takes exactly one of them from the picture", () => {
    let cut = 0;
    for (const { name, details, anatomy } of several()) {
      for (const part of anatomy.parts) {
        const of = anatomy.pieces[part] ?? 0;
        if (of < 2) {
          // a single pump, green cup or peroxide eater is one whole; anything else that is single is on the list
          assert.ok(SINGLE.includes(part) || isCounted(part), `${name}: ${part} is one whole`);
          continue;
        }
        assert.ok(isCounted(part), `${name}: ${part} of ${of}`);
        assert.ok(!SINGLE.includes(part), part);
        const before = drawnZones(details, part);
        const gone = 1;
        const rings = part === "plasmid" ? { mobileCount: of - 1 } : {};
        const after = drawnZones({ ...details, ...rings, cuts: { [part]: { of, gone: [gone] } } }, part);
        assert.deepEqual(after, before.filter((z) => z.piece !== gone), `${name}: ${part}`);
        assert.ok(before.length > after.length, `${name}: ${part} had a place for the piece`);
        cut++;
      }
    }
    assert.ok(cut > 100, String(cut));
    for (const need of ["granules", "peroxisome"] as const) assert.ok(several().some((t) => (t.anatomy.pieces[need] ?? 0) >= 2), need);
  });

  it("each press takes exactly one piece, the counter goes down to 0/M, and the pieces come back", () => {
    const seen = new Set<PartId>();
    for (const { name, anatomy } of several())
      for (const part of anatomy.parts) {
        const of = anatomy.pieces[part] ?? 0;
        if (of < 2 || seen.has(part)) continue;
        seen.add(part);
        const w = pond();
        const o = first(w, "spirillum");
        if (part === "plasmid") o.genes = { ...o.genes!, mobile: Array.from({ length: of }, () => ({}) as never) };
        let picked: number | null = null;
        for (let left = of; left > 0; left--) {
          assert.deepEqual(piecesOf(w, o.id, part, of), { left, of }, `${name}: ${part}`);
          picked = litPiece(w, o.id, part, of, picked);
          assert.notEqual(picked, null);
          assert.equal(cutState(part, o.id, [], null, { left, of }, true)!.act, "one");
          assert.ok(operatePiece(w, o.id, part, "one", picked, of).ok, `${part} ${left}`);
        }
        const none = piecesOf(w, o.id, part, of)!;
        assert.deepEqual(none, { left: 0, of }, part);
        const state = cutState(part, o.id, o.lost ?? [], null, none)!;
        if (part === "plasmid") {
          assert.equal(state.can, null, "genes do not come back");
          continue;
        }
        assert.equal(state.can, "mend");
        assert.ok(operatePiece(w, o.id, part, "mendOne", null, of).ok, part);
        assert.deepEqual(piecesOf(w, o.id, part, of), { left: 1, of }, part);
        assert.ok(operatePiece(w, o.id, part, "mendAll", null, of).ok, part);
        assert.deepEqual([piecesOf(w, o.id, part, of), o.lost, o.cuts], [{ left: of, of }, undefined, undefined], part);
      }
    for (const part of ["granules", "oil", "plasmid", "carboxysome", "stingers", "cilia", "hemoglobin", "weapons", "receptors", "antibodies", "markerTags", "pumps", "pili", "hooks", "enzymes", "skeleton", "chromatin", "budScars", "thylakoids"] as const)
      assert.ok(seen.has(part), part);
  });

  it("the lit piece is the touched one, then the next that is still there", () => {
    const w = pond();
    const o = first(w, "spirillum");
    assert.equal(litPiece(w, o.id, "granules", 3, null), 0);
    assert.equal(litPiece(w, o.id, "granules", 3, 2), 2);
    w.removePiece(o.id, "granules", 2, 3);
    assert.equal(litPiece(w, o.id, "granules", 3, 2), 0);
    w.removePiece(o.id, "granules", 0, 3);
    assert.equal(litPiece(w, o.id, "granules", 3, 0), 1);
    assert.equal(litPiece(w, o.id, "viruses", 24, null), null);
  });

  it("each granule carries its share of the reserve, and the matter stays in the books", () => {
    const w = pond();
    const o = first(w, "spirillum");
    o.reduced = 9;
    o.reducedN = 3;
    o.reducedP = 0.3;
    const out = () => w.chemicals.books.carbonOut + o.reduced;
    const before = out();
    assert.ok(w.removePiece(o.id, "granules", 1, 3));
    assert.ok(Math.abs(o.reduced - 6) < 1e-12 && Math.abs(o.reducedN - 2) < 1e-12);
    assert.ok(w.removePiece(o.id, "granules", 0, 3));
    assert.ok(Math.abs(o.reduced - 3) < 1e-12);
    assert.ok(Math.abs(out() - before) < 1e-12);
  });

  it("rings take their genes with them, tags let the defenders see less, and the save keeps both", () => {
    const w = new World(3);
    startBlood(w, "leukemia");
    run(w, 0.3);
    const id = [...w.blood!.leukemia.blasts.keys()][0]!;
    const marker = () => w.blood!.leukemia.blasts.get(id)!.marker;
    assert.ok(w.removePiece(id, "markerTags", 2, 6));
    assert.ok(Math.abs(marker() - 5 / 6) < 1e-12);
    assert.ok(w.removePiece(id, "markerTags", 0, 6));
    assert.ok(w.restorePiece(id, "markerTags", 6));
    assert.ok(Math.abs(marker() - 5 / 6) < 1e-12);
    const bug = pond();
    const germ = first(bug, "spirillum");
    germ.genes = { ...germ.genes!, mobile: [{ n: 0 }, { n: 1 }, { n: 2 }] as never };
    assert.ok(bug.removePiece(germ.id, "plasmid", 1, 3));
    assert.deepEqual(germ.genes.mobile, [{ n: 0 }, { n: 2 }]);
    assert.equal(bug.restorePart(germ.id, "plasmid"), false);
    assert.ok(w.removePiece(id, "granules", 1, 3));
    const next = new World(9);
    assert.ok(next.applyCapture(JSON.stringify(w.capture())));
    assert.deepEqual(next.find(id)!.cuts, w.find(id)!.cuts);
    run(w, 2);
    run(next, 2);
    assert.equal(JSON.stringify(next.capture()), JSON.stringify(w.capture()));
    assert.ok(w.restorePart(id, "markerTags"));
    assert.equal(marker(), 1);
  });

  it("the other kinds of work go on at the share that is left", () => {
    const of = (part: string) => ({ cuts: { [part]: { of: 4, gone: [0] } } });
    for (const [part, loss] of [["hemoglobin", "carrier"], ["weapons", "weapon"], ["stingers", "weapon"], ["antibodies", "antibodies"], ["carboxysome", "leaf"], ["cilia", "motor"], ["pumps", "power"]] as const)
      assert.equal(shareLeft(of(part), loss), 0.75, part);
  });
});

describe("surgery: the granules of a platelet", () => {
  const FIGHT = /сраж|безоруж|оружи|враг|убива|токсич/i;
  const withPlatelet = () => {
    const w = blood();
    const o = addBloodCell(w, "platelet", 500, 500)!;
    run(w, 0.3);
    return { w, id: o.id };
  };

  it("no text of the card speaks of a fight", () => {
    const { w, id } = withPlatelet();
    const facts = readCellFacts(w, readCellDetails(w, id)!)!;
    const said: unknown[] = [partName("weapons", false, "platelet"), partName("weapons", true, "platelet"), ...[false, true].flatMap((science) => Object.values(cellCard("weapons", facts, science))), ...Object.values(sampleCellCard("weapons", false, true, "platelet"))];
    for (const left of [0, 1, 3, 6]) {
      const state = cutState("weapons", id, [], null, { left, of: 6 }, false, "platelet")!;
      said.push(state.title, state.note, state.label);
    }
    said.push(cutState("weapons", id, ["weapons"], null, null, false, "platelet")!.note);
    said.push(operatePiece(w, id, "weapons", "one", 0, 6).text, operatePiece(w, id, "weapons", "mendAll", null, 6).text, operate(w, id, "weapons").text, operate(w, id, "weapons").text);
    for (const text of said) if (typeof text === "string") assert.doesNotMatch(text, FIGHT);
    // the other cells with granules keep their words
    assert.equal(partName("weapons", false, "neutrophil"), "Капли с защитным оружием");
    assert.match(cutState("weapons", id, [], null, { left: 5, of: 6 }, false, "neutrophil")!.note!, /сражается слабее/);
  });

  it("and the model agrees: with them or without, the drop goes the same way", () => {
    const source = withPlatelet();
    const save = JSON.stringify(source.w.capture());
    const after = (cut: (w: World) => void) => {
      const w = new World(1);
      assert.ok(w.applyCapture(save));
      cut(w);
      run(w, 3);
      return JSON.stringify(w.capture(), (key, value) => (key === "lost" || key === "cuts" ? undefined : value));
    };
    const whole = after(() => {});
    assert.equal(after((w) => assert.ok(w.removePiece(source.id, "weapons", 2, 6))), whole);
    assert.equal(after((w) => assert.ok(w.removePart(source.id, "weapons"))), whole);
  });
});
