import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { CX, CY, PRESETS, type Organism } from "../sim/world/shared.ts";
import { speciesByName } from "../sim/world/species21.ts";
import { MAX_BUBBLES } from "../sim/world/toys.ts";
import { startBlood } from "./blood.ts";
import { bodyOf, BODY_EXTENT, BEING_BODIES, keepsBody } from "./bodies.ts";
import { pickNear } from "./closeup.ts";
import { ambienceOf, DropFx, MAX_SPRITES } from "./drop-fx.ts";
import { FAN_ITEM, fanLayout } from "./easy-fan.ts";
import { actWithTool, RESIDENTS, streamOf, toolHint, TOYS, touchWithToy, ToyHand, type ToyTool } from "./easy-tools.ts";
import { FX_SHAPES } from "./fx-paint.ts";
import { readCellDetails } from "./inspect.ts";
import { kindOf } from "./xray-kind.ts";

const DT = 1 / 30;
const pond = (seed = 11, steps = 30) => {
  const w = new World(seed);
  for (let i = 0; i < steps; i++) w.step(DT);
  return w;
};
/** An empty drop, so that only the sown cells are in it. */
const empty = (seed = 11) => {
  const w = pond(seed);
  for (const o of [...w.orgs]) w.removeCell(o.id);
  return w;
};
const put = (w: World, name: string, x: number, y: number): Organism => {
  w.sow(speciesByName(name)!, x, y);
  const o = w.orgs.at(-1)!;
  w.placeCell(o.id, x, y);
  return o;
};
const closed = (w: World, about: string) => {
  const books = w.conservation();
  for (const k of ["carbon", "nitrogen", "phosphorus"] as const) assert.ok(Math.abs(books[k].residual) < 1e-9, `${about}: ${k} ${books[k].residual}`);
};
const text = (w: World) => JSON.stringify(w.capture());
const ALL: readonly ToyTool[] = TOYS.flatMap((t) => (t.sides ? [{ kind: "toy" as const, id: t.id }, { kind: "toy" as const, id: t.id, alt: true }] : [{ kind: "toy" as const, id: t.id }]));

/** Holds a toy at a point for some frames, as the page does. */
const use = (w: World, tool: ToyTool, x: number, y: number, frames = 20, fx = new DropFx()) => {
  const hand = new ToyHand();
  let now = 1000;
  if (!hand.hold(tool, x, y, now)) return touchWithToy(w, tool, { x, y }, false, fx, now);
  for (let i = 0; i < frames; i++) assert.equal(hand.frame(w, fx, (now += 16)), true);
  hand.release();
  assert.equal(hand.frame(w, fx, now + 16), false);
  return true;
};

describe("toys: the books and the saves", () => {
  it("every toy changes the drop and keeps the books closed", () => {
    for (const tool of ALL) {
      const w = pond();
      const o = w.orgs.find((c) => !c.dead)!;
      const before = text(w);
      assert.equal(use(w, tool, o.x, o.y), true, JSON.stringify(tool));
      assert.notEqual(text(w), before, JSON.stringify(tool));
      closed(w, JSON.stringify(tool));
      for (let i = 0; i < 60; i++) w.step(DT);
      closed(w, `${JSON.stringify(tool)} after steps`);
    }
  });

  it("a drop after any toy goes on exactly from its save", () => {
    for (const tool of ALL) {
      const a = pond(5);
      const o = a.orgs.find((c) => !c.dead)!;
      use(a, tool, o.x, o.y);
      const b = new World(1);
      b.applyCapture(text(a));
      for (let i = 0; i < 45; i++) {
        a.step(DT);
        b.step(DT);
      }
      assert.equal(text(b), text(a), JSON.stringify(tool));
    }
  });

  it("a drop without bubbles has no trace of them, also after the last one is popped", () => {
    const w = pond();
    assert.equal("bubbles" in w.capture(), false);
    assert.equal(w.toggleBubble(CX, CY), "placed");
    assert.equal("bubbles" in w.capture(), true);
    assert.equal(w.toggleBubble(CX + 5, CY), "popped");
    assert.equal(w.bubbles, null);
    assert.equal("bubbles" in w.capture(), false);
  });

  it("nothing happens in the blood or outside the drop", () => {
    const w = pond();
    startBlood(w, "healthy");
    const before = text(w);
    const hand = new ToyHand();
    for (const tool of ALL) {
      assert.equal(touchWithToy(w, tool, { x: CX, y: CY }, false, new DropFx(), 0), false);
      if (hand.hold(tool, CX, CY, 0)) assert.equal(hand.frame(w, new DropFx(), 16), false);
    }
    assert.equal(text(w), before);
    assert.equal(touchWithToy(pond(), { kind: "toy", id: "laser" }, { x: CX + 5000, y: CY }, false, new DropFx(), 0), false);
  });
});

