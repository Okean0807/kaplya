import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { addLymph } from "../sim/blood/adaptive.ts";
import { addBloodCell, enableBlood } from "../sim/blood/blood.ts";
import { poolCarbon } from "../sim/chemistry/environment.ts";
import { fnv1a } from "../sim/lab/hash.ts";
import { World } from "../sim/world.ts";
import { PRESETS } from "../sim/world/shared.ts";
import { ACT_MS, CellActs, LOOK_MS, MAX_ACTS, MAX_BITES, ripeness } from "./cell-acts.ts";
import { startBlood } from "./blood.ts";
import { crowdStride, FRAME_MS, FramePace, IDLE_MS, SETTLE_MS, StillWatch } from "./frame-pace.ts";
import { FpsMeter, meterText } from "./fps-meter.ts";
import { dialWord } from "./easy-dials.ts";
import { CellHand } from "./cell-hand.ts";

const DT = 1 / 30;
const digest = (w: World) => `${fnv1a(JSON.stringify(w.capture()))}/${w.rng.state}`;
/** A drop with only the cells that the test puts there. */
const empty = () => {
  const w = new World(7);
  w.orgs = [];
  return w;
};
const crowd = (n: number) => {
  const w = empty();
  w.setBirthCap(800);
  const kinds = Object.values(PRESETS);
  for (let i = 0; i < n; i++) w.sow(kinds[i % kinds.length]!, 500 + Math.cos(i * 2.4) * Math.sqrt(i) * 8, 500 + Math.sin(i * 2.4) * Math.sqrt(i) * 8);
  return w;
};

