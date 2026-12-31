import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CX, CY, roleOf } from "../sim/world/shared.ts";
import { World } from "../sim/world.ts";
import * as THREE from "three";
import { makeBloodBenchWorld } from "../view3d/bench.ts";
import { CameraRig } from "../view3d/camera.ts";
import { collectOrganisms, createOrgFrame, recordPoses } from "../view3d/data.ts";
import { PoseBuffer } from "../view3d/interp.ts";
import { capOf } from "../view3d/units.ts";
import { DropFxLayer } from "../view3d/drop-fx-layer.ts";
import { makeTranslator } from "../i18n/translate.ts";
import { DE } from "../i18n/dict/de.ts";
import { EN } from "../i18n/dict/en.ts";
import { startBlood } from "./blood.ts";
import { readBloodLook } from "./blood-look.ts";
import { agoText, CURVE_S, curvePath, diary, DiaryBook, LIFE, MAX_FAVORITES, readKin, stateChips, UNKNOWN_END, vitalsOf } from "./cell-diary.ts";
import { ambienceOf, DropFx, dropFx } from "./drop-fx.ts";
import { easyCell } from "./easy.ts";
import { readCellDetails } from "./inspect.ts";
import { lifeFlows } from "./life-flows.ts";

const { CellStory } = await import("../components/hud/cell-story.tsx");
const { FavoritesDock, StarButton } = await import("../components/hud/favorites.tsx");
const draw = (type: unknown, props: object) => renderToStaticMarkup(createElement(type as ComponentType, props));
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const no = () => undefined;
const DT = 0.05;

/** Lives `seconds` of the drop; a look every step, a quarter of a second of watching between two looks. */
function live(book: DiaryBook, w: World, seconds: number, clock: { ms: number }, each?: () => void) {
  for (let i = 0; i < seconds / DT; i++) {
    w.step(DT);
    each?.();
    clock.ms += 250;
    book.look(w, clock.ms);
  }
}
const star = (id: number) => ({ id, name: `К-${id}`, hue: 90 });
const alive = (w: World) => w.orgs.filter((o) => !o.dead);