describe("toys: what each of them does", () => {
  const ring = (w: World) => [0, 1, 2, 3].map((i) => put(w, "sip", CX + Math.cos(i * 1.57) * 90, CY + Math.sin(i * 1.57) * 90));
  const far = (list: Organism[]) => list.reduce((s, o) => s + Math.hypot(o.x - CX, o.y - CY), 0) / list.length;

  it("the magnet gathers and scatters, the whirl carries round", () => {
    for (const [alt, sign] of [[false, -1], [true, 1]] as const) {
      const w = empty();
      const list = ring(w);
      const was = far(list);
      use(w, { kind: "toy", id: "magnet", alt }, CX, CY);
      assert.ok((far(list) - was) * sign > 8, `${was} -> ${far(list)}`);
    }
    const w = empty();
    const list = ring(w);
    const was = list.map((o) => Math.atan2(o.y - CY, o.x - CX));
    use(w, { kind: "toy", id: "whirl" }, CX, CY);
    const turned = list.map((o, i) => Math.sin(Math.atan2(o.y - CY, o.x - CX) - was[i]!));
    assert.ok(turned.every((d) => d > 0.1) || turned.every((d) => d < -0.1), String(turned));
  });

  it("the beam changes size, speed and colour within the genes, and once per pass", () => {
    const w = empty();
    const o = put(w, "sip", CX, CY);
    const was = { size: o.size, speed: o.speed, hue: o.hue };
    assert.deepEqual(w.mutateNear(CX, CY), [o.id]);
    assert.ok(Math.abs(o.size - was.size) > 0.02 && Math.abs(o.speed - was.speed) > 0.02 && o.hue !== was.hue);
    for (const g of o.genes.a) assert.ok(g >= 0 && g <= 1);
    assert.deepEqual(w.mutateNear(CX, CY, new Set([o.id])), []);
  });

  it("the laser halves a grown cell and bursts a sleeping one", () => {
    const w = empty();
    const o = put(w, "amoeba", CX, CY);
    const carbon = o.structuralC + o.reduced;
    assert.equal(w.zap(CX, CY)?.what, "cut");
    assert.equal(w.living(), 2);
    // the stores may go into the body on the way, the sum stays
    for (const half of w.orgs) assert.ok(Math.abs(half.structuralC + half.reduced - carbon / 2) < 1e-12);
    const sleeper = empty();
    put(sleeper, "sip", CX, CY).dormant = true;
    assert.equal(sleeper.zap(CX, CY)?.what, "burst");
    assert.equal(sleeper.living(), 0);
    assert.equal(sleeper.zap(CX, CY), null);
    closed(w, "cut");
    closed(sleeper, "burst");
  });

  it("cells stay out of a bubble, and there are never too many bubbles", () => {
    const w = pond();
    for (let i = 0; i <= MAX_BUBBLES; i++) w.toggleBubble(CX - 180 + (i % 4) * 110, CY - 60 + Math.floor(i / 4) * 120);
    assert.equal(w.bubbles!.length, MAX_BUBBLES);
    for (let i = 0; i < 120; i++) {
      w.step(DT);
      for (const b of w.bubbles!) for (const o of w.orgs) if (!o.dead) assert.ok(Math.hypot(o.x - b.x, o.y - b.y) > b.r * 0.9, `step ${i}`);
    }
  });

  it("mist wakes and strengthens, frost puts to sleep, both only near the finger", () => {
    const w = empty();
    const near = put(w, "sip", CX, CY);
    const away = put(w, "sip", CX + 200, CY);
    near.energy = 5;
    assert.equal(w.chill(CX, CY), 1);
    assert.equal(near.dormant, true);
    assert.equal(away.dormant, false);
    assert.equal(w.soothe(CX, CY), 1);
    assert.equal(near.dormant, false);
    assert.ok(near.energy > 5);
  });
});

