/** «★ не стареет», the descendants of a favourite and the pace ×½: all of it lives on the screen and leaves the model as it is. */
import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DE } from "../i18n/dict/de.ts";
import { EN } from "../i18n/dict/en.ts";
import { makeTranslator } from "../i18n/translate.ts";
import { launchSpore } from "../sim/world/reproduction.ts";
import { cloneGenome, type Organism } from "../sim/world/shared.ts";
import { World } from "../sim/world.ts";
import { AGELESS_BLOOD, AGELESS_CARD, AGELESS_NAME, AGELESS_NOTE, AGELESS_OFF, AGELESS_TEST, agelessNow, HOLD_AGE, holdAge, liveAgeless, loadAgeless, saveAgeless } from "./ageless.ts";
import { startBlood } from "./blood.ts";
import { diary, DiaryBook } from "./cell-diary.ts";
import { ambienceOf, DropFx, KIN_TONE, MAX_KIN } from "./drop-fx.ts";
import { DYNASTY_NOTE, DynastyBook, dynastyText, SPORE_WAIT } from "./dynasty.ts";
import { EASY_SPEEDS } from "./easy.ts";
import { readCellDetails } from "./inspect.ts";
import { HALF, LiveClock, livePace, paceOf, paceText, setPace, tapPace } from "./live-clock.ts";

const { CellStory } = await import("../components/hud/cell-story.tsx");
const { FavoritesDock } = await import("../components/hud/favorites.tsx");
const { TopArc } = await import("../components/easy/top-arc.tsx");
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const no = () => undefined;
const alive = (w: World) => w.orgs.filter((o) => !o.dead);
const star = (o: Organism) => ({ id: o.id, name: `К-${o.id}`, hue: 90 });
const kill = (w: World, o: Organism) => {
  o.dead = true;
  w.orgs = w.orgs.filter((x) => x !== o);
};
const dock = (w: World) => renderToStaticMarkup(createElement(FavoritesDock, { getWorld: () => w, selected: null, busy: false, ageless: true, onAgeless: no, onPick: no, startOpen: true }));
const story = (w: World, o: Organism) => renderToStaticMarkup(createElement(CellStory, { world: w, details: readCellDetails(w, o.id)!, science: false, doing: null }));

afterEach(() => {
  liveAgeless.on = false;
  liveAgeless.held = () => [];
  livePace.half = false;
  diary.clear();
});

/** Frames of the real clock of the screen: at ×20 one frame is 0.033 s of the drop. */
const frames = (w: World, n: number) => {
  const clock = new LiveClock(() => 0);
  w.speed = 20;
  for (let i = 0; i < n; i++) clock.frame(w, 1 / 60);
};

