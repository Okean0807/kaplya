import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";
import { readFactors } from "./drop-env.ts";
import { applyElement, WARM, weatherOf } from "./easy-tools.ts";
import { loadPin, savePin } from "./pulse-pin.ts";

const { PulseCard, PulseMini } = await import("../components/easy/drop-pulse.tsx");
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
      const asleep = () => w.orgs.filter((o) => !o.dead && o.dormant).length;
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
      const html = renderToStaticMarkup(createElement(PulseMini, { factors, hidden: false, onOpen: no }));
      assert.equal(html.match(/data-mini=/g)?.length, 6);
      assert.equal(html.match(/<svg/g)?.length, 6);
      assert.equal(html.match(/role="img"/g)?.length, 6);
      assert.equal(words(html), "");
      assert.ok(!html.includes("backdrop"));
    });

  it("at 375 px the strip stays between the pulse, the counter and the card of a cell", () => {
    const html = renderToStaticMarkup(createElement(PulseMini, { factors: readFactors(water), hidden: false, onOpen: no }));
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
    // an open fan of tools takes the whole width of a phone
    const busy = renderToStaticMarkup(createElement(PulseMini, { factors: readFactors(water), hidden: true, onOpen: no }));
    assert.ok(busy.includes("max-sm:hidden"));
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
