import "./tsx-hook.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import { runInNewContext } from "node:vm";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { allMessages } from "../../scripts/i18n-extract.mjs";
import { ASSUMPTIONS, LIMITATIONS } from "../sim/validate/registry.ts";
import { ROOTS } from "../sim/world/shared.ts";
import { World } from "../sim/world.ts";
import { readFactors } from "../ui/drop-env.ts";
import { plainText } from "../ui/plain-text.ts";
import { DE } from "./dict/de.ts";
import { EN } from "./dict/en.ts";
import { RU } from "./dict/ru.ts";
import { chooseLang, detectLang, EARLY_SCRIPT, firstLang, getLang, LANG_KEY, pluralOf, showLang, tr, type Lang } from "./lang.ts";
import { makeTranslator } from "./translate.ts";

const CYR = /[а-яё]/i;
const DICTS = { en: EN, de: DE } as const;
const SAY = { en: makeTranslator(EN, "en"), de: makeTranslator(DE, "de") };
const holesOf = (s: string) => [...new Set([...s.matchAll(/\{(\d+)(?:\|[^{}]*)?\}/g)].map((m) => m[1]))].sort().join();
const fill = (s: string) => s.replace(/\{(\d+)\}/g, (_, n: string) => String(Number(n) + 2));

describe("dictionaries", () => {
  it("have the same keys, no empty value and the same places for numbers and names", () => {
    assert.ok(RU.length > 3000);
    assert.equal(new Set(RU).size, RU.length, "no key twice");
    for (const [lang, dict] of Object.entries(DICTS)) {
      assert.deepEqual(Object.keys(dict).sort(), [...RU].sort(), lang);
      for (const [key, said] of Object.entries(dict)) {
        assert.ok(said.trim(), `${lang}: «${key}» is empty`);
        assert.equal(holesOf(said), holesOf(key), `${lang}: «${key}» → «${said}»`);
      }
    }
  });

  it("have no Cyrillic letter in English and German", () => {
    for (const [lang, dict] of Object.entries(DICTS)) assert.deepEqual(Object.entries(dict).filter(([, said]) => CYR.test(said)), [], lang);
  });

  it("know every message of the code, so that a new Russian text cannot be forgotten", () => {
    const missing: string[] = [];
    // key codes of the Russian keyboard, not words
    const all = allMessages();
    for (const [message, files] of all) {
      if (/^[ьЬ]$/.test(message)) continue;
      for (const lang of ["en", "de"] as const) if (CYR.test(SAY[lang](fill(message)))) missing.push(`${lang} ${files[0]}: ${message}`);
    }
    assert.ok(all.size > 3000);
    assert.deepEqual(missing, []);
  });

  it("know the texts that go through the everyday words first", () => {
    const missing: string[] = [];
    // the files whose texts the screens hand to plainText()
    const spoken = /^src\/(ui\/(scenarios|records|bookmarks|share-config|event-feed|environment-profiles)|sim\/(environment|world|droplet))/;
    let n = 0;
    for (const [message, files] of allMessages()) {
      if (!files.some((f) => spoken.test(f))) continue;
      n++;
      for (const lang of ["en", "de"] as const) if (CYR.test(SAY[lang](fill(plainText(message, false))))) missing.push(`${lang} ${files[0]}: ${plainText(message, false)}`);
    }
    assert.ok(n > 100);
    assert.deepEqual(missing, []);
  });

  it("know the audit journal and the names of families", () => {
    for (const say of Object.values(SAY)) {
      for (const x of [...ASSUMPTIONS, ...LIMITATIONS]) assert.ok(!CYR.test(say(`${x.id} · ${x.description}`)), x.id);
      for (const root of ROOTS) for (const name of [root, `${root}-12`]) assert.ok(!CYR.test(say(name)), name);
    }
  });
});

