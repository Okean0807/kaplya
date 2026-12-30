import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";
import { hazePeak } from "./drop-env.ts";
import { bodyOf, CLEAR, sampleNow, sampleOf, WATER_TINTS, waterNow, type WaterTintId } from "./water-colors.ts";

const RENDER = readFileSync(new URL("../sim/render.ts", import.meta.url), "utf8");
const part = (from: string, to: string) => RENDER.slice(RENDER.indexOf(from), RENDER.indexOf(to));
const tint = (id: WaterTintId) => WATER_TINTS.find((t) => t.id === id)!;
/** Usual water without anything special. */
function calm(): World {
  const w = new World(4);
  Object.assign(w, { weather: "clear", silt: 0.06, organic: 0.24, flood: 0, sediment: 0.08, salt: 0.1, temp: 1, lightPower: 1 });
  return w;
}
const ids = (w: World, flat = true) => waterNow(w, flat)!.map((t) => t.id);

describe("the table of water colours repeats the picture", () => {
  it("has every water of `waterColors`, in the order of its rules", () => {
    const source = part("function waterColors(", "function skyColors(");
    const painted = [...source.matchAll(/return (\[[^\]]+\])/g)].map((m) => JSON.parse(m[1]!) as string[]).slice(1);
    const listed = WATER_TINTS.flatMap((t) => (t.body ? [t.body.join()] : []));
    assert.deepEqual(listed.sort(), painted.map((c) => c.join()).sort());
    for (const rule of ["world.silt > 0.55", "world.flood > 0.45", "world.organic > 0.55"]) assert.ok(source.includes(rule), rule);
    const w = calm();
    assert.deepEqual(bodyOf(w), CLEAR);
    for (const [change, body] of [[{ organic: 0.6 }, tint("green")], [{ flood: 0.5 }, tint("rain")], [{ silt: 0.6 }, tint("dust")], [{ weather: "snow" as const }, tint("cold")]] as const) {
      Object.assign(w, change);
      assert.deepEqual(bodyOf(w), body.body, "a later one of these rules is stronger");
    }
  });

  it("has the colour, the threshold and the strength of every wash", () => {
    const source = part("world.silt > 0.18", "env.dim * 0.36").replaceAll(" ", "") + "env.dim*0.36";
    const washes: [WaterTintId, string][] = [
      ["silt", "world.silt*0.24"], ["salt", "(world.salt-0.4)*0.14"], ["sediment", "(world.sediment-0.15)*0.25"], ["night", "amb.night*0.58"], ["warm", "amb.warm*0.17"],
      ["cold", "amb.frost*0.2"], ["acid", "env.acid*0.32"], ["base", "env.base*0.42"], ["airless", "env.dim*0.36"],
    ];
    for (const [id, power] of washes) assert.ok(source.includes(`rgba(${tint(id).wash!.rgb.join()},$\{${power}`), id);
    assert.ok(source.includes(`rgba(${tint("haze").wash!.rgb.join()},${tint("haze").wash!.most})`));
    // no wash of the picture is forgotten: nine with a colour of their own, the organic one, and five of the weather
    assert.equal(source.match(/rgba\(/g)!.length, washes.length + 1 + 5);
    for (const rule of ["world.silt>0.18", "world.organic>0.4", "world.salt>0.45", "world.sediment>0.15"]) assert.ok(source.includes(rule), rule);
  });

  it("says nothing of calm water and names each cause alone", () => {
    assert.deepEqual(ids(calm()), []);
    const cases: [WaterTintId, Partial<World>][] = [
      ["green", { organic: 0.5 }], ["green", { organic: 0.7 }], ["green", { weather: "bloom" }], ["rain", { weather: "rain" }], ["cold", { weather: "frost" }], ["cold", { temp: 0.6 }],
      ["warm", { temp: 1.4 }], ["warm", { weather: "drought" }], ["haze", { weather: "haze" }], ["silt", { silt: 0.3 }], ["sediment", { sediment: 0.5 }],
      ["night", { lightPower: 0.2 }], ["salt", { salt: 0.6 }], ["ground", { substrate: "biofilm" }],
    ];
    for (const [id, change] of cases) assert.deepEqual(ids(Object.assign(calm(), change)), [id], JSON.stringify(change));
    assert.deepEqual(new Set(ids(Object.assign(calm(), { weather: "dust" as const }))), new Set(["dust", "haze"]));
  });

  it("sees the acid, the base, the lack of oxygen and the three poisons of the water", () => {
    const w = calm();
    for (const [pH, o2, id] of [[5.4, 0.3, "acid"], [9.6, 0.3, "base"], [7.4, 0.06, "airless"]] as const) {
      const seen = new Proxy(w.chemicals, { get: (o, k) => (k === "pHMean" ? () => pH : k === "oxygen" ? { mean: () => o2 } : (v => (typeof v === "function" ? v.bind(o) : v))(Reflect.get(o, k))) });
      const twin = new Proxy(w, { get: (o, k) => (k === "chemicals" ? seen : Reflect.get(o, k)) });
      assert.deepEqual(ids(twin), [id]);
    }
    for (const id of ["antibiotic", "copper", "peroxide"] as const) {
      const p = calm();
      assert.equal(hazePeak(p, id), 0);
      assert.equal(p.chemicals.anyField(id), undefined, "the question makes no field");
      p.chemicals.ensureLazy(id).values.fill(0.4);
      assert.deepEqual(ids(p), [id]);
      assert.ok(hazePeak(p, id) > 0.1 && hazePeak(p, id) <= 0.5);
    }
  });

  it("the volume view does not promise what only the flat one draws", () => {
    const w = Object.assign(calm(), { silt: 0.4, lightPower: 0.2 });
    assert.deepEqual(ids(w, true), ["night", "silt"]);
    assert.deepEqual(ids(w, false), ["night"]);
  });

  it("is empty in blood, has a sample for every line and writes nothing to the drop", () => {
    const b = new World(3);
    startBlood(b, "healthy");
    assert.equal(waterNow(b, true), null);
    assert.equal(new Set(WATER_TINTS.map(sampleOf)).size, WATER_TINTS.length);
    const w = Object.assign(calm(), { temp: 1.4 });
    const before = JSON.stringify(w.capture());
    assert.ok(sampleNow(w, true).includes("226, 118, 30"));
    for (const t of WATER_TINTS) {
      assert.doesNotMatch(t.now?.(w) ?? "", /NaN|undefined/, t.id);
      for (const text of [...t.why, ...t.back]) assert.ok(text.length > 3 && !text.includes(": "), text);
    }
    assert.equal(JSON.stringify(w.capture()), before);
  });
});