describe("the diary of a cell", () => {
  it("tells no past: the first look opens an empty page, and the curve covers 30 s of watching", () => {
    const w = new World(5);
    lifeFlows.watch(w);
    for (let i = 0; i < 100; i++) w.step(DT);
    const book = new DiaryBook();
    const clock = { ms: 1000 };
    w.selectedId = alive(w)[0]!.id;
    book.look(w, clock.ms);
    const d = book.read(w.selectedId)!;
    assert.deepEqual(d.events, []);
    assert.equal(d.points.length, 1);
    const id = w.selectedId;
    w.orgs = w.orgs.filter((o) => o.id === id);
    live(book, w, 8, clock, () => {
      const o = w.find(id);
      if (o) Object.assign(o, { energy: 30, age: 1 });
    });
    assert.ok(d.points.length > 60 && d.points.length < 140, String(d.points.length));
    const span = d.points.at(-1)!.t - d.points[0]!.t;
    assert.ok(span > CURVE_S - 1 && span <= CURVE_S + 1, String(span));
    assert.match(curvePath(d.points, "energy", 120, 24), /^M0\.0 [\d.]+(L[\d.]+ [\d.]+)+$/);
    // time stands on a pause
    const now = book.now;
    book.look(w, clock.ms + 5000);
    assert.equal(book.now, now);
    // a cell that is neither open nor a favourite is forgotten
    w.selectedId = null;
    book.look(w, clock.ms + 6000);
    assert.equal(book.read(id), undefined);
  });

  it("writes meals, bites, sleep, infection and children as they are seen", () => {
    const w = new World(7);
    lifeFlows.watch(w);
    const book = new DiaryBook();
    const [a, b] = alive(w);
    const clock = { ms: 0 };
    book.add(w, star(a!.id));
    book.add(w, star(b!.id));
    book.look(w, clock.ms);
    const seen = (id: number) => book.read(id)!.events.map((e) => e.kind);
    w.time += 0.1;
    w.activity!.ate(a!, b!.id, w.time);
    a!.dormant = true;
    b!.children++;
    b!.infection = { ...(b!.infection ?? {}), lysogenic: false, elapsed: 0 } as NonNullable<typeof b.infection>;
    book.look(w, (clock.ms += 250));
    assert.deepEqual(new Set(seen(a!.id)), new Set(["ate", "asleep"]));
    assert.deepEqual(new Set(seen(b!.id)), new Set(["bitten", "divided", "ill"]));
    assert.ok(book.read(a!.id)!.events.find((e) => e.kind === "asleep")!.note, "the reason of the sleep");
    w.time += 0.1;
    a!.dormant = false;
    b!.infection = null;
    book.look(w, (clock.ms += 250));
    assert.ok(seen(a!.id).includes("awake") && seen(b!.id).includes("well"));
  });

  it("a favourite that died stays with the time and the cause of the model", () => {
    const w = new World(9);
    const book = new DiaryBook();
    const [a, b, c, d] = alive(w);
    for (const o of [a, b, c, d]) assert.ok(book.add(w, star(o!.id)));
    book.look(w, 0);
    Object.assign(a!, { osmoticHurt: 1.2 });
    w.kill(a!, false, "osmoticStress");
    Object.assign(b!, { energy: 0, wound: 1 });
    w.kill(b!, false, "predation");
    w.kill(c!, false, "starvation");
    w.removeCell(d!.id);
    book.taken(d!.id);
    w.time += 0.1;
    book.look(w, 250);
    const why = (id: number) => book.read(id)!.end!.why;
    assert.equal(why(a!.id), "Соль выжала клетку");
    assert.equal(why(b!.id), "Клетку съели");
    assert.equal(why(c!.id), UNKNOWN_END, "a full cell without a wound: the drop does not say");
    assert.equal(why(d!.id), "Её убрали из капли");
    assert.equal(book.favorites.length, 4);
    assert.equal(book.marked().size, 0);
    w.time += 0.5;
    book.look(w, 3250);
    assert.equal(agoText(book.now, book.read(a!.id)!.end!.t), "1 с назад");
    book.remove(a!.id);
    assert.equal(book.favorites.length, 3);
  });

  it("names the causes in real drops of water by the rule of the model", () => {
    const w = new World(11);
    const book = new DiaryBook();
    const clock = { ms: 0 };
    const said = new Set<string>();
    let ends = 0;
    for (const o of alive(w).slice(0, MAX_FAVORITES)) book.add(w, star(o.id));
    live(book, w, 40, clock, () => {
      for (const f of [...book.favorites]) {
        const end = book.read(f.id)?.end;
        if (!end) continue;
        ends++;
        said.add(end.why);
        book.remove(f.id);
      }
      for (const o of alive(w)) if (book.favorites.length < MAX_FAVORITES && !book.isFavorite(o.id)) book.add(w, star(o.id));
    });
    assert.ok(ends > 3, String(ends));
    assert.ok([...said].some((why) => why !== UNKNOWN_END), [...said].join());
  });

  it("the list is full at eight, and another drop empties it", () => {
    const w = new World(13);
    const book = new DiaryBook();
    const cells = alive(w);
    cells.slice(0, MAX_FAVORITES).forEach((o) => assert.ok(book.add(w, star(o.id))));
    assert.equal(book.add(w, star(cells[MAX_FAVORITES]!.id)), false);
    assert.equal(book.favorites.length, MAX_FAVORITES);
    const kept = JSON.stringify(w.capture());
    book.look(w, 0);
    assert.equal(book.favorites.length, MAX_FAVORITES);
    assert.ok(w.applyCapture(kept));
    book.look(w, 250);
    assert.equal(book.favorites.length, 0, "a restored drop");
    book.add(w, star(alive(w)[0]!.id));
    startBlood(w, "healthy");
    book.look(w, 500);
    assert.equal(book.favorites.length, 0, "blood instead of water");
    book.add(w, star(alive(w)[0]!.id));
    book.look(new World(13), 750);
    assert.equal(book.favorites.length, 0, "a fresh drop");
  });

  it("changes neither the drop nor its chance", () => {
    for (const make of [() => new World(17), makeBloodBenchWorld]) {
      const run = (watched: boolean) => {
        const w = make();
        const book = new DiaryBook();
        const clock = { ms: 0 };
        if (watched) for (const o of alive(w).slice(0, 8)) book.add(w, star(o.id));
        for (let i = 0; i < 60; i++) {
          w.step(DT);
          if (watched) book.look(w, (clock.ms += 250));
        }
        return JSON.stringify(w.capture());
      };
      assert.equal(run(true), run(false));
    }
    for (const path of ["./cell-diary.ts", "./water-colors.ts", "../components/hud/cell-story.tsx", "../components/hud/favorites.tsx", "../components/water-colors.tsx"]) assert.doesNotMatch(read(path), /simRandom|Math\.random|ensureLazy|localStorage/, path);
  });
});