describe("acts of cells for the flat view", () => {
  it("looking never changes the drop, its random numbers or its save, in water and in plasma", () => {
    const pairs = [[new World(7), new World(7)], [crowd(200), crowd(200)], [new World(3), new World(3)]] as const;
    for (const w of pairs[2]) startBlood(w, "bacteria");
    for (const [a, b] of pairs) {
      const acts = new CellActs();
      for (let i = 0; i < 40; i++) {
        a.step(DT);
        b.step(DT);
        acts.look(a, i * LOOK_MS);
      }
      assert.equal(digest(a), digest(b));
    }
  });

  it("events and bonds together never exceed the limit, and bites leave room for the rest", () => {
    const w = crowd(500);
    const acts = new CellActs();
    let most = 0;
    for (let i = 0; i < 40; i++) {
      w.step(DT);
      acts.look(w, i * LOOK_MS);
      most = Math.max(most, acts.acts.length + acts.bonds.length);
      assert.ok(acts.acts.length + acts.bonds.length <= MAX_ACTS);
      assert.ok(acts.acts.filter((e) => e.kind === "bite").length <= MAX_BITES);
    }
    assert.ok(most > 5, "a crowd shows something");
  });

  it("a division gives one birth between the parent and the child, and it ends by itself", () => {
    const w = empty();
    w.sow(PRESETS.algae, 500, 500);
    const acts = new CellActs();
    acts.look(w, 0);
    assert.equal(acts.acts.length, 0, "cells of the first look were not born now");
    const twin = w.cloneCell(w.orgs[0]!.id)!;
    acts.look(w, LOOK_MS);
    assert.deepEqual(acts.acts.map((e) => [e.kind, e.a, e.b]), [["birth", twin.parentId, twin.id]]);
    assert.ok(acts.busy(LOOK_MS + 10));
    acts.look(w, LOOK_MS + ACT_MS.birth + 1);
    assert.equal(acts.acts.length, 0);
    assert.equal(acts.busy(LOOK_MS + ACT_MS.birth + 1), false);
  });

  it("a fresh wound is a bite of the cell that eats", () => {
    const w = empty();
    w.sow(PRESETS.algae, 500, 500);
    w.sow(PRESETS.algae, 508, 500);
    const [prey, eater] = w.orgs;
    const acts = new CellActs();
    acts.look(w, 0);
    prey!.wound = 2.2;
    eater!.focus = prey!.id;
    acts.look(w, LOOK_MS);
    assert.deepEqual(acts.acts.map((e) => [e.kind, e.a, e.b]), [["bite", eater!.id, prey!.id]]);
    prey!.wound = 2.1;
    acts.look(w, LOOK_MS * 2);
    assert.equal(acts.acts.length, 1, "a healing wound is not a new bite");
  });

  it("an infected cell that is gone bursts; a healthy one goes quietly", () => {
    const w = empty();
    w.sow(PRESETS.algae, 480, 500);
    w.sow(PRESETS.algae, 560, 500);
    const [ill, well] = w.orgs;
    ill!.infection = { elapsed: 1 } as never;
    const acts = new CellActs();
    acts.look(w, 0);
    w.removeCell(well!.id);
    w.removeCell(ill!.id);
    acts.look(w, LOOK_MS);
    assert.deepEqual(acts.acts.map((e) => [e.kind, e.a]), [["burst", ill!.id]]);
  });

  it("bonds: a parasite on its host, a phagocyte near a bacterium, a killer on an infected cell", () => {
    const w = empty();
    w.sow(PRESETS.algae, 500, 500);
    w.sow(PRESETS.algae, 508, 500);
    w.orgs[1]!.host = w.orgs[0]!.id;
    const acts = new CellActs();
    acts.look(w, 0);
    assert.deepEqual(acts.bonds.map((b) => [b.kind, b.a, b.b]), [["drain", w.orgs[1]!.id, w.orgs[0]!.id]]);

    const p = new World(3);
    enableBlood(p);
    p.orgs = [];
    const eater = addBloodCell(p, "macrophage", 470, 500)!;
    const germ = addBloodCell(p, "bacterium", 490, 500)!;
    addLymph(p, "killer");
    const killer = p.orgs.find((o) => o.form === "killer")!;
    const target = addBloodCell(p, "helper", 600, 500)!;
    p.placeCell(killer.id, 600 + killer.radius + target.radius, 500);
    p.blood!.adaptive.infected.set(target.id, { hidden: false } as never);
    const plasma = new CellActs();
    plasma.look(p, 0);
    assert.deepEqual(plasma.bonds.map((b) => [b.kind, b.a, b.b]), [["attack", killer.id, target.id], ["reach", eater.id, germ.id]]);
    p.removeCell(target.id);
    plasma.look(p, LOOK_MS);
    assert.deepEqual(plasma.acts.map((e) => e.kind), ["hit", "burst"]);
  });

  it("the waist grows as the last gate opens and stays away from a cell that cannot divide", () => {
    const w = empty();
    w.sow(PRESETS.algae, 500, 500);
    const o = w.orgs[0]!;
    // a grown body, as `reproduce` asks for it
    const grown = poolCarbon(o.biomass) / o.structuralC;
    for (const pool of ["structuralC", "structuralN", "structuralP"] as const) o[pool] *= grown;
    Object.assign(o, { age: 20, energy: 88, reduced: o.structuralC, reducedN: o.structuralN, reducedP: o.structuralP });
    assert.ok(ripeness(o, 0, 100) > 0.9);
    o.energy = 25;
    const half = ripeness(o, 0, 100);
    assert.ok(half > 0.2 && half < 0.9);
    o.energy = 5;
    assert.equal(ripeness(o, 0, 100), 0);
    o.energy = 88;
    assert.equal(ripeness(o, 30, 100), 0, "no room around");
    o.dormant = true;
    assert.equal(ripeness(o, 0, 100), 0);
  });

  it("another drop or a jump back in time starts from a clean look", () => {
    const w = new World(7);
    for (let i = 0; i < 20; i++) w.step(DT);
    const acts = new CellActs();
    acts.look(w, 0);
    acts.look(new World(9), LOOK_MS);
    assert.equal(acts.acts.length, 0);
  });
});

