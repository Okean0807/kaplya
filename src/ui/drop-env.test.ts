import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";
import { badgesOf, EnvLook, type Factor, type FactorId, MAX_BADGES, pulseKey, readFactors, sleepReason } from "./drop-env.ts";
import { DropFx, ambienceOf } from "./drop-fx.ts";
import { easyCell } from "./easy.ts";
import { actWithTool, applyElement, type EasyTool } from "./easy-tools.ts";
import { readCellDetails } from "./inspect.ts";

const SPOTS = [[500, 500], [430, 460], [570, 540], [460, 570], [560, 430]] as const;
const DT = 1 / 30;
const run = (w: World, seconds: number) => {
  for (let i = 0; i < seconds * 30; i++) w.step(DT);
};
const all = (w: World, tool: Exclude<EasyTool, { kind: "toy" }>, times = 1) => {
  for (let i = 0; i < times; i++) for (const [x, y] of SPOTS) actWithTool(w, tool, { x, y }, false);
};
const get = (w: World, id: FactorId): Factor => readFactors(w).find((f) => f.id === id)!;
const names = (w: World) => badgesOf(readFactors(w)).map((f) => f.badge);
const flask = (id: "salt" | "acid" | "base" | "antibiotic" | "copper") => ({ kind: "flask", id }) as const;
const blood = () => {
  const w = new World(3);
  startBlood(w, "healthy");
  return w;
};

describe("the pulse of the drop", () => {
  it("fresh water and healthy blood are calm: six scales, no badge, no advice", () => {
    for (const w of [new World(2), blood()]) {
      const factors = readFactors(w);
      assert.equal(factors.length, 6);
      assert.deepEqual(badgesOf(factors), []);
      for (const f of factors) {
        assert.ok(f.at >= f.band[0] && f.at <= f.band[1], f.id);
        assert.equal(f.word, "норма");
        assert.equal(f.fix, null);
      }
    }
  });

  it("each flask of the water shows its own badge, and the advice names a tool that helps", () => {
    const cases = [
      [flask("salt"), 2, "salt", "Соль", /Дождь/, (w: World) => applyElement(w, "rain")],
      [flask("acid"), 4, "ph", "Кисло", /Щёлочь/, (w: World) => all(w, flask("base"), 4)],
      [flask("base"), 8, "ph", "Щёлочь", /Кислоту/, (w: World) => all(w, flask("acid"), 6)],
      [flask("antibiotic"), 1, "poison", "Антибиотик", /Дожд/, (w: World) => applyElement(w, "rain")],
      [flask("copper"), 1, "poison", "Яд", /Дожд/, (w: World) => applyElement(w, "rain")],
    ] as const;
    for (const [tool, times, id, badge, fix, cure] of cases) {
      const w = new World(2);
      all(w, tool, times);
      run(w, tool.id === "base" ? 9 : 5);
      const f = get(w, id);
      assert.equal(f.badge, badge);
      assert.match(f.fix!, fix);
      assert.ok(names(w).includes(badge));
      cure(w);
      run(w, 2);
      const after = get(w, id);
      assert.ok(after.severity < f.severity || after.side !== f.side, `${badge}: ${f.severity} -> ${after.severity}`);
    }
  });

  it("heat, frost, thin water and hunger are told apart", () => {
    const w = new World(2);
    applyElement(w, "heat");
    assert.equal(get(w, "heat").badge, "Жара");
    applyElement(w, "heat");
    assert.equal(get(w, "heat").side, 0);
    applyElement(w, "frost");
    assert.equal(get(w, "heat").badge, "Мороз");
    assert.match(get(w, "heat").fix!, /выключи Мороз/);
    applyElement(w, "frost");
    assert.equal(get(w, "heat").side, 0);
    w.weather = "frost";
    assert.match(get(w, "heat").fix!, /нажми Жару .* или подожди/);
    const airy = new World(2);
    applyElement(airy, "rain");
    applyElement(airy, "rain");
    // rain brings the gases of the air (A059); under a cover it only thins the water
    assert.ok(!names(airy).includes("Мало O₂") && names(airy).includes("Мало еды"));
    const thin = new World(2);
    thin.exchange = "closed";
    applyElement(thin, "rain");
    applyElement(thin, "rain");
    assert.ok(names(thin).includes("Мало O₂") && names(thin).includes("Мало еды"));
  });

  it("the blood shows storm, fever, toxins, acid and a lack of red cells", () => {
    const w = blood();
    for (const [x, y] of SPOTS.slice(0, 3)) actWithTool(w, { kind: "clinic", id: "sepsis" }, { x, y }, false);
    run(w, 15);
    for (const badge of ["Шторм", "Лихорадка", "Токсины"]) assert.ok(names(w).includes(badge), badge);
    assert.ok(badgesOf(readFactors(w)).length <= MAX_BADGES);
    const storm = get(w, "storm").severity;
    all(w, { kind: "clinic", id: "steroid" });
    all(w, { kind: "clinic", id: "cooler" });
    run(w, 3);
    assert.ok(get(w, "storm").severity < storm);
    assert.equal(get(w, "heat").side, 0);

    const sour = blood();
    for (let i = 0; i < 30; i++) sour.orgs.filter((o) => o.form === "erythrocyte").slice(0, 1).forEach((o) => sour.removeCell(o.id));
    assert.equal(get(sour, "redcells").badge, "Мало эритроцитов");
    assert.match(get(sour, "redcells").fix!, /Переливание/);
    sour.chemicals.pH.fill(7.2);
    assert.equal(get(sour, "ph").badge, "Закисление");
    sour.chemicals.oxygen.addUniform(-0.6);
    assert.equal(get(sour, "oxygen").badge, "Мало O₂");
  });

  it("the worst goes first and only four are shown", () => {
    const f = (id: FactorId, severity: number): Factor => ({ id, name: "", icon: "drop", at: 0, level: 0.5, band: [0, 1], side: severity > 0 ? 1 : 0, severity, word: "", badge: id, fix: "" });
    const list = [f("food", 0.9), f("salt", 0.3), f("ph", 0), f("heat", 0.5), f("poison", 0.9), f("oxygen", 0.4)];
    assert.deepEqual(badgesOf(list).map((b) => b.id), ["poison", "food", "heat", "oxygen"]);
  });

  it("the key of the interface rests while nothing visible changes", () => {
    const w = new World(2);
    const key = pulseKey(readFactors(w));
    w.step(DT);
    assert.equal(pulseKey(readFactors(w)), key);
    all(w, flask("salt"), 2);
    assert.notEqual(pulseKey(readFactors(w)), key);
  });
});

