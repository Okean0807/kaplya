import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyReturn, returnRefusal, UV_DOSE, type Strength } from "../cell-lab/bridge.ts";
import { UV_MAX_DOSE } from "../sim/chemistry/phase20.ts";
import { fnv1a } from "../sim/lab/hash.ts";
import { World } from "../sim/world.ts";
import { readCellDetails } from "./inspect.ts";
import { XRAY_ACTIONS } from "./xray-actions.ts";
import { readXrayState, XRAY_COLOR, xrayReadings, type XrayState } from "./xray-state.ts";

const JARGON = /мРНК|АФК|трансляц|репарац|ЭПС|фаг|H₂O₂|Cu²⁺|каталаз|окислительн|[A-Za-z]/i;
const FULL: XrayState = {
  breaks: 12.4, repair: 0.5, mrna: { growth: 0.5, stress: 0.1, repair: 0.9, eps: 0, phage: 0.4 }, translation: 0.02, energy: 0.6,
  respiration: 0, light: 0.7, ros: 0.6, catalase: 0.4, damage: 0.3, phage: 0.4, prophage: false, activity: 1,
};
function start() {
  const w = new World(7);
  for (let i = 0; i < 60; i++) w.step(1 / 30);
  const cell = w.orgs.find((o) => !o.dead && o.domain === "prokaryote" && o.energy > 25 && !o.infection)!;
  w.selectedId = cell.id;
  return { w, cell };
}

describe("readings and quick actions of the X-ray", () => {
  it("plain readings and buttons have no term; the scientific view has them", () => {
    const plain = xrayReadings(FULL, false);
    for (const r of [...plain.cell, ...plain.mrna]) assert.doesNotMatch(`${r.label} ${r.value}`, JARGON);
    for (const a of XRAY_ACTIONS) for (const s of [0, 1, 2] as const) assert.doesNotMatch(`${a.label} ${a.hint(s, "prokaryote")} ${a.done}`, JARGON);
    const science = xrayReadings(FULL, true);
    assert.deepEqual(science.mrna.map((r) => r.label), ["Рост", "Стресс", "Репарация", "ЭПС", "Фаг"]);
    assert.ok(science.cell.some((r) => r.label === "Трансляция") && science.cell.some((r) => r.label === "АФК"));
  });

  it("rows that do not apply are left out, and every process has its own colour", () => {
    const ids = (s: XrayState) => xrayReadings(s, false).cell.map((r) => r.id);
    assert.ok(["light", "catalase", "phage"].every((id) => ids(FULL).includes(id)));
    assert.ok(["light", "catalase", "phage"].every((id) => !ids({ ...FULL, light: null, catalase: 0, phage: 0 }).includes(id)));
    const colors = Object.values(XRAY_COLOR);
    assert.equal(new Set(colors).size, colors.length);
  });

  it("each action reaches the model and shows in its reading", () => {
    const after = (id: string, strength: Strength, steps: number) => {
      const { w, cell } = start();
      const read = () => readXrayState(w, readCellDetails(w, cell.id)!)!;
      const before = read();
      const r = applyReturn(w, cell.id, XRAY_ACTIONS.find((a) => a.id === id)!.make(strength), false);
      assert.ok(r.ok, `${id}: ${r.text}`);
      for (let i = 0; i < steps; i++) w.step(1 / 30);
      return { before, now: read(), w };
    };
    const uv = after("uv", 1, 0);
    assert.ok(uv.now.breaks > uv.before.breaks + 15 && uv.now.ros > uv.before.ros);
    const feed = after("feed", 1, 0);
    assert.ok(feed.now.energy > feed.before.energy);
    const drug = after("antibiotic", 2, 90);
    assert.ok(drug.now.translation < drug.before.translation * 0.8, `${drug.before.translation} → ${drug.now.translation}`);
    for (const id of ["peroxide", "copper"]) {
      const hit = after(id, 2, 60);
      assert.ok(hit.now.ros > hit.before.ros, `${id} ${hit.before.ros} → ${hit.now.ros}`);
    }
    assert.ok(after("phage", 1, 0).w.microbes.capture() !== undefined);
  });

  it("the UV doses stay in the calibrated range; only the last one crosses the limit of death", () => {
    assert.ok(UV_DOSE[0] < 1 && UV_DOSE[1] <= 2 && UV_DOSE[2] > 2 && UV_DOSE[2] <= UV_MAX_DOSE);
  });

  it("a protocol closes every action with a reason and leaves the world bit-identical", () => {
    const { w, cell } = start();
    w.protocolLock = true;
    const digest = () => [fnv1a(JSON.stringify(w.capture())), w.rng.state];
    const before = digest();
    for (const a of XRAY_ACTIONS) {
      assert.match(returnRefusal(w, cell.id, a.make(2), false)!, /протокол/);
      assert.equal(applyReturn(w, cell.id, a.make(2), false).ok, false);
      assert.match(returnRefusal(start().w, cell.id, a.make(2), true)!, /опыт/);
    }
    assert.deepEqual(digest(), before);
  });
});
