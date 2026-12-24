import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fnv1a } from "../sim/lab/hash.ts";
import { World } from "../sim/world.ts";
import { readCellDetails } from "../ui/inspect.ts";
import { applyReturn, neighboursOf, targetAtCell, type DropReturn } from "./bridge.ts";

const digest = (w: World) => fnv1a(JSON.stringify(w.capture()));
function start(domain: "prokaryote" | "eukaryote" = "prokaryote") {
  const w = new World(7);
  for (let i = 0; i < 60; i++) w.step(1 / 30);
  const cell = w.orgs.find((o) => !o.dead && o.domain === domain && o.energy > 25 && !o.infection)!;
  w.selectedId = cell.id;
  return { w, cell };
}
const ALL: DropReturn[] = [
  { type: "peroxide", strength: 1 },
  { type: "copper", strength: 1 },
  { type: "antibiotic", strength: 1 },
  { type: "uv", strength: 1 },
  { type: "phage", strength: 1 },
  { type: "mutate" },
  { type: "feed" },
  { type: "shed" },
];

describe("Cell Lab return to the droplet", () => {
  it("a refused return leaves the world bit-identical", () => {
    const block: ((w: World) => boolean)[] = [
      (w) => ((w.protocolLock = true), false),
      (w) => ((w.mode = "laboratory"), false),
      (w) => ((w.selectedId = w.orgs.find((o) => o.id !== w.selectedId)!.id), false),
      () => true,
    ];
    for (const set of block) {
      const { w, cell } = start();
      const busy = set(w);
      const before = digest(w);
      for (const action of ALL) assert.equal(applyReturn(w, cell.id, action, busy).ok, false);
      assert.equal(applyReturn(w, -5, { type: "feed" }, busy).ok, false);
      assert.equal(digest(w), before);
    }
  });

  it("the virus of a eukaryote cannot go to the droplet", () => {
    const { w, cell } = start("eukaryote");
    const before = digest(w);
    assert.equal(applyReturn(w, cell.id, { type: "phage", strength: 2 }, false).ok, false);
    assert.equal(digest(w), before);
  });

  it("the dose at the cell is the promised one", () => {
    for (const domain of ["prokaryote", "eukaryote"] as const) {
      for (const type of ["peroxide", "copper", "antibiotic"] as const) {
        for (const strength of [0, 1, 2] as const) {
          const { w, cell } = start(domain);
          const before = readCellDetails(w, cell.id)!.medium[type] ?? 0;
          assert.ok(applyReturn(w, cell.id, { type, strength }, false).ok);
          const rise = readCellDetails(w, cell.id)!.medium[type]! - before;
          const want = targetAtCell(type, strength);
          assert.ok(Math.abs(rise - want) < 0.01 * want, `${type} ${rise} vs ${want}`);
        }
      }
    }
  });

  it("books stay balanced and the save stays an exact resume point", () => {
    const { w, cell } = start();
    for (const action of ALL) assert.ok(applyReturn(w, cell.id, action, false).ok, action.type);
    const twin = new World(99);
    assert.equal(twin.applyCapture(JSON.stringify(w.capture())), true);
    for (let i = 0; i < 120; i++) {
      w.step(1 / 30);
      twin.step(1 / 30);
    }
    assert.equal(digest(twin), digest(w));
    assert.ok(Math.abs(w.lazyBalance()!.copper) < 1e-12);
    for (const [key, v] of Object.entries(w.reagentBalance() ?? {})) assert.ok(Math.abs(Number(v)) < 1e-12, `${key} ${v}`);
    const books = w.conservation();
    for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) {
      assert.ok(Math.abs(books[key].residual) < 1e-9, `${key} ${books[key].residual}`);
    }
  });

  it("UV breaks the DNA of the cell; the weak and the middle dose do not kill at once", () => {
    for (const strength of [0, 1] as const) {
      const { w, cell } = start();
      const before = cell.mol?.dna ?? 0;
      assert.ok(applyReturn(w, cell.id, { type: "uv", strength }, false).ok);
      assert.ok(cell.mol!.dna > before + 5);
      w.step(1 / 30);
      assert.equal(cell.dead, false);
    }
  });

  it("feeding, mutation and DNA release change no other cell", () => {
    for (const type of ["feed", "mutate", "shed"] as const) {
      const { w, cell } = start();
      const others = () => JSON.stringify(w.orgs.filter((o) => o.id !== cell.id));
      const own = JSON.stringify(cell);
      const before = others();
      assert.ok(applyReturn(w, cell.id, { type }, false).ok);
      assert.equal(others(), before);
      assert.notEqual(JSON.stringify(cell), own);
    }
  });

  it("counts the neighbours that share a point dose without touching the world", () => {
    const { w, cell } = start();
    const before = digest(w);
    const n = neighboursOf(w, cell.id);
    assert.ok(Number.isInteger(n) && n >= 0 && n < w.living());
    assert.equal(digest(w), before);
  });
});
