/** Three speeds of drying: what they do to the drop, where they keep out of the way, and what the two screens say about it. */
import "../i18n/tsx-hook.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DE } from "../i18n/dict/de.ts";
import { EN } from "../i18n/dict/en.ts";
import { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";
import { applyElement } from "./easy-tools.ts";
import { applyEnvironmentProfile } from "./environment-profiles.ts";
import { EVAP_FACTOR, EVAP_NAME, EVAP_NOTE, evaporationNow, type EvapMode, keepEvaporation, liveEvaporation, loadEvaporation, saveEvaporation } from "./evaporation.ts";
import { LiveClock } from "./live-clock.ts";
import { safeStorage } from "./safe-storage.ts";

const { EvaporationSwitch } = await import("../components/evaporation-switch.tsx");

const MODES = ["glass", "slow", "normal"] as const;
const water = (weather: World["weather"] = "clear") => {
  const w = new World(7);
  applyEnvironmentProfile(w, "glass-slide", { resetCommunity: true });
  w.weather = weather;
  w.weatherLeft = 1e6;
  return w;
};
/** Model seconds, with the choice set before every step. */
const run = (w: World, mode: EvapMode | null, seconds: number) => {
  for (let i = 0; i < seconds * 20; i++) {
    if (mode) keepEvaporation(w, mode);
    w.step(0.05);
  }
  return w;
};
const all = (w: World) => JSON.stringify(w.capture());

afterEach(() => {
  liveEvaporation.mode = null;
});

describe("the speeds of drying", () => {
  it("slow loses about a quarter of the water, glass nothing", () => {
    const lost = Object.fromEntries(MODES.map((m) => [m, run(water("drought"), m, 20).water.evaporated])) as Record<EvapMode, number>;
    assert.ok(lost.normal > 0);
    const ratio = lost.normal / lost.slow;
    assert.ok(ratio > 3.6 && ratio < 4.4, `${ratio}`);
    assert.equal(lost.glass, 0);
  });

  it("under glass a drop keeps its size in a drought, in rain and in a clear sky, and breathes; without it a drought shrinks it", () => {
    for (const weather of ["drought", "rain", "clear"] as const) {
      const w = water(weather);
      const size = w.droplet.volumeUl;
      w.chemicals.oxygen.scale(0.3);
      const air = w.chemicals.books.oxygenIn;
      run(w, "glass", 15);
      assert.ok(Math.abs(w.droplet.volumeUl / size - 1) < 1e-9, `${weather} ${w.droplet.volumeUl}`);
      assert.ok(w.chemicals.books.oxygenIn > air, "oxygen comes in from the air");
      assert.equal(w.lastLossRate, 0);
    }
    const open = water("drought");
    const size = open.droplet.volumeUl;
    run(open, "slow", 15);
    assert.ok(open.droplet.volumeUl < size * 0.95);
  });

  it("«Жара» makes the water leave faster at either speed and warms the drop under glass without a change of size (A080)", () => {
    const play = (mode: EvapMode, hot: boolean) => {
      const w = run(water(), mode, 2);
      const was = { gone: w.water.evaporated, size: w.droplet.volumeUl };
      if (hot) applyElement(w, "heat");
      run(w, mode, 9);
      return { gone: w.water.evaporated - was.gone, size: w.droplet.volumeUl / was.size, warm: w.temperature.celsius, w };
    };
    const extra = (["slow", "normal"] as const).map((mode) => {
      const cool = play(mode, false);
      const hot = play(mode, true);
      assert.ok(hot.gone > cool.gone * 1.7, `${mode} ${hot.gone} ${cool.gone}`);
      return hot.gone - cool.gone;
    });
    const ratio = extra[1]! / extra[0]!;
    assert.ok(ratio > 3 && ratio < 5, `the heat follows the speed: ${ratio}`);
    const glass = play("glass", true);
    assert.equal(glass.gone, 0);
    assert.ok(Math.abs(glass.size - 1) < 1e-9);
    assert.ok(glass.warm > 28 && glass.warm > play("glass", false).warm + 8);
    run(glass.w, "glass", 20);
    assert.ok(glass.w.temperature.celsius < 22, "it cools again under the glass");
  });

  it("the glass can be taken off: the weather moves the size again within two seconds", () => {
    const w = run(water("drought"), "glass", 5);
    const size = w.droplet.volumeUl;
    run(w, "normal", 4);
    assert.ok(w.droplet.volumeUl < size);
  });

  it("normal is the model itself, to the last number", () => {
    assert.equal(all(run(water("drought"), "normal", 5)), all(run(water("drought"), null, 5)));
  });

  it("spends no random number", () => {
    const w = water();
    const rng = JSON.stringify(w.rng.state);
    for (const m of MODES) keepEvaporation(w, m);
    assert.equal(JSON.stringify(w.rng.state), rng);
    assert.ok(!/Math\.random|simRandom|simGauss|\.rng/.test(readFileSync(new URL("./evaporation.ts", import.meta.url), "utf8")));
  });

  it("does not touch blood, a protocol or the drying that the person has started", () => {
    const blood = new World(3);
    startBlood(blood, "healthy");
    const protocol = water();
    protocol.setProtocolLock(true);
    protocol.applyLabControls({ evaporate: true, evapBoost: 4 });
    const dry = run(water(), "glass", 1);
    dry.beginDrying();
    for (const w of [blood, protocol, dry])
      for (const m of MODES) {
        const before = all(w);
        keepEvaporation(w, m);
        assert.equal(all(w), before);
      }
    const size = dry.droplet.volumeUl;
    run(dry, "glass", 10);
    assert.equal(dry.evapBoost, 8);
    assert.ok(dry.droplet.volumeUl < size, "«Сушь» dries under any choice");
  });

  it("blood runs the same whatever is chosen", () => {
    const play = (mode: EvapMode | null) => {
      const w = new World(3);
      keepEvaporation(w, "slow");
      startBlood(w, "healthy");
      liveEvaporation.mode = mode;
      const clock = new LiveClock(() => 0);
      for (let i = 0; i < 60; i++) clock.frame(w, 1 / 60);
      return all(w);
    };
    const plain = play(null);
    for (const m of MODES) assert.equal(play(m), plain, m);
  });

  it("opens no way out for the water of a held or closed drop", () => {
    const dew = new World(7);
    applyEnvironmentProfile(dew, "leaf-dew", { resetCommunity: true });
    const lab = water();
    keepEvaporation(lab, "slow");
    lab.setMode("laboratory");
    for (const w of [dew, lab]) {
      const size = w.droplet.volumeUl;
      run(w, "slow", 3);
      assert.equal(w.labEvaporate, false);
      assert.ok(Math.abs(w.droplet.volumeUl / size - 1) < 1e-9);
      assert.equal(evaporationNow(w, "slow"), "still");
    }
  });

  it("an old save goes on, and a save made in any mode is an exact point to resume from", () => {
    const old = readFileSync(new URL("../sim/fixtures/save-v4-seed7-200.json", import.meta.url), "utf8");
    for (const m of MODES) {
      const a = new World(1);
      assert.equal(a.applyCapture(old), true);
      run(a, m, 2);
      const b = new World(2);
      assert.equal(b.applyCapture(JSON.stringify(a.capture())), true);
      run(a, m, 2);
      run(b, m, 2);
      assert.equal(all(b), all(a), m);
    }
  });

  it("the clock of the living drop sets it before a step", () => {
    const w = water();
    liveEvaporation.mode = "slow";
    const clock = new LiveClock(() => 0);
    for (let i = 0; i < 30; i++) clock.frame(w, 1 / 60);
    assert.deepEqual([w.labEvaporate, w.evapBoost], [true, 0.25]);
  });
});

describe("the choice and the words", () => {
  it("is slow at first, is remembered, and lives without a storage", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    assert.equal(loadEvaporation(store), "slow");
    for (const m of MODES) {
      saveEvaporation(store, m);
      assert.equal(loadEvaporation(store), m);
    }
    for (const k of kept.keys()) kept.set(k, "nonsense");
    assert.equal(loadEvaporation(store), "slow");
    const blocked = () => {
      throw new Error("blocked");
    };
    assert.equal(loadEvaporation({ getItem: blocked }), "slow");
    assert.doesNotThrow(() => saveEvaporation({ setItem: blocked }, "glass"));
    assert.equal(loadEvaporation(null), "slow");
    // the app reads through the safe storage, which remembers until the page is closed
    saveEvaporation(safeStorage, "glass");
    assert.equal(loadEvaporation(safeStorage), "glass");
  });

  it("a drying and a scenario are named before the choice", () => {
    const w = water();
    assert.equal(evaporationNow(w, "glass"), "glass");
    assert.equal(evaporationNow(w, "glass", true), "scenario");
    w.beginDrying();
    assert.equal(evaporationNow(w, "glass"), "drying");
    const app = readFileSync(new URL("../components/droplet-app.tsx", import.meta.url), "utf8");
    assert.match(app, /liveEvaporation\.mode = evap && \(told \? "normal" : evap\);/);
  });

  it("shows three buttons, one pressed; «Наука» adds the factor", () => {
    for (const mode of MODES) {
      const html = (factors: boolean) => renderToStaticMarkup(createElement(EvaporationSwitch, { mode, now: mode, onMode: () => undefined, factors }));
      assert.equal(html(false).match(/<button/g)!.length, 3);
      assert.match(html(false), new RegExp(`data-evap="${mode}" aria-pressed="true"`));
      assert.equal(html(false).match(/aria-pressed="true"/g)!.length, 1);
      for (const f of Object.values(EVAP_FACTOR)) assert.deepEqual([html(false).includes(f), html(true).includes(f)], [false, true], f);
    }
  });

  it("speaks English and German, without a colon", () => {
    for (const key of [...Object.values(EVAP_NAME), ...Object.values(EVAP_NOTE)]) {
      const [en, de] = [EN[key as keyof typeof EN], DE[key as keyof typeof DE]];
      for (const say of [en, de]) assert.ok(say && !/[а-яё]/i.test(say), key);
      assert.ok(![key, en, de].some((s) => s.includes(":")), key);
      assert.ok(!/\b(Sie|Ihr|Ihre|Ihnen)\b/.test(de), key);
    }
    assert.deepEqual([EN["Медленно"], DE["Под стеклом"], EN["×0,25"]], ["Slow", "Unter Glas", "×0.25"]);
  });
});
