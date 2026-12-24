import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { stepPhysio } from "../sim/microbial/dormancy.ts";
import { World } from "../sim/world.ts";
import { readCellDetails } from "./inspect.ts";
import { cellCard, readCellFacts } from "./xray-cards.ts";
import { readBody } from "./xray-rest.ts";

const resting = () => {
  const w = new World(7);
  const o = w.orgs.find((x) => !x.dead)!;
  Object.assign(o, { dormant: true, physio: "dormant", revivalLeft: 0, energy: 60 });
  return { w, o };
};

describe("rest of a cell", () => {
  it("the armour opens with the clock of the model, from closed to open", () => {
    const { o } = resting();
    assert.deepEqual(readBody(o), { cyst: true, waking: 0, wakeSeconds: 0, osmotic: Math.min(1, o.osmoticHurt), mates: 0 });
    const calm = () => stepPhysio(Object.assign(o, { energy: 60, heatHurt: 0, chillHurt: 0, thirst: 0, radHurt: 0, osmoticHurt: 0 }), false, 0.1, () => 0);
    let last = -1;
    let steps = 0;
    while (o.dormant && steps++ < 100) {
      calm();
      if (!o.dormant) break;
      const now = readBody(o).waking;
      assert.ok(now >= last && now <= 1);
      last = now;
    }
    assert.ok(steps > 10 && steps < 60 && last > 0.9, `${steps} ${last}`);
    assert.equal(readBody(o).cyst, false);
  });

  it("a failed start closes it again, and the card says what goes on", () => {
    const { w, o } = resting();
    const card = () => cellCard("cystWall", readCellFacts(w, readCellDetails(w, o.id)!)!, false).now;
    assert.match(card(), /спит/);
    Object.assign(o, { physio: "reviving", revivalLeft: 1.2 });
    assert.match(card(), /просыпается, ещё около 2 с/);
    Object.assign(o, { physio: "dormant", revivalLeft: 2.5 });
    assert.equal(readBody(o).waking, 0);
    assert.match(card(), /спит/);
  });

  it("the osmotic load comes from the cell", () => {
    const { o } = resting();
    o.osmoticHurt = 0.4;
    assert.equal(readBody(o).osmotic, 0.4);
    o.osmoticHurt = 1.3;
    assert.equal(readBody(o).osmotic, 1);
  });
});
