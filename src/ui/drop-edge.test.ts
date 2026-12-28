import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import * as THREE from "three";
import { CX, CY, World, type Organism } from "../sim/world.ts";
import type { OrgFrame } from "../view3d/data.ts";
import { depthOf, insideEdge, RIM_STEPS, speckInside, type Placed } from "./drop-edge.ts";
import { startBlood } from "./blood.ts";
import { actWithTool, RESIDENTS } from "./easy-tools.ts";
import { recordingContext, type Mark } from "./recording-canvas.ts";

/**
 * The strict test of the edge. It does not trust any table of sizes: the flat view is really painted, every point of every
 * body is compared with the outline that was painted under it, and the round view is measured by the points of its bodies
 * moved as the shader moves them.
 */
const kept = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame, now: performance.now, document: globalThis.document, window: globalThis.window };
let now = 1000;
let next: ((t: number) => void) | null = null;
performance.now = () => now;
const canvasOf = (g: CanvasRenderingContext2D) => ({ width: 0, height: 0, clientWidth: 443, clientHeight: 960, style: {}, getContext: () => g }) as unknown as HTMLCanvasElement;
/** Half widths of the ovals that are wider than any body: a band or a shadow across the drop. */
const wide: number[] = [];
const watched = (g: CanvasRenderingContext2D) =>
  new Proxy(g, {
    get(t, k: string) {
      const f = (t as unknown as Record<string, unknown>)[k];
      if (k !== "ellipse") return f;
      return (...a: number[]) => {
        if (a[2]! > 90 && a[2]! > a[3]! * 1.5) wide.push(a[2]!);
        return (f as (...a: number[]) => void)(...a);
      };
    },
  });
Object.assign(globalThis, {
  requestAnimationFrame: (f: (t: number) => void) => ((next = f), 1),
  cancelAnimationFrame: () => (next = null),
  document: { createElement: () => canvasOf(watched(recordingContext(() => {}))) },
  window: { devicePixelRatio: 2 },
});
globalThis.ImageData ??= class {} as unknown as typeof ImageData;
after(() => {
  performance.now = kept.now;
  Object.assign(globalThis, { requestAnimationFrame: kept.raf, cancelAnimationFrame: kept.caf, document: kept.document, window: kept.window });
});

const { bindCanvas, focusOnWorld, placeOf } = await import("../sim/render.ts");
const { keepInCap, LASHED } = await import("../view3d/edge.ts");
const { collectOrganisms, createOrgFrame, ORG_BUCKETS, recordPoses } = await import("../view3d/data.ts");
const { PoseBuffer } = await import("../view3d/interp.ts");
const { capOf, SCENE_PER_UM } = await import("../view3d/units.ts");
const { cellShape } = await import("../view3d/cell-shapes.ts");

/** Every kind of cell, pushed as far out as the model lets it go, heads in all directions. */
function crowdedEdge(blood: boolean): World {
  const w = new World(2);
  if (blood) {
    startBlood(w, "bacteria");
    for (const [x, y] of [[500, 500], [430, 460]] as const) actWithTool(w, { kind: "clinic", id: "sepsis" }, { x, y }, false);
  } else for (const r of RESIDENTS) actWithTool(w, { kind: "resident", id: r.id }, { x: CX, y: CY }, false);
  for (let i = 0; i < 90; i++) w.step(1 / 30);
  outwards(w);
  return w;
}
function outwards(w: World) {
  const live = w.orgs.filter((o) => !o.dead);
  live.forEach((o, i) => {
    const a = (i / live.length) * Math.PI * 2;
    o.x = CX + Math.cos(a) * 5000;
    o.y = CY + Math.sin(a) * 5000;
    w.contain(o);
    o.angle = a + (i % 8) * (Math.PI / 4);
  });
}
function reloaded(w: World): World {
  const back = new World(1);
  assert.ok(back.applyCapture(JSON.stringify(w.capture())));
  return back;
}