describe("a clumped red cell", () => {
  const w = new World(3);
  startBlood(w, "healthy");
  w.typeDrop();
  w.blood!.groups!.own = "O";
  assert.ok(w.treat("transfusion", CX, CY, false, "A"));
  const id = [...w.blood!.groups!.stuck.keys()][0]!;

  it("says that it carries no oxygen, in three languages", () => {
    const look = readBloodLook(w, id)!;
    assert.equal(look.stuck, true);
    const { mood } = easyCell(readCellDetails(w, id)!, look, w);
    assert.deepEqual(mood, { face: "sad", text: "Слиплась в комок, кислород не разносит" });
    assert.match(makeTranslator(EN, "en")(mood.text), /clump.*no oxygen/);
    assert.match(makeTranslator(DE, "de")(mood.text), /Klumpen.*keinen Sauerstoff/);
    assert.ok(stateChips(w, w.find(id)!, look).some((c) => c.text === "В комке" && c.bad));
    assert.equal(vitalsOf(w.find(id)!, look).store, look.oxygen);
    const free = alive(w).find((o) => o.form === "erythrocyte" && !w.blood!.groups!.stuck.has(o.id) && !w.blood!.disease.parasites.has(o.id))!;
    assert.equal(easyCell(readCellDetails(w, free.id)!, readBloodLook(w, free.id), w).mood.text, "Развозит кислород");
  });
});

describe("genes beside the others", () => {
  it("compares with the living ones of the same species, and says so when there are too few", () => {
    const w = new World(19);
    const me = alive(w)[0]!;
    for (const o of w.orgs) if (o !== me) o.lineage = me.lineage;
    for (const o of w.orgs) o.speed = 0.4;
    me.speed = 0.8;
    const row = () => readKin(w, readCellDetails(w, me.id)!, roleOf).rows.find((r) => r.key === "speed")!;
    assert.deepEqual([row().side, row().word], [1, "быстрее среднего"]);
    me.speed = 0.1;
    assert.equal(row().word, "медленнее среднего");
    me.speed = 0.41;
    assert.equal(row().word, "как у всех");
    w.orgs = [me];
    const alone = readKin(w, readCellDetails(w, me.id)!, roleOf);
    assert.equal(alone.by, null);
    assert.ok(alone.rows.length >= 14 && alone.rows.every((r) => r.word === ""));
  });

  it("in blood shows only the genes that do something there", () => {
    const w = makeBloodBenchWorld();
    const kin = readKin(w, readCellDetails(w, alive(w).find((o) => o.form === "erythrocyte")!.id)!, roleOf);
    assert.deepEqual(kin.rows.map((r) => r.key).sort(), ["size", "speed"]);
    assert.equal(kin.by, "form");
  });
});

