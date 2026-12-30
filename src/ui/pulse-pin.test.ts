import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { World } from "../sim/world.ts";
import { sleepsHungry } from "../sim/world/organisms.ts";
import { startBlood } from "./blood.ts";
import { readFactors } from "./drop-env.ts";
import { applyElement, WARM, weatherOf } from "./easy-tools.ts";
import { fanLayout } from "./easy-fan.ts";
import { loadPin, savePin } from "./pulse-pin.ts";

const { PulseCard, PulseMini } = await import("../components/easy/drop-pulse.tsx");
const { BloodDock, WaterDock } = await import("../components/easy/easy-dock.tsx");
const run = (w: World, seconds: number) => {
  for (let i = 0; i < seconds * 30; i++) w.step(1 / 30);
};
const no = () => {};
const words = (html: string) => html.replace(/<[^>]+>/g, "").trim();

describe("heat and frost end each other's weather", () => {
  for (const weather of ["frost", "snow"] as const)
    it(`heat ends ${weather}, warms the water and wakes the cells`, () => {
      const w = new World(5);
      run(w, 3);
      w.weather = weather;
      w.weatherLeft = 200;
      run(w, 20);
      // a grazer that waits for food (A083) does not sleep because of the cold, and warmth does not wake it
      const asleep = () => w.orgs.filter((o) => !o.dead && o.dormant && !sleepsHungry(w, o)).length;
      const [slept, cold] = [asleep(), w.temperature.celsius];
      assert.ok(slept > 10, `${slept}`);
      applyElement(w, "heat");
      assert.equal(w.weather, "clear");
      assert.ok(w.temperature.celsius > cold + 5, `${cold} -> ${w.temperature.celsius}`);
      const heat = readFactors(w).find((f) => f.id === "heat")!;
      assert.equal(heat.side, 0, "warm, not too hot");
      run(w, 10);
      assert.equal(w.weather, "clear");
      assert.ok(asleep() < slept / 4, `${slept} -> ${asleep()}`);
    });

  it("out of the cold the first press warms, the second one makes it hot", () => {
    const w = new World(2);
    applyElement(w, "frost");
    applyElement(w, "heat");
    assert.ok(Math.abs(w.temp - WARM) < 1e-9);
    assert.deepEqual(weatherOf(w), { night: false, hot: false, cold: false });
    applyElement(w, "heat");
    assert.equal(weatherOf(w).hot, true);
  });

  it("frost ends a drought and the heat; a switch turned off ends its own weather", () => {
    const w = new World(2);
    applyElement(w, "heat");
    w.weather = "drought";
    applyElement(w, "frost");
    assert.equal(w.weather, "clear");
    assert.equal(weatherOf(w).cold, true);
    w.weather = "frost";
    applyElement(w, "frost");
    assert.equal(w.weather, "clear");
    assert.equal(weatherOf(w).cold, false);
  });

  it("other weather and the drying that the person has started are left alone", () => {
    const w = new World(2);
    w.weather = "rain";
    applyElement(w, "heat");
    assert.equal(w.weather, "rain");
    const dry = new World(2);
    dry.beginDrying();
    applyElement(dry, "frost");
    assert.equal(dry.weather, "drought");
  });
});

