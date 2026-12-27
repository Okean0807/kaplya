import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { World, type Organism } from "../sim/world.ts";
import { speciesByName } from "../sim/world/species21.ts";
import { ACT_MS, CellActs, type Act } from "./cell-acts.ts";
import { liveKindOf, MOVER, outlineOf, paintLive, paintVacuole, REST, RIM, traceLive, type LiveKind, type Pose } from "./live-body.ts";
import { ghostOf, GULP_MS, heldAt, LiveScenes, LIVE_FROM, LIVE_FULL, liveShare, MOST_LIVE, paintScenes, SWALLOWED, type LiveCell } from "./live-scenes.ts";

type Call = [string, ...unknown[]];
/** A canvas that writes down what is asked of it. */
function sheet(): { g: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => t[k] ?? (k === "globalAlpha" ? 1 : (...a: unknown[]) => (calls.push([k, ...a]), k === "createRadialGradient" ? { addColorStop: () => {} } : undefined)),
    set: (t, k: string, v) => ((t[k] = v), calls.push([`=${k}`, v]), true),
  });
  return { g: g as unknown as CanvasRenderingContext2D, calls };
}
const pose = (p: Partial<Pose>): Pose => ({ ...REST, ...p });
const KINDS = Object.keys(MOVER) as LiveKind[];

function empty(): World {
  const w = new World(5);
  for (const o of [...w.orgs]) w.removeCell(o.id);
  return w;
}
function put(w: World, name: Parameters<typeof speciesByName>[0], x: number, y: number): Organism {
  const had = new Set(w.orgs.map((o) => o.id));
  w.sow(speciesByName(name)!, x, y);
  const o = w.orgs.find((c) => !had.has(c.id))!;
  w.placeCell(o.id, x, y);
  return o;
}
const spotOf = (w: World) => (id: number) => {
  const o = w.find(id);
  return o ? { x: o.x, y: o.y, r: o.radius } : null;
};
const seen = (w: World): LiveCell[] => w.orgs.filter((o) => !o.dead).map((o) => ({ o, x: o.x, y: o.y, r: o.radius }));

