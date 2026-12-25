import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { conditionOf, energyShare, type ConditionInput } from "./cell-condition.ts";
import { readCellDetails } from "./inspect.ts";
import { cellStatus } from "./plain-language.ts";
import { readXrayState } from "./xray-state.ts";

const calm = { toxin: 0, hypoxia: 0, osmotic: 0 };
const cell = (p: Partial<ConditionInput>): ConditionInput => ({ infection: null, physio: "active", readyToDivide: false, physiology: { damage: 0 }, energy: 60, stresses: calm, ...p });

describe("condition of a cell", () => {
  it("a hungry cell is not fine", () => {
    assert.equal(cellStatus(cell({ energy: 13.5 }), false).text, "В порядке");
    assert.equal(cellStatus(cell({ energy: 13.4 }), false).text, "Голодает");
    assert.equal(cellStatus(cell({ energy: 8.1 }), false).text, "Голодает");
    assert.equal(cellStatus(cell({ energy: 8 }), false).text, "Истощена");
    assert.equal(cellStatus(cell({ energy: 8 }), true).text, "Истощение, энергия 9 %");
  });

  it("names the most urgent trouble first", () => {
    const all = cell({
      infection: { lysogenic: false, latent: false, elapsed: 1 },
      physio: "stressed",
      physiology: { damage: 1.5 },
      stresses: { toxin: 1, hypoxia: 1, osmotic: 1 },
      energy: 2,
    });
    assert.equal(conditionOf(all), "infected");
    assert.equal(conditionOf({ ...all, infection: null }), "damaged");
    const whole = { ...all, infection: null, physiology: { damage: 0 } };
    assert.equal(conditionOf(whole), "poisoned");
    assert.equal(conditionOf({ ...whole, stresses: { ...calm, hypoxia: 1, osmotic: 1 } }), "hypoxic");
    assert.equal(conditionOf({ ...whole, stresses: { ...calm, osmotic: 1 } }), "salted");
    assert.equal(conditionOf({ ...whole, stresses: calm }), "exhausted");
    assert.equal(conditionOf({ ...whole, stresses: calm, energy: 50 }), "stressed");
    assert.equal(conditionOf(cell({ physio: "dormant", energy: 2 })), "resting");
  });

  it("the card and the section show the same energy", () => {
    const world = new World(3);
    const o = world.orgs[0]!;
    o.energy = 45;
    const d = readCellDetails(world, o.id);
    assert.ok(d);
    assert.equal(energyShare(d.energy), 0.5);
    assert.equal(readXrayState(world, d)?.energy, 0.5);
  });
});
