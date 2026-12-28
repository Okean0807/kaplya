import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { enableBlood } from "../sim/blood/blood.ts";
import { CX, CY, World } from "../sim/world.ts";
import { ActivityBook, type CellFlow } from "../sim/world/activity.ts";
import { speciesByName } from "../sim/world/species21.ts";
import type { FxShape } from "./drop-fx.ts";
import { FORMULA_TEXT, FX_SHAPES, isEmote } from "./fx-paint.ts";
import { DARK, DOING_TEXT, doingOf, doingText, FLOWS, LifeFlows, loadFlows, MAX_FLOW_SPRITES, saveFlows, type PutFlow } from "./life-flows.ts";

const DT = 1 / 20;
function drop(who: Record<string, number>, light = 1.2): World {
  const w = new World(4);
  let k = 0;
  const all = Object.values(who).reduce((a, b) => a + b, 0);
  for (const [id, n] of Object.entries(who))
    for (let i = 0; i < n; i++, k++) {
      const a = k * 2.399;
      const r = Math.sqrt((k + 0.5) / all) * 300;
      w.sow(speciesByName(id)!, CX + Math.cos(a) * r, CY + Math.sin(a) * r);
    }
  w.holdSky("light");
  w.activity = new ActivityBook();
  run(w, 10, light);
  return w;
}
function run(w: World, steps: number, light: number) {
  for (let i = 0; i < steps; i++) {
    w.lightPower = light;
    w.step(DT);
  }
}
/** What is painted around a cell after the picture has settled. */
function seen(w: World, id: number, detail = 1): Map<FxShape, number> {
  const f = new LifeFlows();
  const got = new Map<FxShape, number>();
  const put: PutFlow = (shape) => got.set(shape, (got.get(shape) ?? 0) + 1);
  for (let now = 0; now < 4000; now += 50) {
    f.frame(w, now);
    if (now > 2000) f.paint(id, detail, 0.05, now, put);
  }
  return got;
}
const alive = (w: World, fits: (o: World["orgs"][number]) => boolean) => w.orgs.filter((o) => !o.dead && fits(o));