describe("the card and the list", () => {
  const w = new World(23);
  const o = alive(w)[0]!;
  w.selectedId = o.id;
  diary.look(w, 0);
  for (let i = 1; i < 12; i++) {
    w.step(DT);
    diary.look(w, i * 300);
  }
  const details = readCellDetails(w, o.id)!;

  it("has three tabs, a fourth one with dials in «Чайник», and three curves", () => {
    const html = draw(CellStory, { world: w, details, science: false, doing: null, edit: createElement("i") });
    assert.deepEqual([...html.matchAll(/role="tab"[^>]*>([^<]+)</g)].map((m) => m[1]), ["Сейчас", "Гены и паспорт", "Лента жизни", "Изменить"]);
    assert.equal(draw(CellStory, { world: w, details, science: true, doing: null }).match(/role="tab"/g)!.length, 3);
    assert.equal(html.match(/data-curve=/g)!.length, 3);
    assert.equal(html.match(/<path d="M[\d.]+ [\d.]+L/g)!.length, 3, "every curve has a line");
    assert.equal(html.match(/role="meter"/g)!.length, 3);
    assert.match(html, /Возраст/);
  });

  it("the star adds and takes away, and the button of the list is there only with favourites", () => {
    diary.clear();
    diary.look(w, 5000);
    const dock = () => draw(FavoritesDock, { getWorld: () => w, selected: null, busy: false, onPick: no });
    assert.equal(dock(), "");
    const f = { id: o.id, name: details.name, hue: 90 };
    assert.match(draw(StarButton, { world: w, favorite: f }), /aria-label="В избранное" aria-pressed="false"/);
    assert.ok(diary.add(w, f));
    assert.match(draw(StarButton, { world: w, favorite: f }), /aria-label="Убрать из избранного" aria-pressed="true"/);
    assert.match(dock(), /Избранное: 1/);
    diary.clear();
    assert.equal(dock(), "");
  });

  it("the app feeds the diary, marks the living, follows a tapped favourite and shows the table in water only", () => {
    const app = read("../components/droplet-app.tsx");
    assert.match(app, /diary\.look\(world\);\s+dropFx\.mark\(diary\.marked\(\), performance\.now\(\), diary\.descendants\(MAX_KIN\)\);/);
    assert.match(app, /world\.selectedId = id;\s+sync\(\);\s+applyFollow\(true\);/);
    assert.match(app, /waterOpen && kind === "water"/);
    for (const kind of Object.keys(LIFE) as (keyof typeof LIFE)[]) assert.ok(LIFE[kind].text);
    const layout = read("../components/easy/drop-pulse.tsx");
    assert.match(layout, /flex flex-col items-start gap-1\.5 short:flex-row/, "nothing stands beside the pulse under the counter");
  });
});

describe("the mark of a favourite", () => {
  it("is three sprites of the flat view around its body, and nothing without favourites", () => {
    const w = new World(29);
    const o = alive(w)[0]!;
    const fx = new DropFx();
    const all = () => fx.sprites(ambienceOf(w), 0, 300, w, (c) => ({ x: c.x, y: c.y }));
    const plain = all().length;
    assert.equal(fx.busy(10_000), false);
    fx.mark(new Set([o.id]), 10_000);
    assert.equal(fx.busy(10_010), true, "a drop on a pause is painted again");
    const more = all().filter((s) => s.tone[0] === 255 && s.tone[1] === 214);
    assert.equal(all().length, plain + 3);
    assert.deepEqual(more.map((s) => s.shape), ["cloud", "ring", "star"]);
    assert.ok(more.every((s) => s.flat && Math.hypot(s.x - o.x, s.y - o.y) < o.radius * 2 + 10));
    fx.mark(new Set(), 20_000);
    assert.equal(all().length, plain);
  });

  it("in 3D adds instances to the one mesh of the effects and no draw call", () => {
    const w = new World(29);
    const frame = createOrgFrame();
    const poses = new PoseBuffer();
    recordPoses(w, poses, 0);
    collectOrganisms(w, poses, 0, frame);
    // the atlas of the pictures is painted on a canvas, which node does not have
    const pen: unknown = new Proxy(no, { get: () => pen, apply: () => pen, set: () => true });
    const page = globalThis as { document?: unknown };
    page.document = { createElement: () => ({ getContext: () => pen }) };
    const layer = new DropFxLayer();
    delete page.document;
    const meshes = () => {
      let n = 0;
      layer.group.traverse((x) => void (n += x instanceof THREE.Mesh ? 1 : 0));
      return n;
    };
    const drawn = () => {
      layer.update(frame, { cap: capOf(w.droplet) } as never, ambienceOf(w), 0, 0.01, w);
      const mesh = layer.group.children.map((x) => (x as THREE.Mesh).geometry).find((g) => g instanceof THREE.InstancedBufferGeometry) as THREE.InstancedBufferGeometry;
      return [meshes(), mesh.instanceCount];
    };
    dropFx.mark(new Set(), 0);
    const [count, plain] = drawn();
    dropFx.mark(new Set(alive(w).slice(0, 2).map((o) => o.id)), 0);
    assert.deepEqual(drawn(), [count, plain! + 6]);
    dropFx.mark(new Set(), 0);
    assert.deepEqual(drawn(), [count, plain]);
    layer.dispose();
  });

  it("the camera of the volume view lets the cell go when it is pulled aside, not when it is turned or brought closer", () => {
    const rig = () => {
      const events = { addEventListener: no, removeEventListener: no };
      const r = new CameraRig({ ...events, style: {}, getRootNode: () => events, ownerDocument: events } as unknown as HTMLElement);
      r.follow = true;
      for (let i = 0; i < 30; i++) {
        r.setFollowTarget({ x: 1, y: 0.2, z: 1 }, "c1");
        r.update(1 / 60);
      }
      r.controls.dispatchEvent({ type: "start" });
      return r;
    };
    const pulled = rig();
    pulled.controls.target.x += pulled.camera.position.distanceTo(pulled.controls.target) * 0.1;
    pulled.update(1 / 60);
    assert.equal(pulled.follow, false);
    const nearer = rig();
    nearer.camera.position.lerp(nearer.controls.target, 0.3);
    nearer.update(1 / 60);
    assert.equal(nearer.follow, true);
  });
});
