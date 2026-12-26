import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addLymph } from "../sim/blood/adaptive.ts";
import { infectMalaria } from "../sim/blood/disease.ts";
import { World } from "../sim/world.ts";
import type { CellDial } from "../sim/world/sandbox.ts";
import { startBlood } from "./blood.ts";
import { carryHintDone, carryHintDue, CellHand, cellUnder } from "./cell-hand.ts";
import { SETTLE_MS, StillWatch } from "./frame-pace.ts";
import { hitsAt, REACH_PX } from "./hit-list.ts";

const DT = 1 / 30;
const grown = (seed = 5) => {
  const w = new World(seed);
  for (let i = 0; i < 30; i++) w.step(DT);
  return w;
};
const blood = () => {
  const w = new World(3);
  startBlood(w, "malaria");
  addLymph(w, "killer");
  for (let i = 0; i < 10; i++) w.step(DT);
  return w;
};
/** Largest gap of the matter books, share of the matter in the drop. */
function gap(w: World): number {
  const m = w.conservation();
  return Math.max(...(["carbon", "nitrogen", "phosphorus", "oxygen"] as const).map((k) => Math.abs(m[k].residual)));
}

describe("the hand on one cell (World.placeCell, setCellDial, cloneCell, removeCell)", () => {
  it("carries a cell anywhere inside the drop and leaves it at rest", () => {
    for (const w of [grown(), blood()]) {
      const o = w.orgs.find((c) => !c.dead)!;
      o.vx = 90;
      assert.ok(w.placeCell(o.id, 470, 520, 20));
      assert.deepEqual([o.x, o.y, o.z, o.vx, o.vy], [470, 520, 20, 0, 0]);
      assert.ok(w.placeCell(o.id, 1e5, -1e5, 1e6));
      assert.ok(w.contains(o.x, o.y, o.radius), "never outside the water");
      assert.ok(o.z <= w.geometry.heightUm);
      assert.equal(w.placeCell(o.id, Number.NaN, 0), false);
      assert.equal(w.placeCell(-5, 400, 400), false);
    }
  });

  it("a parasite in the hand lets its host go", () => {
    const w = grown();
    const [host, guest] = w.orgs.filter((c) => !c.dead);
    guest!.host = host!.id;
    w.placeCell(guest!.id, 400, 400);
    assert.equal(guest!.host, -1);
  });

  it("each dial gives the value that was asked, and the next steps keep the size and the speed", () => {
    for (const w of [grown(), blood()]) {
      const o = w.orgs.find((c) => !c.dead && (c.form === undefined || c.form === "killer"))!;
      for (const [dial, share] of [["size", 0.8], ["energy", 0.7], ["health", 0.6], ["speed", 0.65], ["size", 0.2], ["health", 1]] as [CellDial, number][]) {
        assert.ok(w.setCellDial(o.id, dial, share));
        assert.ok(Math.abs(w.cellDials(o.id)![dial]! - share) < 0.02, `${dial} ${share}: ${w.cellDials(o.id)![dial]}`);
      }
      const { size, speed } = w.cellDials(o.id)!;
      for (let i = 0; i < 10; i++) w.step(DT);
      const after = w.cellDials(o.id)!;
      assert.ok(Math.abs(after.size - size) < 0.12 && Math.abs(after.speed! - speed!) < 0.12);
    }
  });

  it("the ends of the dials do not kill and wild numbers are refused", () => {
    const w = grown();
    const o = w.orgs.find((c) => !c.dead)!;
    for (const dial of ["size", "energy", "health", "speed"] as const) {
      w.setCellDial(o.id, dial, -4);
      w.setCellDial(o.id, dial, 9);
      w.setCellDial(o.id, dial, 0);
      assert.equal(w.setCellDial(o.id, dial, Number.NaN), false);
    }
    w.step(1 / 600);
    assert.ok(w.find(o.id), "a weak cell is still alive");
  });

  it("healing also drives a virus or a parasite out", () => {
    const w = blood();
    infectMalaria(w, 2);
    const id = [...w.blood!.disease.parasites.keys()][0]!;
    w.setCellDial(id, "health", 0.3);
    w.setCellDial(id, "health", 1);
    assert.equal(w.blood!.disease.parasites.has(id), false);
    assert.ok(gap(w) < 1e-9);
  });

  it("the twin has the same genes and kind, and the limit of the drop holds", () => {
    for (const w of [grown(), blood()]) {
      const o = w.orgs.find((c) => !c.dead)!;
      const before = w.living();
      const twin = w.cloneCell(o.id)!;
      assert.equal(w.living(), before + 1);
      assert.deepEqual([twin.genes, twin.form, twin.lineage, twin.parentId], [o.genes, o.form, o.lineage, o.id]);
      assert.notEqual(twin.genes, o.genes);
      w.birthCap = w.living();
      assert.equal(w.cloneCell(o.id), null);
    }
    const w = blood();
    const killer = w.orgs.find((c) => c.form === "killer")!;
    assert.ok(w.blood!.adaptive.lymph.has(w.cloneCell(killer.id)!.id), "a copied lymphocyte works as one");
  });

  it("matter stays balanced below 1e-9 through every action, in water and in plasma", () => {
    for (const w of [grown(), blood()]) {
      w.markBooks();
      const ids = w.orgs.filter((c) => !c.dead).map((c) => c.id);
      ids.slice(0, 24).forEach((id, i) => {
        w.setCellDial(id, "size", (i % 5) / 4);
        w.setCellDial(id, "energy", (i % 3) / 2);
        w.setCellDial(id, "health", (i % 4) / 3);
        w.placeCell(id, 380 + i * 9, 420);
        if (i % 3 === 0) w.cloneCell(id);
        if (i % 4 === 0) w.removeCell(id);
        assert.ok(gap(w) < 1e-9, `after cell ${i}: ${gap(w)}`);
      });
      for (let i = 0; i < 30; i++) w.step(DT);
      assert.ok(gap(w) < 1e-9, `after 30 steps: ${gap(w)}`);
    }
  });

  it("a save made after the hand is an exact point to go on from", () => {
    for (const w of [grown(), blood()]) {
      const ids = w.orgs.filter((c) => !c.dead).map((c) => c.id);
      w.setCellDial(ids[0]!, "size", 0.9);
      w.setCellDial(ids[1]!, "speed", 0.9);
      w.setCellDial(ids[2]!, "health", 0.4);
      w.cloneCell(ids[3]!);
      w.removeCell(ids[4]!);
      w.placeCell(ids[5]!, 400, 430);
      const raw = JSON.stringify(w.capture());
      const back = new World(99);
      assert.ok(back.applyCapture(raw));
      for (let i = 0; i < 40; i++) back.step(DT);
      const restored = JSON.stringify(back.capture());
      assert.ok(w.applyCapture(raw));
      for (let i = 0; i < 40; i++) w.step(DT);
      assert.equal(JSON.stringify(w.capture()), restored);
    }
  });
});