describe("translation", () => {
  it("puts numbers in the way of the language", () => {
    assert.match(SAY.en("5,4 мкл"), /5\.4 µL/);
    assert.match(SAY.de("5,4 мкл"), /5,4 µl/);
  });
  it("knows the units", () => {
    for (const [ru, en, de] of [["0,59 мм³", "0.59 mm³", "0,59 mm³"], ["12 мкм", "12 µm", "12 µm"], ["0,2 мм", "0.2 mm", "0,2 mm"], ["1057 кг/м³", "1057 kg/m³", "1057 kg/m³"], ["3,1 пг", "3.1 pg", "3,1 pg"], ["23 МБ", "23 MB", "23 MB"], ["5,3 мс", "5.3 ms", "5,3 ms"]] as const) {
      assert.equal(SAY.en(ru), en);
      assert.equal(SAY.de(ru), de);
    }
  });
  it("counts: one cell, two cells", async () => {
    const { ru } = await import("../components/hud/types.ts");
    const cells = (n: number) => ru(n, "клетка", "клетки", "клеток");
    assert.deepEqual([1, 2, 5, 21].map(cells), ["клетка", "клетки", "клеток", "клетка"]);
    await showLang("en");
    assert.deepEqual([1, 2, 21].map(cells), ["cell", "cells", "cells"]);
    assert.equal(tr(`День 3 · 1 ${cells(1)}`), "Day 3 · 1 cell");
    assert.equal(pluralOf(1), "one");
    await showLang("de");
    assert.deepEqual([1, 2].map(cells), ["Zelle", "Zellen"]);
    await showLang("ru");
  });
  it("the advice of the pulse names the tools as their buttons do", () => {
    const advice: [string, string[]][] = [
      ["Слишком солёно: добавь Дождь в Стихиях", ["Дождь", "Стихии"]],
      ["Слишком холодно: выключи Мороз в Стихиях", ["Мороз", "Стихии"]],
      ["Слишком жарко: выключи Жару в Стихиях", ["Жара", "Стихии"]],
      ["На улице мороз: нажми Жару в Стихиях или подожди, пока он пройдёт", ["Жара", "Стихии"]],
      ["Слишком кисло: капни Щёлочь из Колб", ["Щёлочь", "Колбы"]],
      ["Слишком много щёлочи: капни Кислоту из Колб", ["Кислота", "Колбы"]],
      ["Добавь Водоросли и включи Свет (или встряхни каплю)", ["Водоросли", "Свет", "Встряхнуть"]],
      ["Подсели Санитаров, включи Свет/УФ или разбавь Дождём", ["Санитар", "Свет", "УФ", "Дождь"]],
      ["В воде яд: разбавь Дождём в Стихиях", ["Дождь"]],
      ["Мало еды: нажми Покормить и веди по капле", ["Покормить"]],
      ["Лихорадка: дай «От жара» из Аптечки", ["От жара", "Аптечка"]],
      ["Кровь закисла: дай «От жара» или Фильтр крови", ["От жара", "Фильтр крови"]],
      ["Шторм защиты: дай Успокоитель из Аптечки", ["Успокоитель", "Аптечка"]],
      ["Мало кислорода: поставь Капельницу из Процедур", ["Капельница", "Процедуры"]],
      ["Мало красных клеток: Переливание в Биотехе", ["Переливание", "Биотех"]],
      ["В крови токсины: проведи Фильтром крови", ["Фильтр крови"]],
    ];
    for (const say of Object.values(SAY)) for (const [text, tools] of advice) for (const tool of tools) assert.ok(say(text).includes(say(tool)), `${say(text)} · ${say(tool)}`);
  });
  it("says how many pieces of a part are left as one sentence", () => {
    assert.equal(SAY.en("Осталась 1 из 4 — клетка быстро устаёт"), "1 of 4 left: the cell tires quickly");
    assert.equal(SAY.de("Осталось 2 из 3 — энергии вырабатывается меньше").startsWith("2 von 3 übrig: "), true);
    assert.equal(SAY.en("Энергостанция · осталось 3 из 4"), "Power station · 3 of 4 left");
  });
  it("leaves Russian exactly as it was", () => {
    assert.equal(getLang(), "ru");
    for (const key of RU.slice(0, 200)) assert.equal(tr(key), key);
  });
});

