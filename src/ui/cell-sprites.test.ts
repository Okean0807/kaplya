import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";
import { bloodSprites, FX_LIMIT } from "./blood-fx.ts";
import { beatOf, CellSprites, isCrowd, MOST_PAINTED, poseOf, ROOM, upright, type SpriteCell } from "./cell-sprites.ts";
import { MOVER, paintLive, REST, type LiveKind } from "./live-body.ts";
import type { Sprite } from "./drop-fx.ts";

const KINDS = Object.keys(MOVER) as LiveKind[];
const cell = (p: Partial<SpriteCell> = {}): SpriteCell => ({ id: 3, radius: 9, hue: 40, dormant: false, form: "macrophage", lost: undefined, ...p });

/** A canvas that counts what is copied to it and forgets the rest. */
function screen() {
  const copied: unknown[][] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => t[k] ?? ((...a: unknown[]) => (k === "drawImage" ? void copied.push(a) : k === "createRadialGradient" ? { addColorStop() {} } : undefined)),
    set: (t, k: string, v) => ((t[k] = v), true),
  });
  return { g: g as unknown as CanvasRenderingContext2D, copied };
}
const shelf = () => new CellSprites((width, height) => ({ width, height, getContext: () => screen().g }) as unknown as HTMLCanvasElement);

describe("ready pictures of living cells", () => {
  it("a crowd is painted once and then copied", () => {
    const s = shelf();
    const { g, copied } = screen();
    for (let frame = 0; frame < 200; frame++) {
      s.begin(frame * 16, 2);
      for (let id = 0; id < 100; id++) s.draw(g, "macrophage", cell({ id }), frame * 0.05, id, 30);
    }
    assert.equal(copied.length, 20000);
    // one picture for each pose of one kind, colour and size
    assert.ok(s.made <= 12, String(s.made));
  });

  it("a frame never waits for many new pictures, and yet no cell is missing", () => {
    const s = shelf();
    const { g, copied } = screen();
    s.begin(0, 2);
    for (let i = 0; i < 60; i++) s.draw(g, "rod", cell({ id: i, form: "bacterium" }), i, i, 20);
    assert.equal(copied.length, 60);
    assert.ok(s.made <= 3, String(s.made));
  });

  it("old pictures are dropped when the shelf is full", () => {
    const s = shelf();
    const { g } = screen();
    for (let i = 0; i < 400; i++) {
      s.begin(i * 100, 2);
      s.draw(g, "macrophage", cell({ hue: (i * 12) % 360, form: i % 2 ? "macrophage" : undefined }), i, 0, 60);
    }
    assert.ok(s.pixels < 12e6, String(s.pixels));
  });

  it("every body fits into its picture in every pose", () => {
    for (const kind of KINDS) {
      const [back, front, side] = ROOM[kind];
      const put = (x: number, y: number) => assert.ok(x > -back && x < front && Math.abs(y) < side, `${kind} ${x.toFixed(2)} ${y.toFixed(2)}`);
      const g = new Proxy({} as Record<string, unknown>, {
        get: (t, k: string) =>
          t[k] ??
          ((...a: number[]) => {
            if (k === "createRadialGradient") return { addColorStop() {} };
            if (k === "moveTo" || k === "lineTo") put(a[0]!, a[1]!);
            if (k === "arc") for (const d of [-1, 1]) put(a[0]! + d * a[2]!, a[1]! + d * a[2]!);
          }),
        set: (t, k: string, v) => ((t[k] = v), true),
      });
      for (let pose = 0; pose < 12; pose++) paintLive(g as unknown as CanvasRenderingContext2D, kind, cell({ id: 0, radius: 1 }), { ...REST, beat: beatOf(kind, pose), swim: upright(kind) ? 0.15 : 0.7 }, 0.1, 0, false);
    }
  });

  it("the poses follow the beat, forward and back for arms", () => {
    for (const kind of KINDS) {
      const seen = new Set<number>();
      let last = poseOf(kind, 0);
      for (let b = 0; b < 120; b += 0.05) {
        const p = poseOf(kind, b);
        if (MOVER[kind] === "arms") assert.ok(Math.abs(p - last) <= 1);
        seen.add((last = p));
      }
      assert.ok(seen.size >= 4, kind);
    }
  });

  it("a number of cells near the border does not switch back and forth", () => {
    assert.equal(isCrowd(MOST_PAINTED, false), false);
    assert.equal(isCrowd(MOST_PAINTED + 1, false), true);
    assert.equal(isCrowd(MOST_PAINTED - 2, true), true);
    assert.equal(isCrowd(10, true), false);
  });
});

describe("the flat view with a crowd", () => {
  const render = readFileSync(new URL("../sim/render.ts", import.meta.url), "utf8");

  it("is painted by the cells on the screen, not by all cells of the drop", () => {
    const crowd = render.slice(render.indexOf("function drawCrowd("), render.indexOf("function drawBloodCell("));
    assert.ok(!/lens\.stride|orgs\.length/.test(crowd));
    assert.match(crowd, /isCrowd\(bodies, lens\.crowd\)/);
    // one dot for a cell is no picture of a cell
    assert.ok(!render.includes('"simple"'));
  });

  it("all threads of the clots share one stroke", () => {
    const f = render.slice(render.indexOf("function drawFibrin("), render.indexOf("/** Splashes, ripples"));
    assert.equal(f.match(/\.stroke\(\)/g)?.length, 1);
    assert.equal(f.match(/beginPath\(\)/g)?.length, 1);
  });

  it("a huge clot shows at most a hundred threads, and only those in view", () => {
    const w = new World(21);
    startBlood(w, "healthy");
    for (let i = 0; i < 9; i++) w.treat("clot", 460 + (i % 3) * 45, 470 + Math.floor(i / 3) * 45);
    for (let i = 0; i < 90; i++) w.step(1 / 30);
    assert.ok(w.blood!.clinic!.threads.length > 100, String(w.blood!.clinic!.threads.length));
    const threads = (seen?: (x: number, y: number) => boolean) => {
      const out: Sprite[] = [];
      bloodSprites(w, 0, out, (o) => o, false, seen);
      return out.filter((s) => s.shape === "fibrin");
    };
    assert.ok(FX_LIMIT.threads >= 80 && FX_LIMIT.threads <= 120);
    assert.equal(threads().length, FX_LIMIT.threads);
    const half = threads((x) => x < 500);
    assert.ok(half.length > 0 && half.every((s) => s.x < 500));
    assert.equal(threads(() => false).length, 0);
  });
});
