import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DE } from "../i18n/dict/de.ts";
import { EN } from "../i18n/dict/en.ts";
import { showLang, tr } from "../i18n/lang.ts";
import { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";
import { BLOOD_ROW, bloodRow } from "./blood-row.ts";
import { ALLERGEN, BIOTECH, clinicEntry, DISEASES, DRUGS, PROCEDURES, VESSEL } from "./clinic-tools.ts";
import { type Factor, readFactors } from "./drop-env.ts";
import { type Clock, STILL, type Trend, TrendBook, trendMark, trendWord } from "./drop-trend.ts";

const { PulseCard, PulseMini } = await import("../components/easy/drop-pulse.tsx");
const { ToolHint } = await import("../components/easy/easy-dock.tsx");

const factor = (level: number, more: Partial<Factor> = {}): Factor => ({ id: "salt", name: "Соль", icon: "salt", at: Math.min(1, Math.max(0, level)), band: [0, 0.4], level, side: 0, severity: 0, word: "норма", badge: null, fix: null, ...more });
const clock = (): Clock & { time: number; paused: boolean } => ({ time: 100, paused: false, chemicals: {} as World["chemicals"], blood: null });
/** Looks every `step` seconds of the model at a scale that moves by `rate` a second. */
function follow(rate: number, step: number, seconds = 5, more: Partial<Factor> = {}, noise = 0): Trend {
  const book = new TrendBook();
  const w = clock();
  let out: Trend = STILL;
  for (let i = 0; i <= Math.round(seconds / step); i++) {
    w.time = 100 + i * step;
    out = book.feed(w, [factor(0.3 + rate * i * step + (i % 2 ? noise : -noise), more)])[more.id ?? "salt"]!;
  }
  return out;
}

describe("arrows of the scales", () => {
  it("still, slow and fast, up and down", () => {
    const marks = [0, 0.001, 0.008, -0.008, 0.05, -0.05].map((rate) => trendMark(follow(rate, 0.2)));
    assert.deepEqual(marks, ["·", "·", "↑", "↓", "↑↑", "↓↓"]);
  });

  it("the same change gives the same arrow at ×1, ×5 and ×20", () => {
    for (const rate of [0.002, 0.01, -0.03]) assert.equal(new Set([0.04, 0.2, 0.8].map((step) => trendMark(follow(rate, step)))).size, 1, `${rate}`);
  });

  it("trembling does not light an arrow, and one near the limit does not blink", () => {
    assert.equal(follow(0, 0.2, 8, {}, 0.002).dir, 0);
    const book = new TrendBook();
    const w = clock();
    const seen: string[] = [];
    let v = 0.2;
    for (let i = 0; i < 120; i++) {
      w.time += 0.2;
      v += 0.2 * (i < 40 ? 0.006 : i % 20 < 10 ? 0.0032 : 0.0044);
      seen.push(trendMark(book.feed(w, [factor(v)]).salt!));
    }
    assert.equal(seen.filter((m, i) => i > 0 && m !== seen[i - 1]).length, 1, seen.join(""));
  });

  it("rests on pause and while the drop is held, and goes on after it", () => {
    const book = new TrendBook();
    const w = clock();
    let v = 0;
    const look = (run: boolean) => {
      if (run) {
        w.time += 0.2;
        v += 0.01;
      }
      return trendMark(book.feed(w, [factor(v)]).salt!);
    };
    for (let i = 0; i < 20; i++) look(true);
    assert.equal(look(true), "↑↑");
    w.paused = true;
    assert.equal(look(false), "·");
    w.paused = false;
    assert.equal(look(true), "↑↑");
    for (let i = 0; i < 3; i++) look(false);
    assert.equal(look(false), "·", "the clock stands although nobody pressed the pause");
    assert.equal(look(true), "↑↑");
  });

  it("another drop starts from nothing: new drop, other world, opened save", () => {
    const w = new World(5);
    const steps = (n: number) => {
      for (let i = 0; i < n; i++) w.step(1 / 30);
    };
    steps(60);
    const save = JSON.stringify(w.capture());
    const ways: Record<string, () => unknown> = {
      "new drop": () => w.reseed(9),
      blood: () => startBlood(w, "healthy"),
      "new blood": () => startBlood(w, "healthy"),
      save: () => assert.ok(w.applyCapture(save)),
      // the clock goes on from nearly the same second
      "save of the same second": () => assert.ok(w.applyCapture(JSON.stringify(w.capture()))),
    };
    const book = new TrendBook();
    for (const [name, go] of Object.entries(ways)) {
      w.paused = false;
      // the readings run away, so there is something to forget
      let bend = 0;
      const look = () => book.feed(w, readFactors(w).map((f) => ({ ...f, level: f.level + bend })));
      for (let i = 0; i < 20; i++) {
        steps(6);
        bend += 0.02;
        look();
      }
      assert.ok(Object.values(look()).every((t) => t.dir !== 0), `${name}: arrows before`);
      go();
      for (let i = 0; i < 2; i++) {
        assert.ok(Object.values(book.feed(w, readFactors(w))).every((t) => t.dir === 0), `${name}: no arrow in look ${i}`);
        steps(6);
      }
    }
  });

  it("a look writes nothing to the drop and draws no random number", () => {
    const [a, b] = [new World(4), new World(4)];
    const book = new TrendBook();
    for (let i = 0; i < 90; i++) {
      a.step(1 / 30);
      b.step(1 / 30);
      book.feed(a, readFactors(a));
    }
    assert.equal(JSON.stringify(a.capture()), JSON.stringify(b.capture()));
  });

  it("the colour: calm towards the green zone, warm away from it", () => {
    const high = { side: 1 as const, severity: 0.5 };
    assert.equal(follow(-0.05, 0.2, 5, high).tone, "calm");
    assert.equal(follow(0.008, 0.2, 5, high).tone, "warn");
    assert.equal(follow(0.05, 0.2, 5, high).tone, "alarm");
    assert.equal(follow(0.008, 0.2).tone, "calm", "inside the zone a slow change is no news");
    assert.equal(follow(0.05, 0.2).tone, "warn", "a quick run to the salty edge is");
    assert.equal(follow(-0.05, 0.2).tone, "calm", "there is no trouble at the fresh end");
  });

  it("acidity goes up when the pH goes down", () => {
    assert.equal(trendMark(follow(-0.05, 0.2, 5, { id: "ph", side: -1, severity: 0.5 })), "↑↑");
    assert.equal(follow(-0.05, 0.2, 5, { id: "ph", side: -1, severity: 0.5 }).tone, "alarm");
  });

  it("the card and the pinned strip show an arrow at every scale and say it in three languages", async () => {
    const w = new World(5);
    const factors = readFactors(w);
    const trends = { salt: { dir: 1, fast: true, tone: "alarm" }, food: { dir: -1, fast: false, tone: "calm" } } as const;
    const no = () => {};
    const say = { ru: ["быстро растёт", "медленно падает"], en: ["rising fast", "falling slowly"], de: ["steigt schnell", "sinkt langsam"] } as const;
    for (const lang of ["ru", "en", "de"] as const) {
      await showLang(lang);
      for (const html of [renderToStaticMarkup(createElement(PulseCard, { factors, trends, pinned: false, onPin: no, onClose: no })), renderToStaticMarkup(createElement(PulseMini, { factors, trends, onOpen: no }))]) {
        assert.equal(html.match(/data-trend="/g)?.length, 6);
        assert.ok(html.includes('data-trend="↑↑"') && html.includes('data-trend="↓"'));
        for (const word of say[lang]) assert.match(html, new RegExp(`aria-label="[^"]+: [^"]+, ${word}"`), lang);
        if (lang !== "ru") assert.doesNotMatch(html, /[а-яё]/i);
      }
      for (const dir of [-1, 0, 1] as const) for (const fast of [false, true]) if (lang !== "ru") assert.doesNotMatch(tr(trendWord({ dir, fast, tone: "calm" })), /[а-яё]/i);
    }
    await showLang("ru");
  });
});

describe("hints of the blood tools in three languages", () => {
  const all = [...DISEASES, ...VESSEL, ...ALLERGEN, ...DRUGS, ...BIOTECH, ...PROCEDURES];
  it("every «name: hint» is translated, also when the hint has a colon of its own", async () => {
    const inner = all.filter((e) => e.hint.includes(": "));
    assert.deepEqual(inner.map((e) => e.id).sort(), ["blasts", "candida", "cart", "clot", "malaria", "phage", "serum", "vaccine"]);
    for (const [lang, dict] of [["en", EN], ["de", DE]] as const) {
      await showLang(lang);
      for (const e of all) {
        const said = tr(`${e.name}: ${e.hint}`);
        assert.doesNotMatch(said, /[а-яё]/i, `${lang} ${e.id}`);
        assert.ok(said.endsWith((dict as Record<string, string>)[e.hint] ?? "?"), `${lang} ${e.id}: ${said}`);
      }
    }
    await showLang("ru");
  });

  it("German says «du»: no «Drücken Sie»", () => {
    for (const [key, text] of Object.entries(DE)) assert.doesNotMatch(text, /\p{L}+e[lr]?n Sie\b|\bIhnen\b/u, key);
  });

  it("the hint of the donor card starts with a capital letter", async () => {
    const tool = { kind: "clinic", id: "transfusion" } as const;
    for (const [lang, start] of [["ru", "Выберите группу"], ["en", "Choose the donor"], ["de", "Wähle die Spendergruppe"]] as const) {
      await showLang(lang);
      assert.ok(tr(clinicEntry("transfusion").hint).startsWith(start));
      assert.ok(renderToStaticMarkup(createElement(ToolHint, { tool, blood: true, onSide: () => {} })).includes(`>${start}`), lang);
    }
    await showLang("ru");
  });
});

describe("room for the row of the blood", () => {
  it("the plate of oxygen pushes the drop down, a held tool on a low screen gives the chips back", () => {
    const at = (more: object) => bloodRow({ easy: true, oxygen: false, aside: false, height: 812, ...more });
    assert.equal(at({ oxygen: true }) - at({}), BLOOD_ROW.oxygen);
    assert.equal(at({ aside: true }), at({}), "a tall screen has room for both");
    assert.ok(at({ aside: true, height: 667 }) < at({ height: 667 }));
  });
});

describe("one face for the headings", () => {
  it("no serif in the styles and the components", () => {
    const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
    assert.match(css, /--font-display: "Outfit", system-ui, sans-serif;/);
    assert.doesNotMatch(css.replaceAll("sans-serif", ""), /serif;|Fraunces|Georgia/);
    assert.doesNotMatch(readFileSync(new URL("../components/blood/blood-hud.tsx", import.meta.url), "utf8"), /ui-serif|Times/);
  });
});