describe("the choice of the language", () => {
  const cases: [string[], Lang][] = [
    [["de-AT", "en"], "de"],
    [["de"], "de"],
    [["ru-RU"], "ru"],
    [["RU"], "ru"],
    [["en-GB", "de"], "en"],
    [["fr-FR", "de-CH"], "de"],
    [["fr-FR", "it"], "en"],
    [[""], "en"],
    [[], "en"],
  ];
  const store = (v: string | null) => ({ getItem: (k: string) => (k === LANG_KEY ? v : null) });
  /** What the script in the head of the page does before React starts. */
  const early = (kept: string | null, languages: string[]) => {
    const el = { lang: "ru", waits: false, setAttribute: () => void (el.waits = true), removeAttribute: () => void (el.waits = false) };
    runInNewContext(EARLY_SCRIPT, { document: { documentElement: el }, localStorage: store(kept), navigator: { languages, language: languages[0] }, setTimeout: () => 0 });
    return el;
  };
  it("follows the browser on the first visit, also before React starts", () => {
    for (const [wanted, lang] of cases) {
      assert.equal(detectLang(wanted), lang, wanted.join());
      assert.equal(early(null, wanted).lang, lang, wanted.join());
      assert.equal(early(null, wanted).waits, lang !== "ru");
    }
  });
  it("a kept choice wins over the browser, a broken one does not", () => {
    for (const kept of ["ru", "en", "de"] as const) {
      assert.equal(firstLang(store(kept), ["de"]), kept);
      assert.equal(early(kept, ["de"]).lang, kept);
    }
    assert.equal(firstLang(store("xx"), ["de"]), "de");
    const refuses = { getItem: () => assert.fail("refused") };
    assert.equal(firstLang(refuses, ["ru"]), "ru");
  });
  it("the last of several quick clicks wins", async () => {
    await Promise.all([showLang("de"), showLang("ru"), showLang("en")]);
    assert.equal(getLang(), "en");
    assert.equal(tr("клетка"), "cell");
    await showLang("ru");
  });
  it("writes only its own key and leaves the drop alone", async () => {
    const written: string[] = [];
    const g = globalThis as { window?: unknown };
    const before = g.window;
    g.window = { localStorage: { setItem: (k: string) => written.push(k) } };
    try {
      const a = new World(7);
      const b = new World(7);
      for (let i = 0; i < 30; i++) {
        if (i % 5 === 0) await chooseLang((["en", "de", "ru"] as const)[(i / 5) % 3]!);
        a.step(1 / 30);
        b.step(1 / 30);
      }
      assert.deepEqual(new Set(written), new Set([LANG_KEY]));
      const c = new World(7);
      for (let i = 0; i < 30; i++) c.step(1 / 30);
      assert.equal(JSON.stringify(a.capture()), JSON.stringify(c.capture()));
      assert.equal(JSON.stringify(a.capture()), JSON.stringify(b.capture()));
    } finally {
      if (before === undefined) delete g.window;
      else g.window = before;
      await showLang("ru");
    }
  });
});

