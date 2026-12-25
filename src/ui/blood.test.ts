import { cellOfLines, xrayTap } from "./xray-target.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countForm } from "../sim/blood/blood.ts";
import { parasitemia } from "../sim/blood/disease.ts";
import { countBlasts } from "../sim/blood/leukemia.ts";
import { advancePond } from "../sim/perf/clock.ts";
import { World } from "../sim/world.ts";
import { ATLAS, BLOOD_ABSENT } from "./atlas.ts";
import { applyTreatment, BLOOD_CARD, BLOOD_SCENARIOS, bloodReadings, startBlood, STRENGTHS, treatmentLevel, TREATMENTS } from "./blood.ts";
import { BLOOD_NAME, BLOOD_NOTE, bloodFamilies, bloodLineageName, bloodRows, readBloodLook } from "./blood-look.ts";

const state = (w: World) => JSON.stringify(w.capture());
const BANNED = /научно точно|биологически реалистично|полностью валидировано|физически (точн|реалистичн)|как в природе/i;
const JARGON = /[A-Za-z]{3,}|фаг(?!о)|лизис|фагоцит|цитокин|антител|паразитем|гликолиз|апоптоз/i;

describe("«Капля крови» in the interface", () => {
  it("time runs in the drop: the frame clock steps it, and the protocol lock stays", () => {
    const w = new World(3);
    startBlood(w, "healthy");
    assert.equal(w.protocolLock, true);
    const before = w.time;
    assert.ok(advancePond(w, 0.5, 0, "full").steps > 0);
    assert.ok(w.time > before);
  });

  it("every start makes a plasma drop with what it names", () => {
    for (const s of BLOOD_SCENARIOS) {
      const w = new World(3);
      startBlood(w, s.id);
      assert.ok(w.blood, s.id);
      assert.ok(countForm(w, "erythrocyte") >= 20, s.id);
      if (s.id === "bacteria") assert.ok(countForm(w, "bacterium") > 0);
      if (s.id === "malaria") assert.ok(parasitemia(w) > 0);
      if (s.id === "helperVirus" || s.id === "macrophageVirus") assert.ok(w.blood.adaptive.particles.length > 0);
      if (s.id === "leukemia") assert.ok(countBlasts(w) > 0);
      else assert.equal(countBlasts(w), 0);
    }
  });

  it("a family of the drop is called by the kind of its cells", () => {
    const w = new World(3);
    startBlood(w, "healthy");
    const red = w.orgs.find((o) => o.form === "erythrocyte")!;
    assert.equal(bloodLineageName(w, red.lineage, false), "Красная клетка крови");
    assert.equal(bloodLineageName(new World(3), 1, false), null);
  });

  it("«Живые виды» shows one row for each kind of plasma cell, with all its cells", () => {
    const w = new World(3);
    startBlood(w, "healthy");
    w.step(1 / 30);
    const lines = w.snapshot().lineages;
    const before = state(w);
    const rows = bloodFamilies(w, lines, false)!;
    assert.equal(state(w), before);
    assert.deepEqual(rows.map((r) => r.name).sort(), ["erythrocyte", "macrophage", "neutrophil", "helper", "killer", "bcell"].map((f) => BLOOD_NAME[f as "helper"][0]).sort());
    assert.equal(rows[0]!.count, countForm(w, "erythrocyte"));
    assert.equal(rows.reduce((s, r) => s + r.count, 0), w.orgs.filter((o) => !o.dead).length);
    assert.equal(bloodFamilies(new World(3), lines, false), null);
  });

  it("with the X-ray open, a tap or a row of «Живые виды» moves the section to another cell", () => {
    const w = new World(3);
    startBlood(w, "leukemia");
    w.step(1 / 30);
    const of = (form: string) => w.orgs.filter((o) => !o.dead && o.form === form);
    const red = of("erythrocyte")[0]!;
    const cell = (id: number) => ({ target: { type: "cell" as const, id }, off: 0, r: 5 });
    const speck = { target: { type: "speck" as const, speck: { kind: "mineral" as const, item: {} as never } }, off: 0, r: 1 };
    const big = of("macrophage")[0]!;
    assert.deepEqual(xrayTap([speck, cell(red.id), cell(big.id)], red.id), { type: "cell", id: big.id });
    assert.equal(xrayTap([speck, cell(red.id)], red.id), null);
    const before = state(w);
    const rows = bloodFamilies(w, w.snapshot().lineages, false)!;
    for (const form of ["macrophage", "blast"] as const) {
      const row = rows.find((r) => r.name === BLOOD_NAME[form][0])!;
      const got = cellOfLines(w, row.ids, red.id)!;
      assert.equal(w.find(got)!.form, form);
      const next = cellOfLines(w, row.ids, got)!;
      assert.ok(of(form).length === 1 ? next === got : next !== got);
    }
    assert.equal(cellOfLines(w, [], red.id), null);
    assert.equal(state(w), before);
  });

  it("a treatment is set at one of three strengths, by the model's own functions", () => {
    const w = new World(3);
    startBlood(w, "leukemia");
    assert.deepEqual(STRENGTHS, ["нет", "слабо", "средне", "сильно"]);
    for (const t of TREATMENTS) applyTreatment(w, t.id, 2);
    assert.equal(treatmentLevel(w, "antibiotic"), 2);
    assert.equal(treatmentLevel(w, "antimalarial"), 2);
    assert.equal(treatmentLevel(w, "carT"), 2);
    assert.ok(w.blood!.leukemia.books.chemoIn > 0);
    const water = new World(3);
    const before = state(water);
    for (const t of TREATMENTS) applyTreatment(water, t.id, 3);
    assert.equal(state(water), before);
  });

  it("readings and cards only read the drop", () => {
    const w = new World(3);
    startBlood(w, "malaria");
    for (let i = 0; i < 20; i++) w.step(1 / 30);
    const before = state(w);
    const rng = w.rng.state;
    assert.ok(bloodReadings(w).some((r) => r.id === "parasite"));
    for (const o of w.orgs.slice(0, 20)) {
      const look = readBloodLook(w, o.id);
      if (look) assert.ok(bloodRows(look, false).length >= 3);
    }
    assert.equal(state(w), before);
    assert.equal(w.rng.state, rng);
    assert.deepEqual(bloodReadings(new World(3)), []);
  });

  it("plain words are free of terms, and no dose is named anywhere", () => {
    const plain = [
      ...BLOOD_SCENARIOS.flatMap((s) => [s.name[0], s.note[0]]),
      ...TREATMENTS.flatMap((t) => [t.name[0], t.note[0]]),
      ...Object.values(BLOOD_NAME).map((n) => n[0]),
      ...Object.values(BLOOD_NOTE).map((n) => n[0]),
      ...BLOOD_CARD.plain,
      ...ATLAS.concat(BLOOD_ABSENT).filter((e) => e.id.startsWith("blood-") || e.absent).flatMap((e) => [e.name[0], e.text[0], e.origin?.[0] ?? ""]),
    ];
    for (const text of plain) assert.doesNotMatch(text.replace(/CAR-T|BiTE|3D/g, ""), JARGON, text);
    const all = [...plain, ...BLOOD_SCENARIOS.flatMap((s) => [s.name[1], s.note[1]]), ...TREATMENTS.flatMap((t) => [t.name[1], t.note[1]]), ...BLOOD_CARD.science];
    for (const text of all) {
      assert.doesNotMatch(text, BANNED, text);
      assert.doesNotMatch(text, /\d\s*(мг|мкг|ед\.)/i, text);
    }
    assert.match(BLOOD_CARD.plain.join(" "), /не медицинский совет/);
    assert.match(BLOOD_CARD.science.join(" "), /A036.*A037/s);
    assert.match(BLOOD_CARD.plain.join(" "), /костного мозга нет/);
  });

  it("what the model does not work out is marked absent: not sown, not drawn", () => {
    assert.deepEqual(BLOOD_ABSENT.map((e) => e.id), ["platelets", "clotting", "complement"]);
    for (const e of BLOOD_ABSENT) assert.ok(e.absent && !e.sow && !e.model && e.origin);
    for (const e of ATLAS.filter((x) => x.id.startsWith("blood-"))) assert.ok(!e.sow && e.origin, e.id);
  });
});
