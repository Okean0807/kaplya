/** «Мягкая погода»: the screen chooses the weather before the model rolls it, the word about the water, and the dew that keeps its size. */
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
import { readFactors, waterState } from "./drop-env.ts";
import { fanLayout } from "./easy-fan.ts";
import { applyEnvironmentProfile } from "./environment-profiles.ts";
import { GENTLE_S, keepSkyGentle, liveSky, loadGentle, saveGentle } from "./gentle-sky.ts";
import { LiveClock } from "./live-clock.ts";

const { WaterDock } = await import("../components/easy/easy-dock.tsx");

const HARSH = ["drought", "dust", "frost", "snow", "rain"] as const;
const water = (seed = 7) => {
  const w = new World(seed);
  applyEnvironmentProfile(w, "glass-slide", { resetCommunity: true });
  return w;
};
/** Frames of the real clock: the way both pictures move the drop. */
const play = (w: World, frames: number) => {
  const clock = new LiveClock(() => 0);
  for (let i = 0; i < frames; i++) clock.frame(w, 1 / 60);
  return w;
};
/** What the model says when it changes the sky. */
const skyLines = (w: World) => w.events.filter((e) => /^(Снаружи: |Снег лёг|Пыль села|Дождь\. )/.test(e.text)).length;
const all = (w: World) => JSON.stringify(w.capture());

afterEach(() => {
  liveSky.gentle = false;
});

describe("the gentle sky", () => {
  it("ends every harsh weather at once and keeps a mild one", () => {
    for (const weather of HARSH) {
      const w = water();
      w.weather = weather;
      w.weatherLeft = 60;
      keepSkyGentle(w);
      assert.deepEqual([w.weather, w.weatherLeft], ["clear", GENTLE_S], weather);
    }
    for (const weather of ["clear", "bloom", "haze"] as const) {
      const w = water();
      w.weather = weather;
      w.weatherLeft = 60;
      keepSkyGentle(w);
      assert.deepEqual([w.weather, w.weatherLeft], [weather, 60]);
    }
  });

  it("goes round clear sky and the mild weather of the season", () => {
    for (const [season, other] of [["spring", "bloom"], ["summer", "bloom"], ["autumn", "haze"], ["winter", "haze"]] as const) {
      const w = water();
      w.season = season;
      const seen: string[] = [];
      for (let i = 0; i < 4; i++) {
        w.weatherLeft = 0;
        keepSkyGentle(w);
        seen.push(w.weather);
      }
      assert.deepEqual(seen, [other, "clear", other, "clear"], season);
    }
  });

  it("is before the model: at any speed the model neither rolls nor announces a weather, and no random number is spent", () => {
    for (const speed of [1, 5, 20, 100] as const) {
      const w = water();
      w.setSpeed(speed);
      play(w, 30);
      liveSky.gentle = true;
      w.weatherLeft = 0.6;
      const lines = skyLines(w);
      const before = w.time;
      let guard = 0;
      while (w.time < before + 1.2 && guard++ < 4000) play(w, 1);
      assert.equal(w.weather, "bloom", `${speed}`);
      // a roll of the model would have put a random time here
      assert.ok(w.weatherLeft < GENTLE_S && w.weatherLeft > GENTLE_S - 2, `${w.weatherLeft}`);
      assert.equal(skyLines(w), lines);
      liveSky.gentle = false;
    }
    const code = readFileSync(new URL("./gentle-sky.ts", import.meta.url), "utf8");
    assert.ok(!/Math\.random|simRandom|simGauss|\.rng/.test(code));
    const w = water();
    const rng = w.rng.state;
    w.weatherLeft = 0;
    keepSkyGentle(w);
    assert.deepEqual(w.rng.state, rng);
  });

  it("the living sky stays with the model: it rolls and announces", () => {
    const w = water(5);
    w.setSpeed(20);
    w.time = 100;
    w.weatherLeft = 0.2;
    const lines = skyLines(w);
    play(w, 30);
    assert.ok(w.weatherLeft > 60 && w.weatherLeft !== GENTLE_S, `${w.weatherLeft}`);
    assert.equal(skyLines(w), lines + 1);
  });

  it("does not touch blood, a closed drop or drying that a person has started", () => {
    const blood = new World(3);
    startBlood(blood, "healthy");
    const lab = water();
    lab.setMode("laboratory");
    const dry = water();
    dry.beginDrying();
    for (const w of [blood, lab, dry]) {
      if (w !== dry) w.weather = "dust";
      w.weatherLeft = 0;
      const before = all(w);
      keepSkyGentle(w);
      assert.equal(all(w), before);
    }
  });

  it("is the first choice, is remembered, and lives without a storage", () => {
    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    assert.equal(loadGentle(store), true);
    saveGentle(store, false);
    assert.equal(loadGentle(store), false);
    saveGentle(store, true);
    assert.equal(loadGentle(store), true);
    const broken = {
      getItem: () => {
        throw new Error("private");
      },
      setItem: () => {
        throw new Error("private");
      },
    };
    assert.equal(loadGentle(broken), true);
    assert.doesNotThrow(() => saveGentle(broken, false));
    assert.equal(loadGentle(null), true);
    // only «Чайник» uses it, and only after the choice was read
    assert.match(readFileSync(new URL("../components/droplet-app.tsx", import.meta.url), "utf8"), /liveSky\.gentle = easy && gentle === true;/);
  });
});

