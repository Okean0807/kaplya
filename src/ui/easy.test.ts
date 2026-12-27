import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";
import { readBloodLook } from "./blood-look.ts";
import { EASY_SPEEDS, easyCell, loadMode, saveMode, saveWorld, worldChosen } from "./easy.ts";
import { easyPartText, easyXrayTitle } from "./easy-xray.ts";
import { applyEnvironmentProfile } from "./environment-profiles.ts";
import { readCellDetails } from "./inspect.ts";

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const broken = {
  getItem: () => {
    throw new Error("private mode");
  },
  setItem: () => {
    throw new Error("private mode");
  },
};

describe("«Чайник» and the choice of a world", () => {
  it("«Чайник» is the default and the choice is remembered", () => {
    const s = store();
    assert.equal(loadMode(s), "easy");
    saveMode(s, "science");
    assert.equal(loadMode(s), "science");
    saveMode(s, "easy");
    assert.equal(loadMode(s), "easy");
  });

  it("the start screen is asked until a world was chosen", () => {
    const s = store();
    assert.equal(worldChosen(s), false);
    saveWorld(s, "blood");
    assert.equal(worldChosen(s), true);
  });

  it("a browser that forbids storage does not break the screen", () => {
    assert.equal(loadMode(broken), "easy");
    assert.equal(worldChosen(broken), false);
    assert.doesNotThrow(() => (saveMode(broken, "science"), saveWorld(broken, "water")));
  });

  it("offers three speeds", () => assert.deepEqual([...EASY_SPEEDS], [1, 5, 20]));
});

describe("water and blood keep each other", () => {
  it("the pond comes back exactly after a visit to the blood, and the blood after the pond", () => {
    const w = new World(5);
    for (let i = 0; i < 60; i++) w.step(1 / 30);
    const water = JSON.stringify(w.capture());
    applyEnvironmentProfile(w, "plasma", { resetCommunity: true });
    for (let i = 0; i < 30; i++) w.step(1 / 30);
    const blood = JSON.stringify(w.capture());
    assert.ok(w.applyCapture(water));
    assert.equal(w.blood, null);
    assert.equal(w.mode, "sandbox");
    assert.equal(w.protocolLock, false);
    assert.equal(JSON.stringify(w.capture()), water);
    assert.ok(w.applyCapture(blood));
    assert.notEqual(w.blood, null);
    assert.equal(JSON.stringify(w.capture()), blood);
  });
});

describe("the small cell card", () => {
  const cell = () => {
    const w = new World(3);
    for (let i = 0; i < 30; i++) w.step(1 / 30);
    return readCellDetails(w, w.orgs[0]!.id)!;
  };
  const base = cell();
  const calm = { ...base, energy: 70, physio: "active" as const, infection: null, readyToDivide: false, physiology: { ...base.physiology, damage: 0 }, stresses: { hypoxia: 0, osmotic: 0, heat: 0, ph: 0, toxin: 0, nutrient: 0, wound: 0 } };

  it("speaks in plain words and never shows a number", () => {
    const cases = [
      [calm, "happy", "Сытая и довольна"],
      [{ ...calm, readyToDivide: true }, "happy", "Сытая, скоро поделится"],
      [{ ...calm, stresses: { ...calm.stresses, osmotic: 0.9 } }, "sad", "Щиплет от соли"],
      [{ ...calm, stresses: { ...calm.stresses, toxin: 0.9 } }, "sick", "Тошнит от яда"],
      [{ ...calm, physio: "dormant" as const }, "sleepy", "Спит: среда наладилась, скоро проснётся"],
      [{ ...calm, energy: 10 }, "sad", "Очень хочет есть"],
      [{ ...calm, physio: "stressed" as const, stresses: { ...calm.stresses, ph: 0.4 }, medium: { ...calm.medium, pH: 5 } }, "sad", "Щиплет от кислоты"],
      [{ ...calm, infection: { lysogenic: false, latent: false, elapsed: 1 } }, "sick", "Внутри вирус"],
    ] as const;
    for (const [d, face, text] of cases) {
      const c = easyCell(d, null);
      assert.deepEqual(c.mood, { face, text });
      assert.doesNotMatch([c.health.word, c.power.word, c.mood.text].join(" "), /\d|%|ДНК|pH/);
    }
    assert.equal(easyCell(calm, null).power.word, "Много");
    assert.equal(easyCell({ ...calm, energy: 5 }, null).power.low, true);
  });

  it("knows the plasma cells and only reads them", () => {
    const w = new World(8);
    startBlood(w, "malaria");
    const before = JSON.stringify(w.capture());
    const sick = [...w.blood!.disease.parasites.keys()][0]!;
    const c = easyCell(readCellDetails(w, sick)!, readBloodLook(w, sick));
    assert.equal(c.mood.face, "sick");
    assert.match(c.mood.text, /[Пп]аразит/);
    const well = w.orgs.find((o) => o.form === "erythrocyte" && !w.blood!.disease.parasites.has(o.id))!;
    assert.equal(easyCell(readCellDetails(w, well.id)!, readBloodLook(w, well.id)).mood.text, "Развозит кислород");
    assert.equal(JSON.stringify(w.capture()), before);
  });
});

describe("the simple X-ray", () => {
  it("names the opened cell, or says what happened to it", () => {
    const w = new World(4);
    const d = readCellDetails(w, w.orgs[0]!.id)!;
    assert.equal(easyXrayTitle(d, null, null).title, d.name);
    const lost = easyXrayTitle(d, null, { name: "Рябь", reason: "голод" });
    assert.ok(lost.gone && lost.note.includes("голод"));
    const text = easyPartText(w, "membrane", d, null)!;
    assert.ok(text.what.length > 10 && text.now.length > 0);
    startBlood(w, "healthy");
    const red = readCellDetails(w, w.orgs.find((o) => o.form === "erythrocyte")!.id)!;
    assert.equal(easyXrayTitle(red, null, null).title, "Красная клетка крови");
  });
});