describe("why a cell sleeps", () => {
  const w = new World(3);
  run(w, 1);
  const base = readCellDetails(w, w.orgs[0]!.id)!;
  const calm = { hypoxia: 0, osmotic: 0, heat: 0, ph: 0, toxin: 0, nutrient: 0, wound: 0 };
  const asleep = { ...base, physio: "dormant" as const, energy: 60, infection: null, stresses: calm, physiology: { ...base.physiology, drugHold: false } };
  const sky = { weather: "clear", salt: 0.18 };

  it("a grazer in a hungry cyst (A083) says that food is short, and names no drug", () => {
    const w = new World(7);
    const o = w.orgs.find((x) => x.graze > 0.45 && x.photo < 0.45)!;
    for (const x of w.orgs) if (x.photo >= 0.45) x.dead = true;
    o.energy = 10;
    for (let i = 0; i < 4; i++) w.step(0.05);
    const d = readCellDetails(w, o.id)!;
    assert.ok(d.dormant && d.physiology.hungrySleep && !d.physiology.drugHold);
    assert.equal(d.physioLabel, "Циста (покой)");
    assert.deepEqual(easyCell(d, null, { weather: "clear", salt: 0.18 }).mood, { face: "sleepy", text: "Спит: мало еды — покорми каплю" });
  });

  it("names what is wrong around the cell", () => {
    const m = asleep.medium;
    const cases = [
      [asleep, sky, "Спит: среда наладилась, скоро проснётся"],
      [asleep, { ...sky, salt: 0.7 }, "Спит: слишком солёно — разбавь дождём"],
      [{ ...asleep, medium: { ...m, solids: 0.7 } }, sky, "Спит: слишком солёно — разбавь дождём"],
      [asleep, { weather: "drought", salt: 0.5 }, "Спит: слишком солёно — разбавь дождём"],
      [asleep, { ...sky, weather: "frost" }, "Спит: слишком холодно"],
      [{ ...asleep, medium: { ...m, temperatureC: 5 } }, sky, "Спит: слишком холодно"],
      [{ ...asleep, medium: { ...m, temperatureC: 34 }, stresses: { ...calm, heat: 0.9 } }, sky, "Спит: слишком жарко"],
      [{ ...asleep, medium: { ...m, antibiotic: 0.2 } }, sky, "Спит: в воде яд или лекарство"],
      [{ ...asleep, stresses: { ...calm, toxin: 0.8 } }, sky, "Спит: в воде яд или лекарство"],
      [{ ...asleep, physiology: { ...asleep.physiology, drugHold: true } }, sky, "Спит: в воде яд или лекарство"],
      [{ ...asleep, physiology: { ...asleep.physiology, hungrySleep: true } }, sky, "Спит: мало еды — покорми каплю"],
      [{ ...asleep, medium: { ...m, antibiotic: 0.2 }, physiology: { ...asleep.physiology, hungrySleep: true } }, sky, "Спит: в воде яд или лекарство"],
      [{ ...asleep, stresses: { ...calm, hypoxia: 0.9 } }, sky, "Спит: не хватает кислорода"],
      [{ ...asleep, stresses: { ...calm, nutrient: 0.9 } }, sky, "Спит: мало еды — покорми каплю"],
      [{ ...asleep, energy: 2 }, sky, "Спит: мало еды — покорми каплю"],
      [{ ...asleep, medium: { ...m, pH: 4.5 }, stresses: { ...calm, ph: 0.8 } }, sky, "Спит: слишком кисло"],
      [{ ...asleep, physio: "reviving" as const, stresses: { ...calm, nutrient: 0.9 } }, sky, "Спит: среда наладилась, скоро проснётся"],
    ] as const;
    for (const [d, s, text] of cases) {
      assert.equal(sleepReason(d, s), text);
      assert.deepEqual(easyCell(d, null, s).mood, { face: "sleepy", text });
    }
  });

  it("a real drop: salt puts cells to sleep and the card says so", () => {
    const salty = new World(2);
    all(salty, flask("salt"), 3);
    run(salty, 4);
    const sleeper = salty.orgs.find((o) => o.physio === "dormant" && !o.infection);
    assert.ok(sleeper);
    assert.match(easyCell(readCellDetails(salty, sleeper.id)!, null, salty).mood.text, /солёно/);
  });
});

