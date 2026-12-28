import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fnv1a } from "../sim/lab/hash.ts";
import { cloneGenome, type Organism, type Spore } from "../sim/world/shared.ts";
import { tickSpores } from "../sim/world/particles.ts";
import { World } from "../sim/world.ts";
import { THING_PARTS } from "./xray-parts.ts";
import { fateText, GROUP_NAME, readThingFacts, sporeBlocks, THING_LIFE, THING_NAME, thingCard, thingReadings } from "./xray-things.ts";
import { countThings, isPresent, listThings, nearestThing, THING_GROUPS, thingFate, watchThing, type Thing, type ThingFate } from "./xray-target.ts";

const DT = 1 / 30;
const JARGON = /мРНК|АФК|ЭПС|фаг|капсид|везикул|локус|донор|липид|эукари|прокари|лизис|инфекци|эпс|спорообраз|кортекс|[A-Za-z₂≥×]/i;

function start(seed = 7, steps = 60) {
  const w = new World(seed);
  for (let i = 0; i < steps; i++) w.step(DT);
  return w;
}
const live = (w: World) => w.orgs.filter((o) => !o.dead);
/** A spore as the model launches it, next to its parent. */
function spore(w: World, parent: Organism, patch: Partial<Spore> = {}): Extract<Thing, { kind: "spore" }> {
  const item: Spore = {
    z: 5,
    x: parent.x + 12, y: parent.y, vx: 0, vy: 0, e: 8, life: 600, age: 0, hatch: 50, genome: cloneGenome(parent), origin: cloneGenome(parent), lineage: parent.lineage,
    generation: parent.generation + 1, banked: false, carbon: 1e-9, n: 1e-10, p: 1e-11, genes: parent.genes, domain: parent.domain, ...patch,
  };
  w.spores.push(item);
  return { kind: "spore", item };
}
/** One of each kind, from the real functions of the model. */
function zoo() {
  const w = start();
  const o = live(w)[0]!;
  w.releasePhages(6, o.x, o.y, 1);
  for (const kind of ["dna", "phage", "vesicle"] as const) w.spawnParcel(o, kind, 10, 0.5);
  const s = spore(w, o);
  const things: Thing[] = [{ kind: "phage", item: w.microbes.phages.at(-1)! }, { kind: "carrier", item: w.parcels.find((p) => p.kind === "phage")! }, s, nearestThing(w, "vesicle", o.x, o.y)!, nearestThing(w, "dna", o.x, o.y)!];
  return { w, things };
}