describe("«★ не стареет»", () => {
  it("holds the age of a grown favourite at 8 s through the clock of the screen, and of nobody else", () => {
    const w = new World(11);
    const [a, b, young] = alive(w) as [Organism, Organism, Organism];
    const book = new DiaryBook();
    book.look(w, 0);
    assert.ok(book.add(w, star(a)) && book.add(w, star(young)));
    [a.age, b.age, young.age] = [15, 15, 1];
    liveAgeless.on = true;
    liveAgeless.held = (x) => book.bodies(x);
    frames(w, 30);
    assert.ok(a.age >= HOLD_AGE && a.age < HOLD_AGE + 0.1, `${a.age}`);
    assert.ok(b.age > 15.5, "a cell without a star goes on ageing");
    assert.ok(young.age > 1.5 && young.age < 3, "a young one grows up");
  });

  it("does nothing when it is off, in the blood, under a protocol, or for a star of another drop", () => {
    const w = new World(11);
    const o = alive(w)[0]!;
    const book = new DiaryBook();
    book.look(w, 0);
    book.add(w, star(o));
    liveAgeless.held = (x) => book.bodies(x);
    o.age = 12;
    frames(w, 10);
    assert.ok(o.age > 12, "off");
    assert.equal(book.bodies(new World(11)).length, 0, "the other drop has cells with the same numbers");
    w.protocolLock = true;
    holdAge(w, [o]);
    assert.ok(o.age > 12);
    const blood = new World(3);
    startBlood(blood, "healthy");
    const red = alive(blood)[0]!;
    red.age = 20;
    liveAgeless.on = true;
    assert.equal(agelessNow(blood), false);
    holdAge(blood, [red]);
    assert.equal(red.age, 20);
  });

  it("adds no key to a save, draws no random number and changes nothing but the age", () => {
    const w = new World(11);
    const o = alive(w)[0]!;
    o.age = 15;
    const all = () => JSON.stringify(w.capture());
    const before = all();
    holdAge(w, [o]);
    assert.notEqual(all(), before);
    o.age = 15;
    assert.equal(all(), before);
  });

  it("is on by default, is remembered, and lives without a store", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    assert.equal(loadAgeless(store), true);
    saveAgeless(store, false);
    assert.equal(loadAgeless(store), false);
    saveAgeless(store, true);
    assert.equal(loadAgeless(store), true);
    const broken = {
      getItem: (): string => {
        throw new Error("private");
      },
      setItem: () => {
        throw new Error("private");
      },
    };
    assert.equal(loadAgeless(broken), true);
    assert.doesNotThrow(() => saveAgeless(broken, false));
    assert.equal(loadAgeless(null), true);
  });

  it("is told in the card of the star only, and the list has the switch", () => {
    const w = new World(11);
    const [o, other] = alive(w) as [Organism, Organism];
    diary.look(w, 0);
    diary.add(w, star(o));
    liveAgeless.on = true;
    assert.ok(story(w, o).includes(AGELESS_CARD));
    assert.match(story(w, o), /data-dynasty/);
    assert.doesNotMatch(story(w, other), /data-ageless|data-dynasty/);
    assert.match(dock(w), /role="switch" aria-checked="true"/);
    assert.ok(dock(w).includes(AGELESS_NOTE));
    liveAgeless.on = false;
    assert.ok(!story(w, o).includes(AGELESS_CARD));
    assert.match(story(w, o), /data-dynasty/);
  });
});