describe("rhythm of the flat picture", () => {
  const shown = (hz: number) => {
    const pace = new FramePace();
    let n = 0;
    for (let i = 0; i < hz; i++) if (pace.ready((i * 1000) / hz)) n++;
    return n;
  };
  it("fast screens get about 60 frames, a 60 Hz screen loses none", () => {
    assert.equal(shown(60), 60);
    for (const hz of [90, 120, 144]) assert.ok(Math.abs(shown(hz) - 60) <= 2, `${hz}: ${shown(hz)}`);
    assert.equal(shown(30), 30);
    assert.ok(FRAME_MS > 16 && FRAME_MS < 17);
  });

  it("a crowd is stepped more rarely and does not switch back and forth at a border", () => {
    assert.deepEqual([crowdStride(150, 1), crowdStride(151, 1), crowdStride(301, 2)], [1, 2, 3]);
    assert.deepEqual([crowdStride(140, 2), crowdStride(130, 2), crowdStride(280, 3), crowdStride(260, 3)], [2, 1, 3, 2]);
  });

  it("a still drop is painted only after a change, while it settles, and now and then", () => {
    const rest = new StillWatch();
    assert.ok(rest.needs("a", 0, false));
    assert.ok(rest.needs("a", SETTLE_MS - 1, false));
    assert.equal(rest.needs("a", SETTLE_MS + 1, false), false);
    assert.ok(rest.needs("a", SETTLE_MS + IDLE_MS, false));
    assert.ok(rest.needs("b", SETTLE_MS + IDLE_MS + 20, false));
    let n = 0;
    for (let t = 5000; t < 15000; t += 16) if (rest.needs("b", t, false)) n++;
    assert.ok(n <= 21, `${n} frames in ten seconds of rest`);
    assert.ok(rest.needs("b", 15010, true));
  });

  it("the counter shows cells and an average of frames, or a pause", () => {
    const m = new FpsMeter();
    for (let i = 0; i <= 60; i++) m.frame((i * 1000) / 60, false);
    assert.equal(Math.round(m.read(1000)!), 60);
    m.frame(1016, true);
    assert.equal(m.read(1100), null);
    assert.equal(meterText(312, 59.7, false), "312 · 60 FPS");
    assert.equal(meterText(312, null, true), "312 · пауза");
  });
});

describe("the hand and the dials of «Чайник»", () => {
  it("a carried cell stays under the finger while the drop goes on, and at rest when it is let go", () => {
    const w = new World(7);
    const hand = new CellHand();
    const id = w.orgs[0]!.id;
    assert.ok(hand.take(w, id));
    for (let i = 0; i < 10; i++) {
      hand.to(480 + i * 3, 500);
      w.step(DT);
      assert.ok(hand.hold(w));
      const o = w.find(id)!;
      assert.deepEqual([o.x, o.y, o.vx, o.vy], [480 + i * 3, 500, 0, 0]);
    }
    assert.equal(hand.drop(w), id);
    assert.equal(hand.id, null);
    assert.equal(hand.take(w, -7), false);
  });

  it("the finger outside the drop leaves the cell at the edge; a removed cell slips out of the hand", () => {
    const w = new World(7);
    const hand = new CellHand();
    const o = w.orgs[0]!;
    hand.take(w, o.id);
    hand.to(5000, 500);
    assert.ok(hand.hold(w));
    assert.ok(w.contains(hand.x, hand.y, 0));
    w.removeCell(o.id);
    assert.equal(hand.hold(w), false);
    assert.equal(hand.id, null);
  });

  it("a dial speaks in words from end to end", () => {
    assert.deepEqual([dialWord("size", 0), dialWord("size", 1), dialWord("energy", 0.5)], ["крошка", "великан", "хватает"]);
  });

  it("names never float over the drop, and the painters only read the model", () => {
    const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
    const render = read("../sim/render.ts");
    assert.equal(/lineageName|drawLabels/.test(render), false);
    assert.equal(/\.(setCellDial|placeCell|cloneCell|removeCell)\(/.test(render), false);
    for (const rel of ["./cell-acts.ts", "./acts-paint.ts", "./frame-pace.ts", "../sim/render.ts"]) {
      for (const banned of ["simRandom", "ensureLazy", "Math.random"]) assert.equal(read(rel).includes(banned), false, `${banned} in ${rel}`);
    }
    // the hand belongs to the person: no step and no laboratory run may use it
    for (const rel of ["../sim/world/organisms.ts", "../sim/world/interactions.ts", "../sim/world/reproduction.ts", "../sim/perf/clock.ts"]) assert.equal(/sandbox/.test(read(rel)), false);
  });
});