describe("flows of life", () => {
  it("CO₂ goes in and O₂ goes out of an alga only in the light", () => {
    const w = drop({ spore: 10 });
    const alga = alive(w, (o) => o.photo > 0.5 && !o.dormant).find((o) => w.activity!.read(o.id)!.oxygen > 1e-5)!;
    assert.equal(doingText(w, alga.id), DOING_TEXT.photo);
    const day = seen(w, alga.id);
    assert.ok((day.get("bubble") ?? 0) > 0 && (day.get("mote") ?? 0) > 0);
    run(w, 10, 0.2);
    assert.ok(w.lightPower < DARK);
    assert.notEqual(doingText(w, alga.id), DOING_TEXT.photo);
    assert.equal(seen(w, alga.id).get("bubble") ?? 0, 0);
  });

  it("cleaning is shown only when the drug is really destroyed", () => {
    const w = drop({ cleaner: 6 });
    const c = alive(w, (o) => o.form === "cleaner" && !o.dormant)[0]!;
    assert.notEqual(doingText(w, c.id), DOING_TEXT.clean);
    const pure = seen(w, c.id);
    assert.ok(!pure.has("tablet") && !pure.has("cloud"), "no halo in clean water");
    w.chemicals.addSubstanceUniform("antibiotic", 0.15 * w.geometry.volumeUl, w.geometry.volumeUl);
    run(w, 4, 1);
    assert.equal(doingText(w, c.id), DOING_TEXT.clean);
    const busy = seen(w, c.id);
    assert.ok(busy.has("tablet") && busy.has("cloud"));
  });

  it("a sleeping cell has the sign of rest and no flows", () => {
    const w = drop({ scavenger: 6 });
    const o = alive(w, () => true)[0]!;
    o.dormant = true;
    assert.equal(doingText(w, o.id), "Спит — экономит силы");
    assert.deepEqual([...seen(w, o.id).keys()], ["sleep"]);
  });

  it("a decomposer gives minerals back; a cell with nothing to tell shows nothing", () => {
    const w = drop({ scavenger: 10 });
    const o = alive(w, (x) => x.scavenge > 0.5 && !x.dormant).find((x) => w.activity!.read(x.id)!.minerals > 1e-6)!;
    assert.ok(seen(w, o.id).has("shard"));
    const idle: CellFlow = { ...w.activity!.read(o.id)! };
    for (const k of ["photo", "food", "breath", "oxygen", "carbon", "drug", "slime", "copper", "minerals"] as const) idle[k] = 0;
    Object.assign(w.activity!.of(o.id), idle, { ateAt: -1, sipAt: -1, shield: false });
    assert.equal(doingOf(w, o, w.activity!.read(o.id)!), "search");
    assert.equal(seen(w, o.id).size, 0);
  });

  it("slime against copper, a meal and a virus have words of their own", () => {
    const w = drop({ scavenger: 4 });
    const o = alive(w, () => true)[0]!;
    const f: CellFlow = { photo: 0, food: 0, breath: 0, oxygen: 0, carbon: 0, drug: 0, slime: 6e-7, copper: 1e-7, shield: true, minerals: 0, ateAt: -1, prey: -1, sipAt: -1, giver: -1, at: w.time };
    assert.equal(DOING_TEXT[doingOf(w, o, f)], "Строит защитную слизь против меди");
    assert.equal(doingOf(w, o, { ...f, copper: 0, shield: false, minerals: 0 }), "slime");
    assert.equal(doingOf(w, o, { ...f, ateAt: w.time - 0.3, prey: 7 }), "digest");
    assert.equal(doingOf(w, o, { ...f, slime: 0, food: 0.5 }), "feed");
    o.infection = { elapsed: 1, lysogenic: false, genome: { latent: 4 } } as never;
    assert.equal(doingOf(w, o, f), "ill");
  });

  it("the overview has a few accents and the frame has a limit at 200+ cells", () => {
    const w = drop({ spore: 90, scavenger: 70, cleaner: 60 });
    w.chemicals.addSubstanceUniform("antibiotic", 0.15 * w.geometry.volumeUl, w.geometry.volumeUl);
    run(w, 3, 1.2);
    const cells = alive(w, () => true);
    assert.ok(cells.length >= 200);
    const flows = new LifeFlows();
    const paint = (detail: number, from: number) => {
      let sprites = 0;
      const shown = new Set<number>();
      let id = 0;
      const put: PutFlow = () => {
        sprites++;
        shown.add(id);
      };
      let most = 0;
      let cost = 0;
      for (let now = from; now < from + 3000; now += 50) {
        sprites = 0;
        const t = performance.now();
        flows.frame(w, now);
        for (const o of cells) flows.paint((id = o.id), detail, 0.1, now, put);
        cost += performance.now() - t;
        most = Math.max(most, sprites);
      }
      return { most, shown: shown.size, cost: cost / 60 };
    };
    const far = paint(0, 0);
    assert.ok(far.shown > 0 && far.shown <= 40, `${far.shown}`);
    assert.ok(far.most < 80, `${far.most}`);
    const near = paint(1, 5000);
    assert.ok(near.most > far.most && near.most <= MAX_FLOW_SPRITES, `${near.most}`);
    assert.ok(near.cost < 4, `${near.cost} ms a frame`);
  });

  it("only reads: the save and the next steps are the same", () => {
    const [a, b] = [drop({ spore: 8, cleaner: 4 }), drop({ spore: 8, cleaner: 4 })];
    for (const o of a.orgs) seen(a, o.id);
    assert.equal(JSON.stringify(a.capture()), JSON.stringify(b.capture()));
    run(a, 5, 1);
    run(b, 5, 1);
    assert.equal(JSON.stringify(a.capture()), JSON.stringify(b.capture()));
  });

  it("turned off or in blood it paints nothing; the card is silent in blood", () => {
    const w = drop({ spore: 6 });
    const f = new LifeFlows();
    f.on = false;
    f.frame(w, 0);
    assert.equal(f.size, 0);
    const plasma = new World(2);
    enableBlood(plasma);
    f.on = true;
    f.frame(plasma, 100);
    assert.equal(plasma.activity, null);
    assert.equal(f.size, 0);
    assert.equal(doingText(plasma, plasma.orgs[0]?.id ?? 0), null);
  });

  it("six colours; equations are the same in every language; the signs over cells stay signs", () => {
    assert.deepEqual(FLOWS.map((f) => f.id), ["co2", "o2", "food", "mineral", "drug", "slime"]);
    assert.equal(new Set(FLOWS.map((f) => f.tone.join())).size, 6);
    for (const text of [...Object.values(FORMULA_TEXT), ...FLOWS.map((f) => f.formula)]) assert.ok(!/[А-Яа-яЁё]/.test(text));
    assert.deepEqual(FX_SHAPES.filter(isEmote), ["divide", "infected", "sick", "sleep", "hungry"]);
  });

  it("each mode keeps its own choice: on in «Чайник», off in «Наука» until asked for", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    assert.equal(loadFlows(store, "easy"), true);
    assert.equal(loadFlows(store, "science"), false);
    saveFlows(store, "easy", false);
    saveFlows(store, "science", true);
    assert.equal(loadFlows(store, "easy"), false);
    assert.equal(loadFlows(store, "science"), true);
  });
});
