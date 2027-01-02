/** What a new player on a phone meets first: the header, the weather, the doctor, a drop that stands, the help. */
import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DE } from "../i18n/dict/de.ts";
import { EN } from "../i18n/dict/en.ts";
import { LANGS, showLang, tr, type Lang } from "../i18n/lang.ts";
import { World } from "../sim/world.ts";
import { FLASKS, TOYS, type EasyTool } from "./easy-tools.ts";
import { meterText } from "./fps-meter.ts";
import { HELP_KEYS, HELP_LANGS } from "./help-text.ts";
import { needsTime, PAUSE_CUE_MS } from "./pause-cue.ts";

const { TopArc } = await import("../components/easy/top-arc.tsx");
const { BloodDock, WaterDock } = await import("../components/easy/easy-dock.tsx");
const { PauseCue } = await import("../components/easy/pause-cue.tsx");
const { ShortcutsModal } = await import("../components/hud/shortcuts-modal.tsx");
const { WorldSwitch } = await import("../components/easy/switches.tsx");

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const app = read("components/droplet-app.tsx");
const no = () => {};
const world = new World(2);
const html = renderToStaticMarkup;
const words = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

const arc = (more: object = {}) =>
  html(createElement(TopArc, { containerRef: { current: null }, snap: world.snapshot(), world: "water", onWorld: no, onMode: no, onTogglePause: no, onSetSpeed: no, view: "2d", glOk: true, onChooseView: no, soundOn: false, onToggleSound: no, onWorlds: no, onHelp: no, onFeedback: no, crowded: false, ...more }));
const shared = { onFan: no, hint: null, peek: { onNearest: no, onAtlas: no, atlasLabel: "Атлас" }, onClick: no, tool: null, onTool: no };
const water = (fan: "weather" | null) => html(createElement(WaterDock, { ...shared, fan, weather: { night: false, hot: false, cold: false }, onElement: no, gentle: true, onGentle: no, evaporation: { mode: "slow", now: "slow", onMode: no } }));
const blood = (more: object = {}) => html(createElement(BloodDock, { ...shared, fan: null, onFresh: no, onCase: no, ...more }));
const help = () => html(createElement(ShortcutsModal, { open: true, onClose: no, onWorlds: no, settings: null, onAbout: no }));

afterEach(() => showLang("ru"));