describe("the pinned scales", () => {
  const water = new World(2);
  water.weather = "frost";
  const blood = new World(3);
  startBlood(blood, "healthy");
  for (const [name, w] of [["water", water], ["blood", blood]] as const)
    it(`${name}: six pictures with scales and not a word`, () => {
      const factors = readFactors(w);
      const html = renderToStaticMarkup(createElement(PulseMini, { factors, onOpen: no }));
      assert.equal(html.match(/data-mini=/g)?.length, 6);
      assert.equal(html.match(/<svg/g)?.length, 6);
      assert.equal(html.match(/role="img"/g)?.length, 6);
      assert.equal(words(html), "·".repeat(6), "only the marks of the arrows");
      assert.ok(!html.includes("backdrop"));
    });

  it("at 375 px the strip stays between the pulse, the counter and the card of a cell", () => {
    const html = renderToStaticMarkup(createElement(PulseMini, { factors: readFactors(water), onOpen: no }));
    const box = html.match(/^<button[^>]*class="([^"]*)"/)![1]!.split(" ");
    /** Pixels of an unconditional class, by the scale of Tailwind. */
    const px = (name: string, of: readonly string[] = box) => Number(of.find((c) => c.startsWith(`${name}-`) && !c.includes(":"))!.slice(name.length + 1)) * 4;
    const row = html.match(/data-mini="[^"]*" class="([^"]*)"/)![1]!.split(" ");
    const [left, top] = [px("left"), px("top")];
    const bottom = top + 2 * px("py") + 6 * px("h", row) + 5 * px("gap-y") + 2;
    // the pulse and the counter: 6 px from the top, 40 px high; the drop begins 107 px down, and a card takes up to 322 px of 667
    assert.ok(top >= 46);
    assert.ok(107 + bottom < 667 - 322 - 6, `${bottom}`);
    // the buttons on the right begin past the middle
    assert.ok(left + px("w") < 375 / 2);
  });

  it("stays while a shelf of the dock is open, and at 375 px the shelf ends below it", () => {
    const html = renderToStaticMarkup(createElement(PulseMini, { factors: readFactors(water), onOpen: no }));
    const own = html.match(/^<button[^>]*class="([^"]*)"/)![1]!;
    assert.ok(!/hidden|invisible|opacity-0/.test(own), own);
    assert.ok(own.includes("pointer-events-auto"));
    // the app takes the pulse away for the cross-section and for its menus only, never for a fan
    const app = readFileSync(new URL("../components/droplet-app.tsx", import.meta.url), "utf8");
    assert.match(app, /\{easy && !xrayOn && !microscopeOn && hudMenu === null \? \(?\s*<DropPulse/);
    const pulse = readFileSync(new URL("../components/easy/drop-pulse.tsx", import.meta.url), "utf8");
    assert.ok(pulse.includes("{pinned && !open && !compact ? <PulseMini") && pulse.includes("{pinned && !open && compact ? <PulseMini"));

    // the lowest phone, 375 x 667: the header takes 107 px, the strip ends 198 px lower, the dock is 78 px high
    const [STRIP_END, DOCK_TOP] = [107 + 198, 667 - 78];
    const peek = { onNearest: no, onAtlas: no, atlasLabel: "Атлас" };
    const shared = { hint: null, peek, onClick: no, onFan: no, tool: null, onTool: no };
    const water2 = (fan: "toys" | "weather" | "flasks" | "residents" | "peek") => createElement(WaterDock, { ...shared, fan, weather: { night: false, hot: false, cold: false }, onElement: no, gentle: true, onGentle: no, evaporation: { mode: "slow", now: "slow", onMode: no } });
    const blood2 = (fan: "diseases" | "drugs" | "biotech" | "procedures" | "peek") => createElement(BloodDock, { ...shared, fan, onFresh: no });
    const open = (el: Parameters<typeof renderToStaticMarkup>[0], label: string) => {
      const dock = renderToStaticMarkup(el);
      assert.ok(dock.includes(`aria-label="${label}"`), label);
      return dock.split("<nav")[0]!;
    };
    for (const [fan, label] of [["toys", "Игрушки"], ["weather", "Стихии"], ["flasks", "Колбы"]] as const) {
      const tools = open(water2(fan), label).match(/<button/g)!.length;
      assert.ok(tools >= 5);
      assert.ok(DOCK_TOP - fanLayout(tools, 375).height > STRIP_END, label);
    }
    // a page of a shelf: three rows of cards up to 60 px high, the page buttons and a note
    for (const [el, label] of [[water2("residents"), "Жители"], [blood2("diseases"), "Угрозы"], [blood2("drugs"), "Аптечка"], [blood2("biotech"), "Биотех"], [blood2("procedures"), "Процедуры"]] as const) {
      const pages = open(el, label).split("kaplya-shelf-page\"").slice(1);
      const rows = Math.max(...pages.map((p) => Math.ceil(p.match(/kaplya-resident/g)!.length / 2)));
      assert.ok(rows <= 3, label);
      assert.ok(DOCK_TOP - 8 - rows * 60 - 2 * 6 - 40 - 19 > STRIP_END, label);
    }
  });

  it("on a low screen the shelves leave a column for the strip", () => {
    const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
    const low = css.slice(css.indexOf("@media (max-height: 480px) and (min-width: 560px)"));
    assert.ok(css.includes("@media (max-height: 480px) and (min-width: 560px)"));
    const shift = Number(low.match(/left: calc\(50% \+ ([\d.]+)rem\)/)![1]) * 16;
    const less = Number(low.match(/width: calc\(100vw - ([\d.]+)rem\)/)![1]) * 16;
    const own = renderToStaticMarkup(createElement(PulseMini, { factors: readFactors(water), onOpen: no })).match(/class="([^"]*)"/)![1]!;
    const right = (Number(own.match(/short:left-(\d+)/)![1]) + Number(own.match(/short:w-(\d+)/)![1])) * 4;
    assert.ok(less / 2 + shift >= right + 4, `${less / 2 + shift} ${right}`);
    assert.ok(shift <= less / 2, "and the shelf does not leave the screen on the right");
  });

  it("the card has the words, the advice and the pin", () => {
    const factors = readFactors(water);
    const card = (pinned: boolean) => renderToStaticMarkup(createElement(PulseCard, { factors, pinned, onPin: no, onClose: no }));
    assert.match(card(false), /aria-label="Закрепить шкалы" aria-pressed="false"/);
    assert.match(card(true), /aria-label="Открепить шкалы" aria-pressed="true"/);
    assert.match(words(card(true)), /нажми Жару в Стихиях или подожди/);
  });

  it("the choice is kept apart from the save of the drop", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    assert.equal(loadPin(store), false);
    savePin(store, true);
    assert.equal(loadPin(store), true);
    assert.deepEqual([...kept.keys()], ["kaplya-pulse-pin"]);
    savePin(store, false);
    assert.equal(loadPin(store), false);
    assert.equal(loadPin(null), false);
    const broken = () => {
      throw new Error("no storage");
    };
    assert.equal(loadPin({ getItem: broken }), false);
    assert.doesNotThrow(() => savePin({ setItem: broken }, true));
  });
});