describe("toys: the picture", () => {
  it("a held toy is drawn, then fades by itself; every shape is in the atlas", () => {
    const calm = ambienceOf({ temp: 1, lightPower: 1, salt: 0.18, weather: "clear", blood: null });
    for (const tool of ALL) {
      const w = pond();
      const o = w.orgs.find((c) => !c.dead)!;
      const fx = new DropFx();
      use(w, tool, o.x, o.y, 20, fx);
      const list = fx.sprites(calm, 1400, 400);
      assert.ok(list.length > 0 && list.length <= MAX_SPRITES, `${JSON.stringify(tool)} ${list.length}`);
      for (const s of list) assert.ok(FX_SHAPES.includes(s.shape), s.shape);
      assert.equal(fx.busy(1400), true);
      assert.equal(fx.sprites(calm, 9000, 400).length, 0);
      assert.equal(fx.busy(9000), false);
    }
  });

  it("each toy has a hint, and the six of them fit a phone and a desktop", () => {
    for (const tool of ALL) assert.ok(toolHint(tool).hint.length > 0 && toolHint(tool).hint.length <= 40);
    assert.equal(streamOf({ kind: "toy", id: "laser" }), null);
    for (const viewport of [320, 375, 1280])
      for (const s of fanLayout(TOYS.length, viewport, 6).spots) assert.ok(Math.abs(s.x) + FAN_ITEM.width / 2 <= viewport / 2, `${viewport}`);
  });
});

describe("residents", () => {
  it("are twelve, each with an icon and one line of habits", () => {
    assert.equal(RESIDENTS.length, 12);
    for (const key of ["id", "name", "icon", "tone", "habit"] as const) assert.equal(new Set(RESIDENTS.map((r) => r[key])).size, 12, key);
    for (const r of RESIDENTS) assert.ok(r.habit.length <= 28, r.habit);
  });

  it("each is sown with a body and a close-up of its own way of life, and the books stay closed", () => {
    const want: Record<string, [body: string | null, kind: string]> = {
      amoeba: ["amoeba", "amoeba"],
      ciliate: ["ciliate", "ciliate"],
      spirillum: ["spirillum", "spirillum"],
      diatom: ["diatom", "diatom"],
      chain: ["chain", "cyano"],
      whale: ["whale", "ciliate"],
      harpoon: ["harpoon", "stinger"],
      armadillo: ["armadillo", "scavenger"],
      algae: [null, "alga"],
      yeast: ["budding", "yeast"],
      grazer: [null, "flagellate"],
      parasite: [null, "parasite"],
    };
    for (const r of RESIDENTS) {
      const w = empty();
      assert.equal(actWithTool(w, { kind: "resident", id: r.id }, { x: CX, y: CY }, false), true, r.id);
      const list = w.orgs.filter((o) => !o.dead);
      assert.ok(list.length >= (r.group ?? 1), `${r.id} ${list.length}`);
      for (const o of list) assert.deepEqual([bodyOf(o), kindOf(readCellDetails(w, o.id)!)], want[r.id], r.id);
      if (r.group) assert.equal(new Set(list.map((o) => o.lineage)).size, 1);
      closed(w, r.id);
      for (let i = 0; i < 30; i++) w.step(DT);
      closed(w, `${r.id} after steps`);
    }
  });

  it("close up a whale stays a whale, but an operated one shows its inside", () => {
    const w = empty();
    const whale = put(w, "whale", CX, CY);
    const hunter = put(w, "harpoon", CX + 90, CY);
    const near = [whale, hunter].map((o) => ({ o, r: 60 }));
    assert.deepEqual(pickNear(near, () => false, null).map((n) => n.o.id), [hunter.id]);
    assert.equal(w.removePart(whale.id, "mitochondria"), true);
    assert.equal(keepsBody(whale), false);
    assert.equal(pickNear(near, () => false, null).length, 2);
  });

  it("the usual founders keep their old look, and every body has its size on the screen", () => {
    for (const name of Object.keys(PRESETS)) {
      const w = empty();
      assert.equal(bodyOf(put(w, name, CX, CY)), null, name);
    }
    for (const b of BEING_BODIES) assert.ok(BODY_EXTENT[b].every((v) => v > 0.5 && v < 2.5));
  });
});