/** Paints the drop and returns how far the paint of the cells goes over the outline, in CSS pixels; below zero is inside. */
function overRim(w: World, tight: boolean, zoom: number, frames: number) {
  let rim: readonly Mark[] = [];
  let mid = { x: 0, y: 0 };
  let cell: { o: Organism; deep: number } | null = null;
  let deep = 0;
  let worst = -Infinity;
  let what = "";
  const met = new Set<string>();
  const base = recordingContext((points, pen, at, clipped) => {
    // the outline of the drop is the only path of so many points
    if (!cell && points.length === RIM_STEPS + 1) {
      rim = [...points];
      mid = { x: at[0] * CX + at[2] * CY + at[4], y: at[1] * CX + at[3] * CY + at[5] };
    }
    if (!cell || clipped) return;
    met.add(cell.o.form ?? "pond");
    for (const p of points) {
      // the outline is painted by equal angles: the piece in the direction of the point, between its two ends
      const a = (((Math.atan2(p.y - mid.y, p.x - mid.x) / (Math.PI * 2)) * RIM_STEPS) % RIM_STEPS + RIM_STEPS) % RIM_STEPS;
      const i = Math.floor(a);
      const [q, s] = [rim[i]!, rim[i + 1]!];
      const edge = Math.hypot(q.x - mid.x, q.y - mid.y) * (1 - a + i) + Math.hypot(s.x - mid.x, s.y - mid.y) * (a - i);
      const over = (Math.hypot(p.x - mid.x, p.y - mid.y) + pen - edge) / 2;
      if (over > worst) {
        worst = over;
        what = `${cell.o.form ?? "pond"} ${cell.o.id}`;
      }
    }
  });
  const canvas = canvasOf(base);
  const g = new Proxy(base, {
    get(t, k: string) {
      if (k === "canvas") return canvas;
      const f = (t as unknown as Record<string, (...a: unknown[]) => unknown>)[k];
      if (typeof f !== "function") return f;
      return (...a: unknown[]) => {
        if (k === "save") deep++;
        if (k === "restore" && cell && --deep < cell.deep) cell = null;
        else if (k === "restore" && !cell) deep--;
        if (k === "translate" && !cell) {
          const o = w.orgs.find((c) => !c.dead && placeOf(c).x === a[0] && placeOf(c).y === a[1]);
          if (o) cell = { o, deep };
        }
        return f(...a);
      };
    },
  });
  canvas.getContext = (() => g) as unknown as typeof canvas.getContext;
  focusOnWorld(CX, CY, zoom, false);
  const stop = bindCanvas(canvas, w, () => ({ top: 90, bottom: 120, tight }));
  for (let i = 0; i < frames; i++) next?.((now += 17));
  stop();
  return { worst, what, met: met.size };
}

/** Points of a body as the vertex shader leaves them for a cell that swims as fast as it can. */
function shapePoints(bucket: number, beat: number): THREE.Vector3[] {
  const at = cellShape(ORG_BUCKETS[bucket]!, "near").getAttribute("position");
  const soft = ({ amoeba: 1, scavenge: 0.55, macrophage: 0.75, neutrophil: 0.5 } as Record<string, number>)[ORG_BUCKETS[bucket]!] ?? 0;
  return Array.from({ length: at.count }, (_, i) => {
    const p = new THREE.Vector3().fromBufferAttribute(at, i);
    if (soft > 0) {
      const a = Math.atan2(p.z, p.x);
      const flow = 0.16 * Math.sin(a * 3 + beat * 0.42) + 0.12 * Math.sin(a * 5 - beat * 0.55 + 1.7) + 0.08 * Math.sin(a * 2 + beat * 0.27);
      const k = 1 + Math.min(Math.hypot(p.x, p.z), 1) * soft * (flow + Math.max(0, Math.cos(a)) ** 3 * 0.5);
      p.x *= k;
      p.z *= k;
    }
    return p;
  });
}

function overCap(w: World, scale: number, whips: boolean): { worst: number; what: string; atEdge: number } {
  const poses = new PoseBuffer();
  recordPoses(w, poses, 0);
  const frame: OrgFrame = createOrgFrame(1024);
  collectOrganisms(w, poses, 0, frame, scale);
  keepInCap(w, frame, scale, whips);
  const cap = capOf(w.droplet);
  let worst = -Infinity;
  let what = "";
  let atEdge = 0;
  for (let i = 0; i < frame.count; i++) {
    const r = frame.radius[i]!;
    let nearest = -Infinity;
    for (const beat of [0, 7]) {
      const points = shapePoints(frame.bucket[i]!, beat);
      if (whips && LASHED[frame.bucket[i]!] && frame.motile[i]! > 0.05) points.push(new THREE.Vector3(-3.2, 0, 0));
      for (const p of points) {
        const at = p.applyAxisAngle(new THREE.Vector3(0, 1, 0), frame.yaw[i]!).multiplyScalar(r).add(new THREE.Vector3(frame.x[i], frame.y[i], frame.z[i])).divideScalar(SCENE_PER_UM);
        // seen from above and from the side: under the surface is inside of the outline from every place
        nearest = Math.max(nearest, Math.hypot(at.x, at.z, at.y - cap.c) - cap.R);
      }
    }
    assert.ok(frame.y[i]! >= r - 1e-4, "over the glass");
    if (nearest > worst) [worst, what] = [nearest, ORG_BUCKETS[frame.bucket[i]!]!];
    if (nearest > -cap.a * 0.12) atEdge++;
  }
  return { worst, what, atEdge };
}

