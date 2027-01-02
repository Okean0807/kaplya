import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fnv1a } from "../sim/lab/hash.ts";
import { World } from "../sim/world.ts";
import { readCellDetails } from "./inspect.ts";
import { cellCard, NOT_COUNTED, readCellFacts } from "./xray-cards.ts";
import { CELL_PARTS, type CellPart } from "./xray-parts.ts";

const JARGON = /мРНК|рРНК|АФК|АТФ|ЭПС|ЭПР|CRISPR|фаг|трансляц|репарац|аллел|каталаз|мембран|вакуол|рибосом|цито|липид|фермент|[A-Za-z₂²⁺]/i;
const BANNED = /максимально реалистичн|научно точн|биологически реалистичн|полностью валидир/i;

function start() {
  const w = new World(7);
  for (let i = 0; i < 60; i++) w.step(1 / 30);
  return w;
}
const facts = (w: World, id: number) => readCellFacts(w, readCellDetails(w, id)!)!;

describe("cards of the parts", () => {
  it("every part has all three answers in both views; the plain one has no term and stays short", () => {
    const w = start();
    for (const o of w.orgs.filter((x) => !x.dead).slice(0, 12)) {
      const f = facts(w, o.id);
      for (const id of CELL_PARTS) {
        const plain = cellCard(id, f, false);
        const text = `${plain.what} ${plain.now} ${plain.broken}`;
        assert.doesNotMatch(text, JARGON, id);
        assert.doesNotMatch(text, BANNED, id);
        for (const line of [plain.what, plain.now, plain.broken]) assert.ok(line.length > 5 && line.length <= 110, `${id}: ${line.length} ${line}`);
        const science = cellCard(id, f, true);
        assert.ok(science.what && science.now && science.broken);
        assert.doesNotMatch(`${science.now} ${plain.now}`, /NaN|undefined|Infinity/);
      }
    }
  });

  it("parts that the model does not count say so and never claim a model answer", () => {
    const w = start();
    const f = facts(w, w.orgs.find((o) => !o.dead)!.id);
    const silent = CELL_PARTS.filter((id) => !cellCard(id, f, false).live);
    assert.deepEqual(silent, ["gasVesicles", "frustule", "pili", "nucleus", "macronucleus", "micronucleus", "nucleolus", "reticulum", "golgi", "carboxysome", "skeleton"]);
    for (const id of silent) {
      const c = cellCard(id, f, false);
      assert.equal(c.now, NOT_COUNTED);
      assert.equal(c.fromModel, false);
    }
  });

  it("the live line follows the cell", () => {
    const w = start();
    const o = w.orgs.find((x) => !x.dead && x.domain === "prokaryote")!;
    const now = (id: CellPart) => cellCard(id, facts(w, o.id), true).now;
    const ids: [CellPart, () => void][] = [
      ["nucleoid", () => (o.mol = { dna: 17, growth: 0, stress: 0, repair: 0, eps: 0, translation: 1 })],
      ["ribosomes", () => (o.mol!.translation = 0.11)],
      ["slime", () => (o.mol!.eps = 0.77)],
      ["membrane", () => (o.phys.damage = 1.1)],
      ["pumps", () => (o.phys.pathway = "alternative")],
      ["plasm", () => (o.energy = 13)],
      ["foodVacuole", () => (o.sated = 1)],
      ["thylakoids", () => ((o.photo = 0.8), (o.phys.limitLight = 0.42))],
      ["peroxisome", () => (o.genes!.catalase = 0.55)],
    ];
    for (const [id, change] of ids) {
      const before = now(id);
      change();
      assert.notEqual(now(id), before, id);
    }
  });

  it("reading a card leaves the world as it was", () => {
    const w = start();
    const digest = () => [fnv1a(JSON.stringify(w.capture())), w.rng.state];
    const before = digest();
    for (const o of w.orgs) if (!o.dead) for (const id of CELL_PARTS) cellCard(id, facts(w, o.id), true);
    assert.deepEqual(digest(), before);
  });
});