describe("the dynasty of a favourite", () => {
  it("counts daughters and their daughters, the eldest first, and nobody else", () => {
    const w = new World(5);
    const book = new DynastyBook();
    const roots = alive(w).map((o) => o.id);
    const mother = new Map(alive(w).map((o) => [o.id, o.id]));
    book.look(w, roots);
    let most = 0;
    for (let i = 1; i <= 30 * 30; i++) {
      w.step(1 / 30);
      for (const o of [...w.orgs].sort((a, b) => a.id - b.id)) if (!mother.has(o.id) && mother.has(o.parentId)) mother.set(o.id, mother.get(o.parentId)!);
      if (i % 8 === 0) book.look(w, roots);
    }
    book.look(w, roots);
    let sure = 0;
    for (const id of roots) {
      const line = book.read(id).living;
      most = Math.max(most, line.length);
      assert.deepEqual(line.map((o) => o.id), [...line.map((o) => o.id)].sort((a, b) => a - b));
      assert.ok(line.every((o) => !o.dead && o.id !== id));
      for (const o of alive(w)) if (o.id !== id && mother.get(o.id) === id && ++sure) assert.ok(line.includes(o), `${o.id} of ${id}`);
      // whoever came by division belongs to one line only
      for (const o of line) if (mother.has(o.id)) assert.equal(mother.get(o.id), id);
    }
    assert.ok(sure > 5 && most > 0, `${sure} ${most}`);
  });

  it("counts a spore, and the cell that comes out of it, though it names no mother", () => {
    const w = new World(5);
    const o = alive(w)[0]!;
    // twins would hide the mother
    o.speed = 0.4321;
    const book = new DynastyBook();
    book.look(w, [o.id]);
    launchSpore(w, o, cloneGenome(o), o.genes);
    const s = w.spores.at(-1)!;
    book.look(w, [o.id]);
    assert.deepEqual([book.read(o.id).spores, book.read(o.id).living.length], [1, 0]);
    let child: Organism | undefined;
    for (let i = 0; i < 4000 && !child; i++) {
      // the bed that a spore asks for is not the question here
      w.step(1 / 30);
      if (!w.spores.includes(s) && !w.orgs.some((x) => x.genes === s.genes && x.id !== o.id)) break;
      child = w.orgs.find((x) => x.genes === s.genes && x.id !== o.id);
      if (i % 8 === 0 || child) book.look(w, [o.id]);
    }
    if (!child) {
      // eaten or washed away: a birth is made by hand, as the model does it
      child = { ...o, id: 1e6, parentId: -1, dead: false, genes: s.genes } as Organism;
      w.orgs = [...w.orgs, child];
      book.look(w, [o.id]);
    }
    assert.equal(child.parentId, -1);
    assert.ok(book.read(o.id).living.includes(child));
  });

  it("leaves out a spore that may have come from a stranger", () => {
    const w = new World(5);
    const [o, twin] = alive(w) as [Organism, Organism];
    Object.assign(twin, cloneGenome(o), { lineage: o.lineage });
    const book = new DynastyBook();
    book.look(w, [o.id]);
    launchSpore(w, o, cloneGenome(o), o.genes);
    book.look(w, [o.id]);
    assert.equal(book.read(o.id).spores, 0);
  });

  it("reads the drop only", () => {
    const w = new World(5);
    const same = JSON.stringify(w.capture());
    const book = new DynastyBook();
    book.look(w, alive(w).map((o) => o.id));
    book.look(w, []);
    assert.equal(JSON.stringify(w.capture()), same);
  });

  it("a dead star shows the way to its eldest living descendant, or that a spore is awaited", () => {
    const w = new World(5);
    const [o, a, b] = alive(w) as [Organism, Organism, Organism];
    o.speed = 0.4321;
    [a.parentId, b.parentId] = [o.id, a.id];
    diary.look(w, 0);
    diary.add(w, star(o));
    assert.deepEqual(diary.dynasty(o.id).living, [a, b]);
    assert.doesNotMatch(dock(w), /К потомку/);
    assert.ok(dock(w).includes(dynastyText({ living: [a, b], spores: 0 })) && dock(w).includes(DYNASTY_NOTE));
    launchSpore(w, o, cloneGenome(o), o.genes);
    diary.look(w, 300);
    kill(w, o);
    diary.look(w, 600);
    assert.match(dock(w), /К потомку/);
    assert.equal(diary.dynasty(o.id).living[0], a, "the eldest");
    kill(w, a);
    diary.look(w, 900);
    assert.equal(diary.dynasty(o.id).living[0], b, "a granddaughter stays though the daughter is gone");
    kill(w, b);
    diary.look(w, 1200);
    assert.ok(dock(w).includes(SPORE_WAIT) && !dock(w).includes("К потомку"));
    w.spores = [];
    diary.look(w, 1500);
    assert.match(dock(w), /Потомков не осталось/);
    const app = read("../components/droplet-app.tsx");
    assert.match(app, /onPick=\{\(id\) => \{[^}]*world\.selectedId = id;\s+sync\(\);\s+applyFollow\(true\);/);
    assert.match(read("../components/hud/favorites.tsx"), /onHeir=\{go\}/);
  });

  it("the blood has no dynasties and no switch that would promise something", () => {
    const w = new World(3);
    startBlood(w, "healthy");
    const o = alive(w)[0]!;
    diary.look(w, 0);
    diary.add(w, star(o));
    liveAgeless.on = true;
    assert.ok(dock(w).includes(AGELESS_BLOOD) && !dock(w).includes("data-dynasty"));
    assert.doesNotMatch(story(w, o), /data-dynasty|data-ageless/);
  });

  it("descendants wear one thin ring without a star, at most 24, and never a favourite", () => {
    const w = new World(29);
    const all = alive(w);
    const o = all[0]!;
    for (const x of all.slice(1, 40)) x.parentId = o.id;
    const book = new DiaryBook();
    book.look(w, 0);
    book.add(w, star(o));
    book.add(w, star(all[1]!));
    const kin = book.descendants(MAX_KIN);
    assert.equal(kin.size, Math.min(MAX_KIN, all.length - 2));
    assert.ok(!kin.has(o.id) && !kin.has(all[1]!.id));
    const fx = new DropFx();
    const drawn = () => fx.sprites(ambienceOf(w), 0, 300, w, (c) => ({ x: c.x, y: c.y }));
    const plain = drawn().length;
    fx.mark(new Set(), 0, new Set([...kin].slice(0, 5)));
    const rings = drawn().filter((s) => s.tone === KIN_TONE);
    assert.equal(drawn().length, plain + 5);
    assert.ok(rings.length === 5 && rings.every((s) => s.shape === "ring" && s.flat));
    const layer = read("../view3d/drop-fx-layer.ts");
    assert.match(layer, /MAX_MARKS \* MARK_SPRITES \+ MAX_KIN/, "the one mesh has room for them, so there is no new draw call");
  });
});

describe("the pace ×½", () => {
  it("a second tap on ×1 halves the clock of the screen, a third gives it back, another speed forgets it", () => {
    const w = new World(2);
    w.setSpeed(5);
    tapPace(w, 1);
    assert.deepEqual([w.speed, paceOf(w.speed)], [1, 1]);
    tapPace(w, 1);
    assert.deepEqual([w.speed, paceOf(w.speed), paceText(paceOf(w.speed))], [1, HALF, "½"]);
    tapPace(w, 1);
    assert.equal(paceOf(w.speed), 1);
    tapPace(w, 1);
    tapPace(w, 20);
    assert.equal(paceOf(w.speed), 20);
    tapPace(w, 1);
    assert.equal(paceOf(w.speed), 1);
    assert.deepEqual([...EASY_SPEEDS], [1, 5, 20]);
  });

  it("a tap on a pause goes on at the pace that the button shows", () => {
    const w = new World(2);
    for (const half of [false, true]) {
      setPace(w, 1, half);
      w.paused = true;
      tapPace(w, 1);
      assert.deepEqual([w.paused, livePace.half], [false, half]);
    }
    setPace(w, 5, true);
    assert.equal(livePace.half, false, "only ×1 can be halved");
  });

  it("the drop lives half as long in the same time, and the model knows of ×1 only", () => {
    const lived = (half: boolean) => {
      const w = new World(2);
      setPace(w, 1, half);
      const clock = new LiveClock(() => 0);
      const from = w.time;
      for (let i = 0; i < 600; i++) clock.frame(w, 1 / 60);
      assert.equal(w.capture().speed ?? w.speed, 1);
      return w.time - from;
    };
    const ratio = lived(false) / lived(true);
    assert.ok(ratio > 1.9 && ratio < 2.1, `${ratio}`);
  });

  it("the button says ×½, and «Наука» has it in its menu", () => {
    const w = new World(2);
    const arc = () => renderToStaticMarkup(createElement(TopArc, { containerRef: { current: null }, snap: w.snapshot(), world: "water", onWorld: no, onMode: no, onTogglePause: no, onSetSpeed: no, view: "2d", glOk: true, onChooseView: no, soundOn: false, onToggleSound: no, onWorlds: no, onHelp: no, onFeedback: no, crowded: false }));
    setPace(w, 1);
    assert.match(arc(), />×1</);
    setPace(w, 1, true);
    assert.match(arc(), />×½</);
    assert.doesNotMatch(arc(), />×1</);
    assert.match(read("../components/hud/top-hud.tsx"), /\[HALF, \.\.\.SPEEDS\]/);
  });
});

it("every new line is there in RU, EN and DE, without Cyrillic and without «Sie»", () => {
  const [en, de] = [makeTranslator(EN, "en"), makeTranslator(DE, "de")];
  const lines = [AGELESS_NAME, AGELESS_NOTE, AGELESS_OFF, AGELESS_TEST, AGELESS_BLOOD, AGELESS_CARD, DYNASTY_NOTE, SPORE_WAIT, "Потомков не осталось", "К потомку", "Род", "Замедлить время вдвое", "Обычная скорость, ещё касание замедлит вдвое", "Вдвое медленнее, ещё касание вернёт обычную скорость", dynastyText({ living: [], spores: 2 })];
  for (const text of lines) {
    for (const say of [en(text), de(text)]) assert.doesNotMatch(say, /[а-яё]/i, say);
    assert.notEqual(en(text), de(text));
    assert.doesNotMatch(de(text), /\bSie\b|\bIhr/);
    assert.doesNotMatch(text + en(text) + de(text), /:/);
  }
});