describe("things in the water", () => {
  it("lists, counts and finds each kind", () => {
    const { w, things } = zoo();
    const n = countThings(w);
    for (const g of THING_GROUPS) {
      assert.equal(listThings(w, g).length, n[g], g);
      const t = nearestThing(w, g, 500, 500)!;
      const d = Math.hypot(t.item.x - 500, t.item.y - 500);
      assert.ok(listThings(w, g).every((x) => Math.hypot(x.item.x - 500, x.item.y - 500) >= d));
      assert.equal(nearestThing(w, g, -9000, 0, 5), null);
    }
    assert.deepEqual(things.map((t) => t.kind), ["phage", "carrier", "spore", "vesicle", "dna"]);
    assert.ok(things.every((t) => isPresent(w, t)));
  });

  it("choosing, watching and reading leave the world bit-identical", () => {
    const { w, things } = zoo();
    const digest = () => [fnv1a(JSON.stringify(w.capture())), w.rng.state];
    const before = digest();
    for (const t of things) {
      const watch = watchThing(w, t)!;
      const f = readThingFacts(w, t);
      thingReadings(f, true);
      for (const p of THING_PARTS) thingCard(p, f, false);
      thingFate(w, watch);
    }
    countThings(w);
    assert.deepEqual(digest(), before);
  });

  it("a virus that is gone: a named infection is always the right cell", () => {
    let infected = 0;
    let decayed = 0;
    for (const seed of [7, 3, 11]) {
      const w = start(seed);
      for (const o of live(w).slice(0, 8)) w.releasePhages(3, o.x, o.y, 1);
      for (let look = 0; look < 160; look++) {
        const watches = listThings(w, "phage").filter((t) => t.kind === "phage").map((t) => watchThing(w, t)!);
        const healthy = new Set(live(w).filter((o) => !o.infection).map((o) => o.id));
        for (let i = 0; i < 3; i++) w.step(DT);
        for (const watch of watches) {
          if (isPresent(w, watch.thing) || watch.thing.kind !== "phage") continue;
          const fate = thingFate(w, watch);
          if (fate.type === "infected") {
            const host = w.find(fate.cellId)!;
            assert.ok(healthy.has(host.id), "the cell was healthy at the last look");
            assert.deepEqual(host.infection!.genome, watch.thing.item.genome);
            infected++;
          } else if (fate.type === "decayed") decayed++;
        }
      }
    }
    assert.ok(infected > 5, `${infected} infections`);
    assert.ok(decayed > 0, `${decayed} decays`);
  });

  it("two equal viruses gone at once: no guess", () => {
    const w = start();
    const host = live(w).find((o) => !o.infection)!;
    w.releasePhages(1, host.x, host.y, 1);
    const item = w.microbes.phages.at(-1)!;
    const twin = { ...item, id: 9_999, genome: { ...item.genome } };
    w.microbes.phages.push(twin);
    const watch = watchThing(w, { kind: "phage", item })!;
    host.infection = { genome: { ...item.genome }, elapsed: 0, lysogenic: false };
    w.microbes.phages = w.microbes.phages.filter((p) => p !== item);
    assert.deepEqual(thingFate(w, watch), { type: "infected", cellId: host.id });
    w.microbes.phages = w.microbes.phages.filter((p) => p !== twin);
    assert.equal(thingFate(w, watch).type, "unknown");
  });

  it("the reasons why a spore waits are the reasons of the model", () => {
    const cases: [string, (w: World) => void, Partial<Spore>][] = [
      ["", () => undefined, { age: 60 }],
      ["young", () => undefined, { age: 10 }],
      ["cold", (w) => (w.weather = "frost"), { age: 60 }],
      ["poor", (w) => ((w.mineralRich = 0), (w.organic = 0)), { age: 60 }],
      ["crowded", (w) => (w.birthCap = w.living() + 3), { age: 60 }],
    ];
    for (const [block, change, patch] of cases) {
      const w = start();
      const t = spore(w, live(w)[0]!, patch);
      change(w);
      assert.deepEqual(sporeBlocks(w, t.item), block ? [block] : []);
      const watch = watchThing(w, t)!;
      tickSpores(w, DT);
      // `tickSpores` puts a sprouted cell into the queue of newborns; the step moves it to the others
      w.orgs.push(...w.pending);
      if (block) assert.ok(t.item.life > 0 && isPresent(w, t), block);
      else {
        const fate = thingFate(w, watch);
        assert.equal(fate.type, "hatched");
        assert.equal(w.find((fate as { cellId: number }).cellId)?.lineage, t.item.lineage);
      }
    }
  });

  it("other ends: too old, eaten, pushed out, taken, another drop", () => {
    const { w, things } = zoo();
    const s = things[2]!;
    const end = (t: Thing, life: number, age?: number): ThingFate["type"] => {
      const watch = watchThing(w, t)!;
      const was = t.kind === "phage" ? 0 : t.item.life;
      if (t.kind !== "phage") t.item.life = life;
      if (t.kind === "spore" && age != null) t.item.age = age;
      const type = thingFate(w, watch).type;
      if (t.kind !== "phage") t.item.life = was;
      return type;
    };
    assert.equal(end(s, -0.01), "decayed");
    assert.equal(end(s, 0, 40), "eaten");
    assert.equal(end(s, 300), "crowded");
    for (const t of [things[1]!, things[3]!, things[4]!]) {
      assert.equal(end(t, 0), "taken");
      assert.equal(end(t, -0.02), "decayed");
    }
    const watch = watchThing(w, things[0]!)!;
    w.applyCapture(JSON.stringify(w.capture()));
    assert.equal(isPresent(w, things[0]!), false);
    assert.equal(thingFate(w, watch).type, "reloaded");
  });

  it("texts: every part answers, the plain view has no term", () => {
    const { w, things } = zoo();
    for (const t of things) {
      const f = readThingFacts(w, t);
      const names = [f.kind === "spore" ? f.name : f.kind === "phage" ? (f.target?.name ?? "") : f.donor];
      const plain = (s: string) => assert.doesNotMatch(names.reduce((x, n) => (n ? x.replaceAll(n, "") : x), s), JARGON, s);
      plain(`${THING_NAME[t.kind][0]} ${THING_LIFE[t.kind][0]}`);
      for (const r of thingReadings(f, false)) plain(`${r.label} ${r.value}`);
      for (const r of thingReadings(f, true)) assert.doesNotMatch(r.value, /NaN|undefined|Infinity/);
      for (const id of THING_PARTS) {
        const c = thingCard(id, f, false);
        for (const line of [c.what, c.now, c.broken]) {
          plain(line);
          assert.ok(line.length > 5 && line.length <= 130, `${id}: ${line}`);
        }
      }
      for (const type of ["eaten", "taken", "decayed", "crowded", "unknown"] as const) plain(fateText(t.kind, { type }, null, false));
      plain(fateText(t.kind, { type: "infected", cellId: 1 }, "", false));
    }
    plain(Object.values(GROUP_NAME).join(" "));
    function plain(s: string) {
      assert.doesNotMatch(s, JARGON, s);
    }
  });
});
