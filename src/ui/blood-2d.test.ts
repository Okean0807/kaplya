import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { addFibre, breathAlpha, breathOf, depthAlpha, depthOf01, DISC, FIBRE_TONE, fibresOf, flowFade, focusOf, hash01, lookOfRed, paintCurrent, paintRedCell, RED_KEPT, RedCells } from "./blood-2d.ts";
import { bloodSprites } from "./blood-fx.ts";
import { rhythmSprites } from "./blood-rhythm.ts";
import { startBlood } from "./blood.ts";
import type { Sprite } from "./drop-fx.ts";
import { isBloodJelly, paintLive, REST } from "./live-body.ts";

type Call = unknown[];
/** A canvas that writes down what is asked of it. */
function sheet() {
  const calls: Call[] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => t[k] ?? (k === "globalAlpha" ? 1 : (...a: unknown[]) => (calls.push([k, ...a]), k.startsWith("create") ? { addColorStop: (...s: unknown[]) => void calls.push(["stop", ...s]) } : undefined)),
    set: (t, k: string, v) => ((t[k] = v), calls.push([`=${k}`, typeof v === "object" ? "gradient" : v]), true),
  });
  return { g: g as unknown as CanvasRenderingContext2D, calls };
}
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("the plasma of the flat view", () => {
  it("draws by the numbers of the things, never by chance, and without filters", () => {
    for (const path of ["./blood-2d.ts", "./live-body.ts", "./blood-fx.ts", "../sim/render.ts"]) {
      const code = read(path);
      assert.ok(!/simRandom\(|Math\.random|\b(ctx|g|c)\.filter\s*=|shadowBlur/.test(code), path);
    }
    assert.equal(hash01(41, 2), hash01(41, 2));
    assert.ok(hash01(41, 2) >= 0 && hash01(41, 2) < 1);
    const once = sheet();
    const again = sheet();
    paintRedCell(once.g, 12, lookOfRed(7), 1, 2);
    paintRedCell(again.g, 12, lookOfRed(7), 1, 2);
    assert.deepEqual(once.calls, again.calls);
  });

  it("gives a red cell volume and no drawn outline", () => {
    for (const stage of [null, 1, 2]) {
      const { g, calls } = sheet();
      paintRedCell(g, 12, 0, 2, stage);
      assert.ok(calls.some((c) => c[0] === "createRadialGradient"));
      assert.ok(!calls.some((c) => c[0] === "stroke"), String(stage));
    }
    // the ring of a young parasite is the one line, and it lies inside the disc
    const ring = sheet();
    paintRedCell(ring.g, 12, 0, 2, 0);
    assert.equal(ring.calls.filter((c) => c[0] === "stroke").length, 1);
    // a part of the cells lies tilted, the same ones every time
    const looks = new Set(Array.from({ length: 60 }, (_, id) => lookOfRed(id)));
    assert.ok(looks.size > 3);
  });

  it("paints a red cell once and then copies it, and keeps only so many pictures", () => {
    let made = 0;
    const cells = new RedCells((width, height) => (made++, { width, height, getContext: () => sheet().g }) as unknown as HTMLCanvasElement);
    const { g, calls } = sheet();
    for (let frame = 0; frame < 50; frame++) for (let id = 0; id < 40; id++) cells.draw(g, lookOfRed(id), 1, null, 9, 30);
    assert.ok(made <= 8, String(made));
    const copies = calls.filter((c) => c[0] === "drawImage");
    assert.equal(copies.length, 2000);
    // the picture is as wide as the disc with its soft edge
    const wide = copies[0]![4] as number;
    assert.ok(wide > 9 * DISC * 2 && wide < 9 * DISC * 2.4, String(wide));
    for (let px = 4; px < 200; px++) for (let look = 0; look < 8; look++) for (const focus of [0, 1, 2] as const) cells.draw(g, look, focus, px % 3, 9, px);
    assert.ok(cells.size <= RED_KEPT, String(cells.size));
  });

  it("dims and softens a far cell, and only a little", () => {
    assert.equal(depthOf01(0, 100), 0);
    assert.equal(depthOf01(250, 100), 1);
    assert.ok(depthAlpha(0) >= 0.75 && depthAlpha(0) < depthAlpha(0.5) && depthAlpha(1) === 1);
    assert.deepEqual([focusOf(0.2), focusOf(0.5), focusOf(0.8)], [0, 1, 2]);
  });

  it("ties a clot into thin uneven fibres that end on its cells, in cream and gold", () => {
    const thread = (x: number, seed: number): Sprite => ({ shape: "fibrin", x, y: 100, size: 40, tone: [255, 236, 196], alpha: 1, turn: 0, rim: null, seed });
    const threads = Array.from({ length: 40 }, (_, i) => thread(100 + i * 6, i * 31 + 2));
    const fibres = fibresOf(threads);
    assert.deepEqual(fibres, fibresOf(threads));
    assert.ok(fibres.length > threads.length && fibres.length < threads.length * 2.2, String(fibres.length));
    assert.ok(fibres.some((f) => Math.abs(f.x0 - (threads[0]!.x - 18)) < 1e-9 && f.y0 === 100));
    assert.ok(fibres.every((f) => Math.max(f.w0, f.mid, f.w1) < 3));
    assert.ok(new Set(fibres.map((f) => f.w0.toFixed(2))).size > 10, "thickness differs");
    assert.ok(FIBRE_TONE[0] > 220 && FIBRE_TONE[1] > 200, "no orange");
    // the outline of one fibre goes into the path that the caller has open
    const { g, calls } = sheet();
    addFibre(g, fibres[0]!, 0.3);
    assert.ok(!calls.some((c) => c[0] === "beginPath" || c[0] === "fill" || c[0] === "stroke"));
  });

  it("breathes slowly in place of rings, and lets the lines of the current go close up", () => {
    assert.ok(breathOf(0) < 1e-9 && Math.abs(breathOf(0.5) - 1) < 1e-9 && breathOf(1) < 1e-9);
    assert.equal(flowFade(1), 1);
    assert.ok(flowFade(2) > 0 && flowFade(2) < 1);
    assert.equal(flowFade(3), 0);
    assert.ok(breathAlpha(0, 0.3) > 0.9 && breathAlpha(0, 0.3) < 0.95 && breathAlpha(0.5, 0.3) === 1, "a quiet breath");
    const close = sheet();
    paintCurrent(close.g, 500, 500, 400, [255, 190, 190], 0.3, 0.2, 3, 1);
    assert.deepEqual(close.calls, [], "close up nothing is drawn over the plasma");
    const w = new World(3);
    startBlood(w, "healthy");
    const waves: Sprite[] = [];
    rhythmSprites(w, 1000, false, 400, waves);
    assert.ok(waves.length > 0 && waves.every((s) => s.pulse), "the flat view knows them and leaves them out");
    const render = read("../sim/render.ts");
    assert.match(render, /s\.shape === "fibrin" \|\| s\.pulse/);
    assert.match(render, /breathAlpha\(/);
    assert.match(render, /paintCurrent\(/);
  });

  it("numbers the threads and the swarms for the picture, and writes nothing to the drop", () => {
    const w = new World(13);
    startBlood(w, "malaria");
    w.treat("clot", 500, 500);
    for (let i = 0; i < 60; i++) w.step(1 / 20);
    w.blood!.disease.free = [{ x: 500, y: 500, n: 4, life: 9 }];
    const before = JSON.stringify(w.capture());
    const look = () => {
      const out: Sprite[] = [];
      bloodSprites(w, 0, out, (o) => o, true);
      return out.filter((s) => s.shape === "fibrin" || s.shape === "seedling").map((s) => s.seed);
    };
    const first = look();
    assert.ok(first.length > 4 && first.every((n) => typeof n === "number"));
    assert.deepEqual(look(), first);
    assert.equal(JSON.stringify(w.capture()), before);
  });

  it("gives the defenders a soft skin and a nucleus, and leaves the germs and the pond as they were", () => {
    assert.deepEqual(["macrophage", "neutrophil", "helper", "killer", "bcell", "blast", "platelet"].map((f) => isBloodJelly(f as "blast")), Array(7).fill(true));
    assert.deepEqual(["erythrocyte", "bacterium", "candida", "yeast", undefined].map((f) => isBloodJelly(f as "yeast")), Array(5).fill(false));
    const lines = (form: "neutrophil" | undefined) => {
      const { g, calls } = sheet();
      paintLive(g, "neutrophil", { id: 2, radius: 10, hue: 200, dormant: false, form }, REST, 0.2, 0);
      // the white line of the pond: light of 84 % on a wide stroke
      return calls.filter((c) => c[0] === "=strokeStyle" && /82%, 84%, 0\.950/.test(String(c[1]))).length;
    };
    assert.equal(lines("neutrophil"), 0);
    assert.ok(lines(undefined) > 0);
  });
});