describe("every body lies inside the outline of the drop", () => {
  for (const blood of [false, true]) {
    const name = blood ? "blood" : "water";
    for (const [tight, zoom] of [[true, 1], [true, 2], [false, 1]] as const) {
      it(`${name}, flat view, ${tight ? "playful" : "science"}, zoom ${zoom}: at once, after a reload, and while the drop lives`, () => {
        const w = crowdedEdge(blood);
        for (const drop of [w, reloaded(w)]) {
          drop.paused = true;
          const { worst, what, met } = overRim(drop, tight, zoom, 3);
          assert.ok(worst <= 0.5, `${what}: ${worst.toFixed(1)} px over the edge`);
          assert.ok(met >= (blood ? 5 : 1));
        }
        w.paused = false;
        for (let turn = 0; turn < 3; turn++) {
          outwards(w);
          const { worst, what } = overRim(w, tight, zoom, 25);
          assert.ok(worst <= 0.5, `alive, ${what}: ${worst.toFixed(1)} px over the edge`);
        }
      });
    }
    it(`${name}, round view: before and after a reload, with and without whips`, () => {
      const w = crowdedEdge(blood);
      const before = JSON.stringify(w.capture());
      for (const drop of [w, reloaded(w)])
        for (const scale of [1, 2])
          for (const whips of [false, true]) {
            const { worst, what, atEdge } = overCap(drop, scale, whips);
            assert.ok(worst <= 1, `${what}: ${worst.toFixed(1)} µm over the surface`);
            assert.ok(atEdge > 5, "the cells are really at the edge");
          }
      assert.equal(JSON.stringify(w.capture()), before, "the picture only reads the model");
    });
  }
});

describe("the picture of the edge", () => {
  it("no dark band or shadow lies across the water, whatever the volume and the sediment", () => {
    for (const blood of [false, true])
      for (const volume of [0.5, 1, 2.9])
        for (const sediment of [0.02, 0.08, 0.9])
          for (const zoom of [1, 6]) {
            const w = new World(2);
            if (blood) startBlood(w, "healthy");
            w.volume = volume;
            w.sediment = sediment;
            w.paused = true;
            wide.length = 0;
            const canvas = canvasOf(watched(recordingContext(() => {})));
            focusOnWorld(CX, CY + 200, zoom, false);
            const stop = bindCanvas(canvas, w, () => ({ top: 90, bottom: 120, tight: true }));
            next?.((now += 17));
            stop();
            assert.deepEqual(wide, [], `volume ${volume}, sediment ${sediment}, zoom ${zoom}`);
          }
  });

  it("cells of one size do not stand on one line at the edge, and a cell on its way out never turns back or jumps", () => {
    const rim = 392;
    const reach = { core: 1.2, back: 1.2, front: 1.2, tip: 1.2 };
    const at = (id: number, d: number) => {
      const p: Placed = { x: CX, y: CY + d, free: 0 };
      insideEdge(p, { radius: 10, angle: 0, reach, depth: depthOf(id, 17, rim) }, 1.7, 2, () => rim);
      return p.y - CY;
    };
    const ends = Array.from({ length: 12 }, (_, i) => at(i + 1, rim - 12));
    assert.ok(Math.max(...ends) - Math.min(...ends) > 25, "different depths");
    assert.ok(Math.max(...ends) + 1.2 * 17 < rim - 7, "clear water before the bright line");
    for (const id of [1, 2, 3, 4, 5])
      for (let d = 1, last = 0; d <= rim - 12; d++) {
        const y = at(id, d);
        assert.ok(y >= last && y - last < 2.5, `${id} at ${d}: ${last} -> ${y}`);
        last = y;
      }
  });

  it("spores that lie on one point of the model are drawn as a loose scatter inside the water", () => {
    for (const volume of [0.4, 1, 2.9]) {
      const w = new World(3);
      w.volume = volume;
      const rimAt = (a: number) => w.membraneRadius(a);
      const pile = Array.from({ length: 30 }, () => ({ x: CX, y: CY + rimAt(Math.PI / 2) - 8 }));
      const drawn = pile.map((m) => ({ ...speckInside(m, rimAt, { x: 0, y: 0 }) }));
      for (const p of drawn) assert.ok(w.contains(p.x, p.y, 8));
      const spread = (of: number[]) => (Math.max(...of) - Math.min(...of)) / rimAt(0);
      assert.ok(spread(drawn.map((p) => p.x)) > 0.12 && spread(drawn.map((p) => p.y)) > 0.07);
      assert.ok(pile.every((m) => m.x === CX), "the model is only read");
      // the middle is not touched, and a grain that comes nearer to the edge is drawn nearer to it
      const m = { x: CX, y: CY };
      for (let d = 0, last = -1; d <= rimAt(Math.PI / 2) - 8; d += 2) {
        m.y = CY + d;
        const p = speckInside(m, rimAt, { x: 0, y: 0 });
        if (d < rimAt(Math.PI / 2) * 0.6) assert.equal(p.y, m.y);
        const far = Math.hypot(p.x - CX, p.y - CY) / rimAt(Math.atan2(p.y - CY, p.x - CX));
        assert.ok(far >= last && w.contains(p.x, p.y, 7), `${d}`);
        last = far;
      }
    }
  });
});