describe("living bodies close up", () => {
  it("every resident gets a body that moves in its own way", () => {
    const w = empty();
    const kinds = (["amoeba", "ciliate", "spirillum", "whale", "harpoon", "algae", "sip", "parasite", "hunter"] as const).map((n) => liveKindOf(put(w, n, 500, 500)));
    assert.deepEqual(kinds.map((k) => k && MOVER[k]), ["arms", "cilia", "wave", "cilia", "flagella", "flagella", "flagella", "wave", "flagella"]);
  });

  it("the yellow arrow is a swimmer with two whips", () => {
    const o = put(empty(), "ciliate", 500, 500);
    const arrow = { ...o, graze: 0.9, photo: 0, hunt: 0, filter: 0, sip: 0, scavenge: 0, venom: 0, latch: 0, school: 0.8, size: 0.4, speed: 0.4 };
    assert.equal(liveKindOf(arrow), "swimmer");
    assert.ok(!/lineTo\(-o\.radius \* 0\.95, o\.radius \* 0\.58\)/.test(readFileSync(new URL("../sim/render.ts", import.meta.url), "utf8")), "nor is it a triangle from afar");
  });

  it("blood cells: eaters flow, others roll, a red cell keeps its disc", () => {
    const o = put(empty(), "amoeba", 500, 500);
    assert.equal(liveKindOf({ ...o, form: "macrophage" }), "macrophage");
    assert.equal(liveKindOf({ ...o, form: "killer" }), "lymph");
    assert.equal(liveKindOf({ ...o, form: "erythrocyte" }), null);
  });

  it("outlines are closed, smooth and never far from the cell", () => {
    for (const kind of KINDS)
      for (const p of [REST, pose({ beat: 7, swim: 1, way: 1 }), pose({ gape: 1, mouth: 0.4, reach: 1.7, prey: 0.8 }), pose({ waist: 1 }), pose({ full: 1 })]) {
        const pts = outlineOf(kind, { id: 3 }, p);
        assert.equal(pts.length, RIM * 2);
        assert.ok(pts.every(Number.isFinite));
        for (let i = 0; i < RIM; i++) assert.ok(Math.hypot(pts[i * 2]!, pts[i * 2 + 1]!) < 3, `${kind} ${i}`);
      }
  });

  it("the beat moves every kind that can move", () => {
    for (const kind of KINDS.filter((k) => MOVER[k] !== "none")) {
      const at = (beat: number) => {
        const { g, calls } = sheet();
        paintLive(g, kind, { id: 2, radius: 10, hue: 90, dormant: false }, pose({ beat, swim: 0.7 }), 0.2, 0);
        return JSON.stringify(calls);
      };
      assert.notEqual(at(1), at(1.6), kind);
      assert.equal(at(1), at(1), kind);
    }
  });

  it("an amoeba puts its arms out toward the way", () => {
    let ahead = 0;
    let behind = 0;
    for (let beat = 0; beat < 200; beat += 5) {
      const pts = outlineOf("amoeba", { id: 1 }, pose({ beat, swim: 1, way: 0 }));
      let front = 0;
      let back = 0;
      for (let i = 0; i < RIM; i++) {
        front = Math.max(front, pts[i * 2]!);
        back = Math.max(back, -pts[i * 2]!);
      }
      ahead += front;
      behind += back;
    }
    assert.ok(ahead > behind * 1.2, `${ahead} ${behind}`);
  });

  it("an open mouth reaches round the prey and gives way in the middle", () => {
    const at = (gape: number) => Array.from(outlineOf("hunter", { id: 1 }, pose({ gape, mouth: 0, reach: 1.6, prey: 0.7 })));
    const shut = at(0);
    const open = at(1);
    assert.ok(open[0]! < shut[0]! * 0.8);
    const far = Math.max(...open.filter((_, i) => i % 2 === 0));
    assert.ok(far > 1.4, String(far));
  });

  it("a cell that divides gets the waist of a figure of eight", () => {
    const width = (waist: number) => Math.abs(outlineOf("ciliate", { id: 1 }, pose({ waist }))[(RIM / 4) * 2 + 1]!);
    assert.ok(width(1) < width(0) * 0.35);
  });

  it("a cell without its motor or nucleus shows neither", () => {
    const count = (lost?: string[]) => {
      const { g, calls } = sheet();
      paintLive(g, "hunter", { id: 2, radius: 10, hue: 90, dormant: false, lost }, pose({ swim: 0.8 }), 0.2, 0);
      return calls.length;
    };
    assert.ok(count(["flagellum"]) < count() && count(["nucleus"]) < count());
  });

  it("all cells on the screen are alive together, and only a view too full for that is simple as a whole", () => {
    // one number for the picture: nothing about a single cell goes into it
    assert.equal(liveShare(1, 100), 0);
    assert.equal(liveShare(LIVE_FULL, 151), 1);
    assert.equal(liveShare(4, 10), 1);
    const half = liveShare((LIVE_FROM + LIVE_FULL) / 2, 100);
    assert.ok(half > 0.4 && half < 0.6);
    assert.equal(liveShare(4, MOST_LIVE + 1, 1), 0);
    // a crowd at the border does not switch back and forth
    assert.equal(liveShare(4, MOST_LIVE - 5, 1), 1);
    assert.equal(liveShare(4, MOST_LIVE - 5, 0), 0);
  });

  it("a small cell has every part of a large one: hairs, whips, gleam", () => {
    for (const kind of Object.keys(MOVER) as LiveKind[]) {
      const strokes = (radius: number) => {
        const { g, calls } = sheet();
        paintLive(g, kind, { id: 2, radius, hue: 90, dormant: false }, pose({ swim: 0.8 }), 1, 0);
        return calls.filter((c) => c[0] === "stroke" || c[0] === "fill").length;
      };
      // only the grains, thinner than half a pixel, are left out
      assert.ok(strokes(30) - strokes(6) <= 1, `${kind}: ${strokes(6)} of ${strokes(30)}`);
    }
  });

  it("the cells of the flat view are painted outside the mask of the water", () => {
    const render = readFileSync(new URL("../sim/render.ts", import.meta.url), "utf8");
    const body = render.slice(render.indexOf("function drawDroplet("), render.indexOf("function drawDensity("));
    const before = body.slice(0, body.indexOf("drawCrowd("));
    let depth = 0;
    let clipAt = 0;
    for (const m of before.matchAll(/ctx\.(save|restore|clip)\(\)/g)) {
      if (m[1] === "save") depth++;
      else if (m[1] === "clip") clipAt = depth;
      else if (depth-- === clipAt) clipAt = 0;
    }
    assert.equal(clipAt, 0);
    assert.ok(before.includes("ctx.clip()"));
  });

  it("the flat view shows no section and only reads the drop", () => {
    const render = readFileSync(new URL("../sim/render.ts", import.meta.url), "utf8");
    assert.ok(!/closeup|from "three"|living-cell/.test(render));
    for (const f of ["./live-body.ts", "./live-scenes.ts", "./lens-2d.ts"]) {
      const code = readFileSync(new URL(f, import.meta.url), "utf8").replace(/^import type.*$/gm, "");
      assert.ok(!/simRandom\(|ensureLazy|Math\.random|\bw\.\w+ = |\bo\.\w+ [+-]?= /.test(code), f);
      assert.ok(!/view3d|from "three"/.test(code), f);
    }
  });
});

describe("scenes between cells close up", () => {
  it("prey that dies in a mouth is swallowed; one that is taken away is not", () => {
    for (const energy of [1, 60]) {
      const w = empty();
      const eater = put(w, "amoeba", 500, 500);
      const prey = put(w, "algae", 500 + eater.radius, 500);
      prey.energy = energy;
      const acts = new CellActs();
      acts.look(w, 0);
      prey.wound = 2.2;
      eater.sated = 0.5;
      acts.look(w, 100);
      assert.ok(acts.bonds.some((b) => b.kind === "eat" && b.a === eater.id && b.b === prey.id));
      w.removeCell(prey.id);
      acts.look(w, 200);
      const e = acts.acts.find((a) => a.kind === "swallow");
      assert.equal(Boolean(e), energy < 10);
      if (e) assert.deepEqual([e.a, e.b, e.who?.id], [eater.id, prey.id, prey.id]);
    }
  });

  it("the prey goes on from where the mouth held it, inward and smaller", () => {
    const eater = { x: 0, y: 0, r: 10 };
    const e: Act = { kind: "swallow", a: 1, b: 2, ax: 0, ay: 0, x: 15, y: 0, r: 8, hue: 0, at: 0 };
    const held = heldAt({ x: 15, y: 0, r: 8 }, eater);
    const first = ghostOf(e, eater, 0)!;
    assert.ok(Math.abs(first.x - held.x) < 1e-9 && Math.abs(first.r - held.r) < 1e-9);
    let last = first;
    for (let t = 0.05; t <= SWALLOWED; t += 0.05) {
      const s = ghostOf(e, eater, t)!;
      assert.ok(s.x < last.x && s.r < last.r);
      last = s;
    }
    const inside = ghostOf(e, eater, SWALLOWED)!;
    assert.ok(inside.x + inside.r < eater.r);
    assert.equal(ghostOf(e, null, 0.2), null);
  });

  it("the eater opens, swells for about two seconds and is itself again; the prey becomes a food bubble", () => {
    const w = empty();
    const eater = put(w, "amoeba", 500, 500);
    const prey = put(w, "algae", 520, 500);
    const e: Act = { kind: "swallow", a: eater.id, b: prey.id, ax: eater.x, ay: eater.y, x: prey.x, y: prey.y, r: prey.radius, hue: prey.hue, at: 0, who: prey };
    w.removeCell(prey.id);
    const before = JSON.stringify(w.capture());
    const s = new LiveScenes();
    let gape = 0;
    let full = 0;
    for (let now = 0; now < ACT_MS.swallow + 2500; now += 16) {
      s.frame(w, seen(w), spotOf(w), now < ACT_MS.swallow ? [e] : [], [], new Map(), 0.016, now);
      const m = s.moods.get(eater.id)!;
      gape = Math.max(gape, m.gape);
      if (m.full > 0.4) full += 16;
    }
    assert.ok(gape > 0.6 && full > 1200 && full < 2800, `${gape} ${full}`);
    const m = s.moods.get(eater.id)!;
    assert.ok(m.gape < 0.02 && m.full < 0.02);
    const inks = (now: number) => {
      const { g, calls } = sheet();
      paintScenes(g, s, [e], [], spotOf(w), () => 1, now, now, 0.2);
      return calls;
    };
    assert.ok(inks(100).some((c) => c[0] === "rotate"), "the prey itself is seen");
    assert.ok(!inks(1800).some((c) => c[0] === "rotate") && inks(1800).some((c) => c[0] === "arc"), "then the bubble");
    assert.equal(JSON.stringify(w.capture()), before);
  });

  it("a crumb that is eaten is drawn into the nearest cell; one that fades is not", () => {
    const w = empty();
    const cell = put(w, "ciliate", 500, 500);
    w.plankton = [
      { ...w.plankton[0]!, x: 512, y: 500, life: 9 },
      { ...w.plankton[0]!, x: 500, y: 514, life: 0.3 },
    ];
    const [eaten, faded] = w.plankton;
    const s = new LiveScenes();
    const frame = (now: number) => s.frame(w, seen(w), spotOf(w), [], [], new Map(), 0.016, now);
    frame(0);
    eaten!.life = 0;
    faded!.life = -0.01;
    w.plankton = [];
    frame(100);
    assert.deepEqual(s.gulps.map((g) => [g.cell, g.x]), [[cell.id, 512]]);
    assert.ok(s.busy(200));
    frame(100 + GULP_MS + 1);
    assert.equal(s.gulps.length, 0);
  });

  it("a parasite turns its head to the host and pumps", () => {
    const w = empty();
    const host = put(w, "algae", 500, 500);
    const guest = put(w, "parasite", 500, 512);
    const bond = { kind: "drain" as const, a: guest.id, b: host.id, hue: 10 };
    const s = new LiveScenes();
    s.frame(w, seen(w), spotOf(w), [], [bond], new Map(), 0.016, 0);
    const turn = guest.angle + s.moods.get(guest.id)!.turn + 0.35;
    assert.ok(Math.cos(turn - Math.atan2(host.y - guest.y, host.x - guest.x)) > 0.99);
    const inks = (clock: number) => {
      const { g, calls } = sheet();
      paintScenes(g, s, [], [bond], spotOf(w), () => 1, clock, clock, 0.2);
      return JSON.stringify(calls);
    };
    assert.notEqual(inks(0), inks(300));
  });

  it("the beat follows the real speed and stands with the drop", () => {
    const w = empty();
    const o = put(w, "ciliate", 500, 500);
    const beatAt = (v: number, dt: number) => {
      o.vx = v;
      o.vy = 0;
      const s = new LiveScenes();
      s.frame(w, seen(w), spotOf(w), [], [], new Map(), 0, 0);
      const from = s.moods.get(o.id)!.beat;
      for (let i = 1; i <= 60; i++) s.frame(w, seen(w), spotOf(w), [], [], new Map(), dt, i * 16);
      return s.moods.get(o.id)!.beat - from;
    };
    assert.ok(beatAt(60, 1 / 60) > 3 * beatAt(0, 1 / 60));
    assert.equal(beatAt(60, 0), 0);
  });

  it("the food bubble empties and the outline of a chosen cell is drawn for each kind", () => {
    const { g, calls } = sheet();
    paintVacuole(g, 0, 0, 5, 30, 1, 0.2);
    assert.equal(calls.length, 0);
    for (const kind of KINDS) traceLive(g, kind, { id: 1, radius: 9, hue: 1, dormant: false }, REST, 2);
    assert.ok(calls.length > KINDS.length);
  });
});