describe("the counter on a pause", () => {
  it("speaks the language of the screen", async () => {
    const said: Record<Lang, string> = { ru: "52 · пауза", en: "52 · pause", de: "52 · Pause" };
    for (const lang of LANGS) {
      await showLang(lang);
      assert.equal(tr(meterText(52, null, true)), said[lang]);
    }
  });

  it("is written anew at once when the language changes, not at the next look", () => {
    const pill = read("components/hud/life-pill.tsx");
    assert.match(pill, /const lang = useLang\(\)/);
    assert.match(pill, /\[getWorld, detail, lang\]/);
    assert.match(pill, /tr\(meterText\(/);
  });

  it("no component writes the word past the translator", () => {
    for (const file of readdirSync(new URL("../components/", import.meta.url), { recursive: true, encoding: "utf8" }))
      if (file.endsWith(".tsx")) assert.doesNotMatch(read(`components/${file}`), /textContent = [^;]*["'`][^"'`]*[а-яё]/i, file);
  });
});

describe("the help", () => {
  it("names every language of the game, in every language", async () => {
    const names: Record<Lang, Record<Lang, RegExp>> = {
      ru: { ru: /русский/, en: /английский/, de: /немецкий/ },
      en: { ru: /Russian/, en: /English/, de: /German/ },
      de: { ru: /Russisch/, en: /Englisch/, de: /Deutsch/ },
    };
    assert.equal(LANGS.length, 3, "a new language: say so in help-text.ts");
    for (const lang of LANGS) {
      await showLang(lang);
      for (const other of LANGS) assert.match(tr(HELP_LANGS), names[lang][other], `${lang} ${other}`);
      const page = words(help());
      assert.ok(page.includes(tr(HELP_LANGS)) && page.includes(tr(HELP_KEYS)), lang);
      if (lang !== "ru") assert.doesNotMatch(help(), /[а-яё]/i);
    }
    await showLang("ru");
    assert.match(HELP_KEYS, /русской, английской и немецкой/);
  });

  it("leads to the start screen, which has no button in the header of a phone", () => {
    assert.match(words(help()), /Сменить мир/);
    assert.match(app, /onWorlds=\{\(\) => \{\s+setShortcutsOpen\(false\);\s+setWorldsOpen\(true\);/);
  });
});

describe("the doctor of the blood", () => {
  it("stands first in the dock with its name, with a tool in the hand too", () => {
    for (const tool of [null, { kind: "clinic", id: "antibiotic" } as EasyTool]) {
      const nav = blood({ tool }).split("<nav")[1]!;
      assert.match(nav, /^[^>]*><button[^>]*aria-label="Врач: диагностика"/);
      assert.match(nav, />Врач</);
      assert.equal(nav.match(/<button/g)!.length, 6, "as many as in the water, so the row fits 375 px");
    }
    assert.doesNotMatch(blood({ onCase: undefined }), /Врач/);
    assert.match(app, /onCase=\{startDutyCase\}/);
    assert.doesNotMatch(read("components/blood/blood-hud.tsx"), /data-case-start/, "one door, not two");
  });

  it("warns before the drop is replaced and knows a case that is on", () => {
    const first = blood({ fan: "doctor" });
    assert.match(first, /data-doctor/);
    assert.match(words(first), /Новый случай заменит каплю на экране.*Начать диагностику/);
    const second = words(blood({ fan: "doctor", noThreats: true }));
    assert.match(second, /Случай уже идёт.*К карточке случая.*Следующий случай/);
    assert.doesNotMatch(second, /Начать диагностику/);
  });
});

describe("the weather", () => {
  it("is called so in the dock, in its fan and in the advice", async () => {
    assert.match(water(null), /aria-label="Погода"/);
    assert.match(water("weather"), /role="group" aria-label="Погода"/);
    for (const lang of LANGS) {
      await showLang(lang);
      assert.ok(words(water(null)).includes({ ru: "Погода", en: "Weather", de: "Wetter" }[lang]), lang);
    }
    for (const file of ["ui/drop-env.ts", "ui/water-colors.ts", "components/easy/easy-dock.tsx", "i18n/dict/ru.ts"]) assert.doesNotMatch(read(file), /Стихи/, file);
  });
});

describe("a touch on a drop that stands", () => {
  it("is answered when its effect needs the time", () => {
    assert.ok(needsTime({ kind: "feed" }));
    for (const f of FLASKS) assert.ok(needsTime({ kind: "flask", id: f.id }));
    assert.deepEqual(TOYS.filter((t) => !needsTime({ kind: "toy", id: t.id })).map((t) => t.id), ["laser", "bubble"]);
    assert.ok(PAUSE_CUE_MS >= 3000 && PAUSE_CUE_MS <= 8000);
  });

  it("a tool, the weather and «Вода» all ask, and only on a pause", () => {
    assert.match(app, /const askForTime = \(\) => setPauseAsked\(worldRef\.current\?\.paused \? performance\.now\(\) : 0\)/);
    const body = (name: string) => app.slice(app.indexOf(`function ${name}(`)).slice(0, 700);
    for (const name of ["applyEasy", "callElement", "chooseWorld"]) assert.match(body(name), /askForTime\(\)/, name);
    const choose = body("chooseWorld");
    assert.ok(choose.indexOf("askForTime()") < choose.indexOf("=== kind) return"), "also when the world is the one on the screen");
    assert.match(app, /const pauseCue = pauseAsked > 0 && snap\?\.paused === true/);
  });

  it("the world of the screen is a live button, not a dead one", () => {
    const heard: string[] = [];
    const group = WorldSwitch({ world: "water", onWorld: (w) => heard.push(w) });
    const inner = (group.type as (p: typeof group.props) => { props: { children: { props: { onClick: () => void } }[] } })(group.props);
    for (const button of inner.props.children) button.props.onClick();
    assert.deepEqual(heard, ["water", "blood", "lake"]);
  });

  it("says why nothing moves and starts the time, in the place of the counter", () => {
    const cue = html(createElement(PauseCue, { onRun: no }));
    assert.match(cue, /role="status"/);
    assert.match(words(cue), /Капля на паузе.*Пустить время/);
    assert.match(cue, /max-w-\[calc\(100vw-7rem\)\]/, "the pulse and the letter keep their corners");
    assert.match(app, /\{pauseCue \? \(\s+<PauseCue[\s\S]{0,400}\) : meterOn \? \(\s+<LifePill/);
    assert.match(arc({ nudge: true }), /kaplya-nudge/);
    assert.doesNotMatch(arc(), /kaplya-nudge/);
    const css = read("styles.css");
    assert.match(css.slice(css.lastIndexOf("@media (prefers-reduced-motion: reduce)")), /\.kaplya-nudge \{\s+animation: none/);
  });
});

describe("the header at 375 px", () => {
  const named = [...arc().matchAll(/data-named="" class="([^"]*)">([^<]*)</g)];
  it("names its five groups on a phone and keeps the pace button", () => {
    assert.deepEqual(named.map((m) => m[2]), ["Пауза", "Скорость", "Вид", "Звук", "Помощь"]);
    assert.ok(named.every((m) => m[1]!.includes("sm:hidden")));
    assert.match(arc(), />×1</);
    assert.match(arc(), /ещё касание замедлит вдвое/);
  });

  it("its second row fits 360 px and the touch targets stay 40 px high", () => {
    const markup = arc();
    const row = markup.slice(markup.indexOf("max-lg:order-3"), markup.indexOf("max-sm:absolute"));
    const bubbles = row.match(/kaplya-bubble size-10/g)!.length;
    const items = row.match(/kaplya-switch-item h-10 min-w-9/g)!.length;
    assert.deepEqual([bubbles, items], [3, 5]);
    // bubbles of 40, items of 36 with 2 px between them, four gaps of 4, the padding of the arc and of the header
    assert.ok(3 * 40 + 5 * 36 + 3 * 2 + 4 * 4 + 12 + 8 <= 360);
    assert.match(markup, /max-sm:hidden"><button type="button" aria-label="Сменить мир"/);
  });
});

it("every new line is there in EN and DE, without Cyrillic and with «du»", () => {
  const lines = [HELP_LANGS, HELP_KEYS, "Помощь", "Помощь и настройки", "Звук", "Погода", "Врач", "Врач: диагностика", "Капля на паузе", "Пустить время", "Диагностика: дежурный врач", "Случай уже идёт. Его карточка стоит слева вверху.", "Вам дают неизвестный мазок крови. Осмотрите клетки, найдите причину и вылечите каплю.", "Новый случай заменит каплю на экране.", "К карточке случая", "Начать диагностику"] as const;
  for (const line of lines) {
    const pair = [(EN as Record<string, string>)[line], (DE as Record<string, string>)[line]];
    for (const say of pair) assert.ok(say && !/[а-яё]/i.test(say), line);
    assert.doesNotMatch(pair[1]!, /\bSie\b|\bIhr/);
  }
});