describe("the interface of the water", () => {
  const no = () => undefined;
  const dock = (gentle: boolean) =>
    renderToStaticMarkup(createElement(WaterDock, { fan: "weather", hint: null, peek: { onNearest: no, onAtlas: no, atlasLabel: "Атлас" }, onClick: no, onFan: no, tool: null, onTool: no, weather: { night: false, hot: false, cold: false }, onElement: no, gentle, onGentle: no, evaporation: { mode: "slow", now: "slow", onMode: no } })).split("<nav")[0]!;

  it("the fan of the elements has six buttons in two rows of a phone, three speeds of drying, and says what the sky does", () => {
    for (const [gentle, name, text] of [[true, "Погода: мягкая", "Без засухи, пыли, мороза и ливней"], [false, "Погода: живая", "Бывают засуха, пыль, мороз и ливни"]] as const) {
      const html = dock(gentle);
      assert.deepEqual([html.match(/<button/g)!.length, html.match(/data-evap="/g)!.length], [9, 3]);
      assert.ok(html.includes(`aria-label="${name}"`) && html.includes(text), name);
    }
    assert.equal(fanLayout(6, 375, 6).height, fanLayout(5, 375).height, "no more room than the five took");
    assert.equal(new Set(fanLayout(6, 1280, 6).spots.map((s) => Math.sign(s.x))).size, 2);
  });

  it("the water is usual, thickens and turns salty with the scale of salt; blood has no such word", () => {
    const w = water();
    const at = (salt: number) => {
      w.salt = salt;
      return waterState(readFactors(w))!.id;
    };
    assert.deepEqual([0.05, 0.18, 0.32, 0.45, 0.6, 0.8, 1].map(at), ["usual", "usual", "usual", "thick", "salty", "salty", "salty"]);
    const blood = new World(3);
    startBlood(blood, "healthy");
    assert.equal(waterState(readFactors(blood)), null);
  });

  it("dew on a leaf keeps its 1.2 µL and its salt", () => {
    const w = new World(7);
    const res = applyEnvironmentProfile(w, "leaf-dew", { resetCommunity: true });
    assert.equal(res.volumeHeld, true);
    const salt = w.salt;
    for (let i = 0; i < 300; i++) w.step(1 / 30);
    assert.ok(Math.abs(w.droplet.volumeUl - 1.2) < 1e-6, `${w.droplet.volumeUl}`);
    assert.ok(w.salt < salt + 0.05, `${w.salt}`);
  });

  it("speaks English and German", () => {
    for (const key of ["Погода: мягкая", "Погода: живая", "Включить живую погоду", "Включить мягкую погоду", "Без засухи, пыли, мороза и ливней", "Бывают засуха, пыль, мороз и ливни", "Вода обычная", "Вода густеет", "Вода солёная"] as const) {
      for (const say of [EN[key], DE[key]]) {
        assert.ok(say && !/[а-яё]/i.test(say), key);
        assert.match(say, /^[A-ZÄÖÜ]/, key);
      }
      assert.ok(!/\b(Sie|Ihr|Ihre)\b/.test(DE[key]), key);
      if (!key.startsWith("Погода")) assert.ok(![key, EN[key], DE[key]].some((s) => s.includes(":")), key);
    }
  });
});
