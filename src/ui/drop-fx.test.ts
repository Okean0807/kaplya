import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";
import { detectEmotes, EmoteDirector, EMOTES_PER_LOOK, troubleOf } from "./cell-emotes.ts";
import { ambienceOf, DropFx, EMOTE_MS, MAX_EMOTES, MAX_SPLASHES, MAX_SPRITES, RAIN_MS, SHAKE_MS, SPLASH_MS } from "./drop-fx.ts";
import { FLASKS, applyElement, splashAt, splashOf } from "./easy-tools.ts";
import { FX_SHAPES } from "./fx-paint.ts";

const calm = { temp: 1, lightPower: 1, salt: 0.18, weather: "clear" as const, blood: null };

describe("the look of the weather", () => {
  it("a usual drop has no glow, no night and no crystals", () => {
    assert.deepEqual(ambienceOf(calm), { warm: 0, frost: 0, night: 0, sun: 0, salt: 0, rain: false, blood: false });
    assert.equal(new DropFx().sprites(ambienceOf(calm), 1000, 400).length, 0);
  });

  it("every bubble of the weather is seen on the drop", () => {
    const w = new World(2);
    applyElement(w, "heat");
    assert.ok(ambienceOf(w).warm > 0.9);
    applyElement(w, "frost");
    assert.ok(ambienceOf(w).frost > 0.9 && ambienceOf(w).warm === 0);
    applyElement(w, "light");
    assert.ok(ambienceOf(w).night > 0.9);
    applyElement(w, "light");
    assert.ok(ambienceOf(w).sun > 0.9 && ambienceOf(w).night === 0);
    assert.ok(ambienceOf({ ...calm, salt: 0.6 }).salt > 0.9);
  });

  it("plasma is warm and dark by design and is not shown as heat or night", () => {
    const w = new World(2);
    startBlood(w, "healthy");
    const a = ambienceOf(w);
    assert.equal(a.warm + a.night + a.frost + a.sun, 0);
    assert.equal(a.blood, true);
  });

  it("changes softly, and at once when motion is reduced", () => {
    const fx = new DropFx();
    fx.ambience(calm, 0);
    const half = fx.ambience({ ...calm, temp: 1.45 }, 100).warm;
    assert.ok(half > 0 && half < 1);
    fx.reduced = true;
    assert.equal(fx.ambience({ ...calm, temp: 1.45 }, 200).warm, 1);
  });
});

describe("splashes and shivers", () => {
  it("each flask leaves a cloud that is gone in time", () => {
    for (const f of FLASKS) {
      const fx = new DropFx();
      splashAt(fx, splashOf({ kind: "flask", id: f.id }), 500, 500, 0, true);
      assert.ok(fx.sprites(ambienceOf(calm), 200, 400).some((s) => s.alpha > 0.3), f.id);
      assert.equal(fx.sprites(ambienceOf(calm), Math.max(...Object.values(SPLASH_MS)), 400).length, 0, f.id);
    }
  });

  it("acid, base, copper and food have colours of their own; peroxide fizzes", () => {
    const tones = ["acid", "base", "copper", "doc"].map((id) => {
      const fx = new DropFx();
      splashAt(fx, id, 500, 500, 0, true);
      return fx.sprites(ambienceOf(calm), 200, 400)[0]!.tone.join();
    });
    assert.equal(new Set(tones).size, 4);
    const fx = new DropFx();
    splashAt(fx, "peroxide", 500, 500, 0, true);
    assert.ok(fx.sprites(ambienceOf(calm), 300, 400).filter((s) => s.shape === "bubble").length > 4);
  });

  it("the load of one frame has a ceiling and every shape is in the atlas", () => {
    const fx = new DropFx();
    for (let i = 0; i < 100; i++) {
      splashAt(fx, "peroxide", 500, 500, 0, true);
      fx.emote(i, "divide", 0);
    }
    fx.rain(0);
    fx.shake(0);
    const sprites = fx.sprites({ ...ambienceOf(calm), frost: 1 }, 300, 400);
    assert.ok(sprites.length <= MAX_SPRITES && MAX_SPLASHES * 11 > sprites.length / 2);
    assert.equal(fx.emotes.length, MAX_EMOTES);
    for (const s of sprites) {
      assert.ok(FX_SHAPES.includes(s.shape));
      assert.ok([s.x, s.y, s.size, s.alpha, s.turn].every(Number.isFinite));
    }
  });

  it("a shake and a rain end; reduced motion has neither", () => {
    const fx = new DropFx();
    fx.shake(0);
    fx.rain(0);
    assert.ok(fx.wobble(100) !== null);
    assert.equal(fx.wobble(SHAKE_MS), null);
    assert.ok(fx.sprites(ambienceOf(calm), 1000, 400).some((s) => s.shape === "ring"));
    assert.equal(fx.sprites(ambienceOf(calm), RAIN_MS + 1, 400).length, 0);
    fx.reduced = true;
    fx.shake(0);
    assert.equal(fx.wobble(100), null);
    assert.equal(fx.sprites(ambienceOf(calm), 1000, 400).length, 0);
  });
});

describe("signs over cells", () => {
  it("tell of births, infections and sleep once, and are few", () => {
    const w = new World(6);
    for (let i = 0; i < 30; i++) w.step(1 / 30);
    let { watch } = detectEmotes(null, w);
    assert.deepEqual(detectEmotes(watch, w).found, []);
    const kinds = new Set<string>();
    for (let look = 0; look < 160; look++) {
      for (let i = 0; i < 15; i++) w.step(1 / 30);
      const next = detectEmotes(watch, w);
      watch = next.watch;
      assert.ok(next.found.length <= EMOTES_PER_LOOK);
      for (const f of next.found) kinds.add(f.kind);
    }
    assert.ok(kinds.has("divide"));
    for (const o of w.orgs) if (o.dormant && !o.infection) assert.equal(troubleOf(w, o), "sleep");
  });

  it("another drop only sets the marks", () => {
    const w = new World(6);
    const { watch } = detectEmotes(null, w);
    startBlood(w, "malaria");
    assert.deepEqual(detectEmotes(watch, w).found, []);
  });

  it("a sick cell of plasma is shown as infected; the look never changes the model", () => {
    const w = new World(6);
    startBlood(w, "malaria");
    const id = [...w.blood!.disease.parasites.keys()][0]!;
    w.selectedId = id;
    const before = JSON.stringify(w.capture());
    assert.deepEqual(new EmoteDirector().look(w, 0), [{ cell: id, kind: "infected" }]);
    assert.equal(JSON.stringify(w.capture()), before);
  });

  it("fade within two seconds", () => {
    const fx = new DropFx();
    fx.emote(1, "sleep", 0);
    fx.emote(1, "sleep", 100);
    assert.equal(fx.shownEmotes(300).length, 1);
    assert.ok(EMOTE_MS <= 2000);
    assert.equal(fx.shownEmotes(EMOTE_MS).length, 0);
  });
});