describe("carrying a cell on a pause", () => {
  it("a finger beside a cell takes it, and the cell goes after the finger while the drop stands", () => {
    for (const w of [grown(), blood()]) {
      w.paused = true;
      const time = w.time;
      const o = w.orgs.find((c) => !c.dead)!;
      for (const c of w.orgs) if (c !== o) w.placeCell(c.id, 560, 560); // nobody else near the finger
      assert.ok(w.placeCell(o.id, 380, 400));
      const others = w.orgs.filter((c) => c !== o).map((c) => [c.x, c.y]);
      // the edge of the reach: a tap here chooses the cell, so a pull from here must move it
      const finger = { x: o.x + REACH_PX - 1, y: o.y };
      const id = cellUnder(hitsAt(w, finger.x, finger.y, 1, (c) => c));
      assert.equal(id, o.id);
      const hand = new CellHand();
      assert.ok(hand.take(w, id!));
      for (let i = 1; i <= 8; i++) {
        hand.to(380 + i * 10, 400 + i * 5);
        assert.ok(hand.hold(w));
        assert.deepEqual([o.x, o.y], [380 + i * 10, 400 + i * 5]);
      }
      assert.equal(hand.drop(w), o.id);
      assert.deepEqual([o.x, o.y, o.vx, o.vy], [460, 440, 0, 0]);
      assert.deepEqual(w.orgs.filter((c) => c !== o).map((c) => [c.x, c.y]), others, "nobody else moved");
      assert.equal(w.time, time);
      assert.ok(w.paused);
    }
  });

  it("the still picture is painted on every frame while a cell is in the hand", () => {
    const watch = new StillWatch();
    let now = 0;
    for (; now < SETTLE_MS * 3; now += 16) watch.needs("same", now, false);
    assert.equal(watch.needs("same", now, false), false, "a standing drop rests");
    for (let i = 0; i < 90; i++) assert.ok(watch.needs("same", (now += 16), true));
  });

  it("empty water and specks give nothing to carry, so the picture can be moved there", () => {
    const w = grown();
    assert.equal(cellUnder(hitsAt(w, 5000, 5000, 1, (c) => c)), null);
    assert.equal(cellUnder([{ target: { type: "cell", id: 7 }, off: REACH_PX + 5, r: 6 }]), null);
    assert.equal(cellUnder([{ target: { type: "cell", id: 7 }, off: 50, r: 60 }]), 7, "a large body is taken anywhere");
  });

  it("the hint is said until the first cell is carried", () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    assert.ok(carryHintDue(storage));
    carryHintDone(storage);
    assert.equal(carryHintDue(storage), false);
  });
});
