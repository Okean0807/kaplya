import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { World } from "../sim/world.ts";
import { makeBenchWorld, makeBloodBenchWorld } from "../view3d/bench.ts";
import { SPECK_LIFE, SPECK_NAME, type SpeckKind, type Target } from "./hit-list.ts";
import { artOf, paintPortrait } from "./inspect-art.ts";
import { listThings, THING_GROUPS } from "./xray-target.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const no = () => {};
const mote = { x: 0, y: 0, vx: 0, vy: 0, e: 1, life: 1 };

/** A drop with every kind of free thing in it. */
function things() {
  const w = makeBenchWorld();
  const giver = w.orgs.find((o) => !o.dead)!;
  w.selectedId = giver.id;
  w.shedSelected();
  w.selectedId = null;
  w.releasePhages(3, giver.x, giver.y);
  return { world: w, all: THING_GROUPS.flatMap((g) => listThings(w, g)) };
}

/** A canvas that only counts what is asked of it. */
function sheet() {
  const calls: string[] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => t[k] ?? (k === "globalAlpha" ? 1 : () => (calls.push(k), k.startsWith("create") ? { addColorStop: no } : undefined)),
    set: (t, k: string, v) => ((t[k] = v), true),
  });
  return { g: g as unknown as CanvasRenderingContext2D, calls };
}

const { ObjectCard, ObjectPicker } = await import("../components/hud/object-picker.tsx");
const { EasyCellCard } = await import("../components/easy/easy-cell-card.tsx");
const { ICONS } = await import("../components/easy/icons.tsx");
const draw = (type: unknown, props: object) => renderToStaticMarkup(createElement(type as ComponentType, props));

describe("the cards over the drop", () => {
  it("every thing and speck has a drawn sign of its own", () => {
    const { all } = things();
    const targets: Exclude<Target, { type: "cell" }>[] = [
      ...all.map((thing) => ({ type: "thing" as const, thing })),
      ...(Object.keys(SPECK_NAME) as SpeckKind[]).map((kind) => ({ type: "speck" as const, speck: { kind, item: mote } })),
    ];
    assert.ok(all.length >= 2);
    for (const t of targets) assert.ok(artOf(t).icon in ICONS, t.type);
  });

  it("the line under the name of a speck is short and says honestly what is not alive", () => {
    for (const kind of Object.keys(SPECK_NAME) as SpeckKind[]) {
      const [easy, science] = SPECK_LIFE[kind];
      assert.ok(easy.length <= 45 && science.length <= 45, kind);
      if (kind !== "plankton") assert.match(easy, /^не живо/, kind);
    }
  });

  it("a thing that is not alive opens as a glass card with a picture, a status and a small button", () => {
    const { world, all } = things();
    const thing = all.find((t) => t.kind === "vesicle")!;
    const html = draw(ObjectCard, { world, target: { type: "thing", thing }, onOpen: no, onClose: no });
    assert.match(html, /data-inspect="object"/);
    assert.match(html, /kaplya-panel kaplya-pop/);
    assert.match(html, /kaplya-medallion/);
    assert.match(html, /<h2 class="[^"]*font-sans/);
    assert.ok(!html.includes("font-display"), "no serif: it has no Cyrillic letters");
    assert.match(html, /не живой: посылка от клетки/);
    assert.match(html, /aria-label="Закрыть"/);
    const open = html.match(/<button[^>]*class="([^"]*)"[^>]*>(?:(?!<\/button>).)*Открыть разрез/)![1]!;
    assert.ok(open.includes("self-end") && !open.includes("w-full"), open);
  });

  it("a speck has no section, and a thing that is gone says so", () => {
    const { world, all } = things();
    const speck = draw(ObjectCard, { world, target: { type: "speck", speck: { kind: "mineral", item: mote } }, onOpen: no, onClose: no });
    assert.match(speck, /не живое: соли для зелёных клеток/);
    assert.ok(!speck.includes("Открыть разрез"));
    const gone = draw(ObjectCard, { world: new World(5), target: { type: "thing", thing: all[0]! }, onOpen: no, onClose: no });
    assert.match(gone, /Этого объекта в капле уже нет\./);
    assert.ok(!gone.includes("Открыть разрез"));
  });

  it("the list of objects under a finger shows a picture in every line and cuts no text", () => {
    const { world, all } = things();
    const cell = world.orgs.find((o) => !o.dead)!;
    const targets: Target[] = [{ type: "cell", id: cell.id }, { type: "thing", thing: all[0]! }, { type: "speck", speck: { kind: "toxin", item: mote } }];
    const html = draw(ObjectPicker, { world, targets, onPick: no, onClose: no });
    assert.equal(html.match(/kaplya-medallion/g)!.length, 3);
    assert.match(html, new RegExp(`data-portrait="${cell.id}"`));
    assert.ok(!html.includes("truncate"));
  });

  it("the card of a cell keeps its mood beside the portrait, and its title is not a serif", () => {
    const dial = { pct: 50, word: "норма" };
    const cell = { mood: { face: "happy", text: "Всё спокойно" }, size: dial, food: dial, health: dial, speed: dial };
    const props = { name: "Рябь-1", cell, follow: false, moving: true, onSize: no, onFood: no, onHealth: no, onSpeed: no, onSplit: no, onRemove: no, onFollow: no, onInside: no, onClose: no };
    const html = draw(EasyCellCard, { ...props, art: createElement("canvas", { "data-portrait": 1 }) });
    assert.match(html, /data-portrait="1"[\s\S]*data-mood="happy"/);
    assert.match(html, /<h2 class="[^"]*font-sans/);
    assert.ok(!html.includes("font-display"));
    assert.ok(!draw(EasyCellCard, props).includes("data-mood"), "without a portrait the face stands alone");
  });

  it("a portrait is painted for every cell of both drops, and nothing is written to the drop", () => {
    for (const world of [makeBenchWorld(), makeBloodBenchWorld()]) {
      const before = JSON.stringify(world.capture());
      for (const o of world.orgs.filter((c) => !c.dead)) {
        const { g, calls } = sheet();
        paintPortrait(g, 88, o, null);
        assert.ok(calls.includes("fill") || calls.includes("arc"), String(o.form));
      }
      assert.equal(JSON.stringify(world.capture()), before);
    }
    for (const path of ["./inspect-art.ts", "../components/hud/inspect-card.tsx", "../components/hud/object-picker.tsx"]) assert.ok(!/simRandom\(|Math\.random/.test(read(path)), path);
    // the glass appears without moving for a person who asked for less motion
    assert.match(read("../styles.css"), /prefers-reduced-motion: reduce\)\s*\{[^@]*\.kaplya-pop/);
  });
});