describe("the look of the medium", () => {
  it("acid, base, haze and lack of oxygen are seen; a usual drop is clear", () => {
    const look = (w: World) => {
      const e = new EnvLook();
      e.update(w, 0);
      return e;
    };
    const usual = look(new World(2));
    assert.deepEqual([usual.acid, usual.base, usual.dim, usual.hazy], [0, 0, 0, false]);
    assert.ok(usual.air > 0);
    const sour = new World(2);
    all(sour, flask("acid"), 4);
    run(sour, 5);
    assert.ok(look(sour).acid > 0.2);
    const poisoned = new World(2);
    actWithTool(poisoned, flask("copper"), { x: 500, y: 500 }, false);
    const haze = look(poisoned);
    const alpha = [...haze.haze].filter((_, i) => i % 4 === 3);
    assert.ok(haze.hazy && Math.max(...alpha) > 40);
    assert.ok(alpha.filter((a) => a === 0).length > 100, "the haze is local");
    const thin = new World(2);
    thin.exchange = "closed";
    applyElement(thin, "rain");
    applyElement(thin, "rain");
    assert.ok(look(thin).dim > 0.2 && look(thin).air === 0);
  });

  it("asks the model four times a second and glides between", () => {
    const w = new World(2);
    const e = new EnvLook();
    e.update(w, 0);
    all(w, flask("copper"));
    e.update(w, 100);
    assert.equal(e.hazy, false);
    e.update(w, 260);
    assert.equal(e.hazy, true);
    const air = e.air;
    w.chemicals.oxygen.addUniform(-0.7);
    e.update(w, 520);
    assert.ok(e.air < air && e.air > 0);
  });

  it("salt grows along the edge step by step, and bubbles need oxygen", () => {
    const fx = new DropFx();
    const calm = { temp: 1, lightPower: 1, weather: "clear" as const, blood: null };
    const crystals = (salt: number) => fx.sprites(ambienceOf({ ...calm, salt }), 1000, 400).filter((s) => s.shape === "crystal").length;
    assert.equal(crystals(0.2), 0);
    assert.ok(crystals(0.36) > 0 && crystals(0.36) < crystals(0.46) && crystals(0.46) < crystals(0.62));
    const seen = () => Array.from({ length: 40 }, (_, i) => fx.sprites(ambienceOf({ ...calm, salt: 0.2 }), i * 700, 400).length).reduce((a, b) => a + b);
    assert.equal(seen(), 0);
    fx.env.update(new World(2), 0);
    assert.ok(seen() > 0);
  });

  it("only reads: a drop that is watched goes on exactly like one that is not", () => {
    for (const make of [() => new World(4), blood]) {
      const a = make();
      const b = make();
      const e = new EnvLook();
      for (let i = 0; i < 90; i++) {
        a.step(DT);
        b.step(DT);
        e.update(a, i * 260);
        badgesOf(readFactors(a));
        sleepReason(readCellDetails(a, a.orgs[i % a.orgs.length]!.id)!, a);
      }
      assert.equal(JSON.stringify(a.capture()), JSON.stringify(b.capture()));
      assert.deepEqual(a.rng.state, b.rng.state);
    }
  });
});