describe("screens in English and German", async () => {
  after(() => showLang("ru"));
  const [{ DropletApp }, choice, help, tour, section, about, legal, atlas, easyAtlas, card, inspector, easyCard, scenarios, blood, dock, settings, sci, pulse] = await Promise.all([
    import("../components/droplet-app.tsx"),
    import("../components/easy/world-choice.tsx"),
    import("../components/hud/shortcuts-modal.tsx"),
    import("../components/hud/tour-overlay.tsx"),
    import("../components/easy/easy-xray.tsx"),
    import("../components/about/feedback-sheet.tsx"),
    import("../components/about/legal-page.tsx"),
    import("../components/atlas/atlas-panel.tsx"),
    import("../components/easy/easy-atlas.tsx"),
    import("../components/microscope/cell-card.tsx"),
    import("../components/microscope/cell-inspector.tsx"),
    import("../components/drawers/drop-summary.tsx"),
    import("../components/hud/scenario-panel.tsx"),
    import("../components/drawers/blood-panel.tsx"),
    import("../components/easy/easy-dock.tsx"),
    import("../components/hud/settings-panel.tsx"),
    import("../components/science-context.ts"),
    import("../components/easy/drop-pulse.tsx"),
  ]);
  const { makeBenchWorld, makeBloodBenchWorld } = await import("../view3d/bench.ts");
  const { readCellDetails } = await import("../ui/inspect.ts");
  const { easyPartText } = await import("../ui/easy-xray.ts");
  const { cutState, cutText, mendText, piecesOf } = await import("../ui/surgery.ts");
  const { isCounted } = await import("../sim/world/surgery.ts");
  const { PART_IDS: parts } = await import("../ui/xray-parts.ts");
  const no = () => {};
  /** Every scale out of its green zone, with a line of advice. */
  const worstFactors = (w: World) => readFactors(w).map((f) => ({ ...f, side: 1 as const, severity: 1, word: "много", fix: "Слишком солёно: добавь Дождь в Стихиях" }));
  const water = makeBenchWorld();
  const plasma = makeBloodBenchWorld();
  const kinds = new Map(water.orgs.filter((o) => !o.dead).map((o) => [readCellDetails(water, o.id)?.roleLabel ?? "", o.id]));
  const cells = [...kinds.values()].slice(0, 6).map((id) => readCellDetails(water, id)!);
  const forms = new Map(plasma.orgs.filter((o) => !o.dead).map((o) => [o.form ?? "", o.id]));
  const bloodCells = [...forms.values()].map((id) => readCellDetails(plasma, id)!);
  const acts = { microscopeOn: true, matePending: false, highlightedLineage: false, onEnterMicroscope: no, onOpenLab: no, onSplit: no, onMutate: no, onCross: no, onShed: no, onKin: no, onRemove: no };
  const picker = await import("../components/hud/object-picker.tsx");
  const { SPECK_NAME } = await import("../ui/hit-list.ts");
  const { listThings, THING_GROUPS } = await import("../ui/xray-target.ts");
  const specks = Object.keys(SPECK_NAME);
  const things = THING_GROUPS.flatMap((group) => listThings(water, group));
  const mote = { x: 0, y: 0, vx: 0, vy: 0, e: 1, life: 1 };
  const shared = { onFan: no, hint: null, peek: { onNearest: no, onAtlas: no, atlasLabel: "Атлас" }, onClick: no, tool: null, onTool: no };
  const list: [string, ComponentType<never>, object][] = [
    ["drop", DropletApp, {}],
    ["start", choice.WorldChoice, { current: null, onChoose: no, onClose: no, onAbout: no }],
    ["help", help.ShortcutsModal, { open: true, onClose: no, onStartTour: no, onAbout: no, settings: null }],
    ["tour", tour.TourOverlay, { open: true, blood: false, onFinish: no, onSkip: no }],
    ["feedback", about.FeedbackSheet, { readTech: () => ({ version: "2.1.0", world: "water", mode: "easy", view: "2d", width: 375, height: 812, dpr: 2, fps: 60 }), onClose: no }],
    ["atlas water", easyAtlas.EasyAtlas, { world: "water", onOpen: no, onClose: no }],
    ["atlas blood", easyAtlas.EasyAtlas, { world: "blood", onOpen: no, onClose: no }],
    ["atlas science water", atlas.AtlasPanel, { world: water, isBusy: () => false, onChanged: no, onView: no, onReagent: no }],
    ["atlas science blood", atlas.AtlasPanel, { world: plasma, isBusy: () => false, onChanged: no, onView: no, onReagent: no }],
    ["scenarios", scenarios.ScenarioPanel, { activeRun: null, activeProgress: null, onStart: no, onStop: no, onClose: no }],
    ["scenarios blood", scenarios.ScenarioPanel, { activeRun: null, activeProgress: null, onStart: no, onStop: no, onClose: no, onBlood: no }],
    ["blood", blood.BloodPanel, { world: plasma, onScenario: no, onChanged: no }],
    ["substances blood", blood.BloodSubstances, { world: plasma, onChanged: no, onClose: no }],
    ["summary", easyCard.DropSummary, { snap: water.snapshot() }],
    ["pulse water", pulse.PulseCard, { factors: worstFactors(water), pinned: false, onPin: no, onClose: no }],
    ["pulse pinned", pulse.PulseMini, { factors: worstFactors(water), onOpen: no }],
    ["pulse blood", pulse.PulseCard, { factors: worstFactors(plasma), pinned: true, onPin: no, onClose: no }],
    ["settings", settings.SettingsPanel, { easy: false, science: true, onScience: no, soundOn: true, onToggleSound: no, meterOn: true, onToggleMeter: no, detailOn: true, onToggleDetail: no, snap: water.snapshot(), onSetPerfMode: no }],
    ...["weather", "flasks", "toys", "residents", "peek"].map((fan): [string, ComponentType<never>, object] => [`dock ${fan}`, dock.WaterDock, { ...shared, fan, weather: { night: false, hot: false, cold: false }, onElement: no, evaporation: { mode: "slow", now: "slow", onMode: no } }]),
    ...["diseases", "drugs", "biotech", "procedures", "peek"].map((fan): [string, ComponentType<never>, object] => [`dock blood ${fan}`, dock.BloodDock, { ...shared, fan, onFresh: no }]),
    // every part of the cross-section: what it is, what it does now, taken out whole and in pieces, put back
    ...[...cells, ...bloodCells].flatMap((details) =>
      parts.flatMap((part): [string, ComponentType<never>, object][] => {
        const world = forms.has(details.form ?? "") ? plasma : water;
        const said = easyPartText(world, part, details, null);
        const last = (text: string) => ({ id: details.id, part, text });
        const cuts = [cutState(part, details.id, [], last(mendText(part))), cutState(part, details.id, [part], last(cutText(part)))];
        if (piecesOf(world, details.id, part, 4)) for (const left of [0, 1, 4]) cuts.push(cutState(part, details.id, [], last(cutText(part)), { left, of: 4 }));
        return said ? cuts.map((cut) => [`part ${part}`, section.EasyXrayParts, { parts: [part], part, what: said.what, more: said.now, onPart: no, lost: cut?.can === "mend" ? [part] : [], cut, onCut: no }]) : [];
      }),
    ),
    ...[...cells, ...bloodCells].flatMap((details): [string, ComponentType<never>, object][] => [
      [`card ${details.name}`, card.CellCard, { details, follow: false, onToggleFollow: no, onFeed: no, onClose: no, ...acts }],
      [`inspector ${details.name}`, inspector.CellInspector, { details, ...acts }],
    ]),
    // the cards of everything that is not a cell, and the list of what lies under one finger
    ...[...specks.map((kind) => ({ type: "speck", speck: { kind, item: mote } })), ...things.map((thing) => ({ type: "thing", thing }))].map((target): [string, ComponentType<never>, object] => [`object ${target.type}`, picker.ObjectCard, { world: water, target, onOpen: no, onClose: no }]),
    ["object picker", picker.ObjectPicker, { world: water, targets: [{ type: "cell", id: cells[0]!.id }, ...specks.map((kind) => ({ type: "speck", speck: { kind, item: mote } }))], onPick: no, onClose: no }],
  ];
  for (const lang of ["en", "de"] as const) {
    it(`show no Cyrillic letter (${lang})`, async () => {
      await showLang(lang);
      let words = 0;
      const wrong: string[] = [];
      for (const [name, type, props] of list)
        for (const science of [false, true]) {
          const html = renderToStaticMarkup(createElement(sci.ScienceContext.Provider, { value: science }, createElement(type as ComponentType, props)));
          words += html.length;
          const leaks = html.match(/[^<>"]*[а-яё][^<>"]*/gi) ?? [];
          for (const leak of new Set(leaks)) wrong.push(`${name}: ${leak}`);
        }
      assert.deepEqual(wrong, []);
      assert.ok(words > 100_000, String(words));
    });
  }
  it("one piece of a part taken out: the chip and the card speak the language of the screen, for every part", async () => {
    const counted = parts.filter((p) => isCounted(p) || p === "parasite" || p === "viruses");
    assert.ok(counted.length >= 11);
    for (const lang of ["en", "de"] as const) {
      await showLang(lang);
      for (const part of counted)
        for (const [left, of, one] of [[2, 3, false], [1, 4, true], [11, 12, true], [0, 3, false]] as const) {
          const cut = cutState(part, 1, [], { id: 1, part, text: cutText(part) }, { left, of }, one);
          // German buttons speak of «a piece»: the gender of the Russian word must not leak into them
          if (lang === "de" && cut?.act === "one") assert.match(tr(cut.label), /Stück|entfernen|heraus/, cut.label);
          if (lang === "de") assert.doesNotMatch(tr(cut!.label || "—"), /Diese[nr]? (entfernen|herausziehen)|Eine[ns]? (entfernen|zurück)/, cut!.label);
          const html = renderToStaticMarkup(createElement(section.EasyXrayParts, { parts: counted, part, what: null, more: null, onPart: no, cut, onCut: no, counts: Object.fromEntries(counted.map((p) => [p, { left, of }])) }));
          assert.deepEqual(html.match(/[^<>"]*[а-яё][^<>"]*/gi) ?? [], [], `${lang} ${part}`);
          assert.equal(html.match(new RegExp(` ${left}/${of}<`, "g"))?.length, counted.length, "every chip keeps its count");
        }
    }
    for (const lang of ["en", "de"] as const) {
      await showLang(lang);
      for (const left of [0, 3, 6]) {
        const cut = cutState("weapons", 1, [], null, { left, of: 6 }, true, "platelet");
        const html = renderToStaticMarkup(createElement(section.EasyXrayParts, { parts: ["weapons"], part: "weapons", what: null, more: null, onPart: no, cut, onCut: no, counts: { weapons: { left, of: 6 } }, form: "platelet" }));
        assert.deepEqual(html.match(/[^<>"]*[а-яё][^<>"]*/gi) ?? [], [], `${lang} platelet`);
        assert.doesNotMatch(html, /weapon|fight|Waffe|kämpf|wehrlos|unarmed/i);
      }
    }
    await showLang("de");
    const chip = renderToStaticMarkup(createElement(section.EasyXrayParts, { parts: ["mitochondria"], part: null, what: null, more: null, onPart: no, counts: { mitochondria: { left: 2, of: 3 } } }));
    assert.match(chip, />Kraftwerke 2\/3</);
  });
  it("a page of law: pure German in German, the binding German text with an explanation elsewhere", async () => {
    for (const id of ["impressum", "datenschutz"] as const) {
      const draw = () => renderToStaticMarkup(createElement(legal.LegalPage, { id }));
      await showLang("de");
      const de = draw();
      assert.deepEqual(de.match(/[^<>"]*[а-яё][^<>"]*/gi) ?? [], []);
      assert.ok(!/legally binding/.test(de));
      await showLang("en");
      const en = draw();
      assert.ok(!CYR.test(en) && /legally binding/.test(en) && /DSGVO|§ 5 DDG/.test(en));
      await showLang("ru");
      assert.match(draw(), /Юридическую силу имеет немецкий текст/);
    }
  });
});

it("the page hides itself for a moment only while the words load", () => {
  assert.match(readFileSync(new URL("../styles.css", import.meta.url), "utf8"), /html\[data-lang-wait\] body \{\s*visibility: hidden;/);
});
