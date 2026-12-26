import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { World } from "../sim/world.ts";
import { ATLAS, originOf, sowRefusal } from "./atlas.ts";
import { startBlood } from "./blood.ts";
import { lensDistance, MICROSCOPE_DISTANCE_3D } from "./camera-math.ts";
import { introOf } from "./easy.ts";
import { commas, num } from "./num.ts";
import { plainText } from "./plain-text.ts";
import { entriesOf, SECTIONS } from "./sections.ts";
import { TOUR_STEPS, tourBody } from "./tour.ts";
import { versionLabel } from "./version.ts";
import { cellToOpen } from "./xray.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("first words over the drop", () => {
  it("the drop of blood never shows the introduction of the water, whatever the browser remembers", () => {
    for (const mode of ["easy", "science"] as const) {
      for (const hint of [true, false]) for (const news of [true, false]) assert.equal(introOf("blood", mode, { hint, news }), null);
    }
  });

  it("the water keeps it in «Наука» only, the first hint before the news", () => {
    assert.equal(introOf("water", "science", { hint: true, news: true }), "hint");
    assert.equal(introOf("water", "science", { hint: false, news: true }), "news");
    assert.equal(introOf("water", "science", { hint: false, news: false }), null);
    assert.equal(introOf("water", "easy", { hint: true, news: true }), null);
  });

  it("the screen asks this rule and nothing else", () => {
    const app = read("../components/droplet-app.tsx");
    assert.match(app, /introOf\(kind, mode, \{ hint, news \}\)/);
    assert.match(app, /\{intro === "hint" && activeDrawer == null \?[\s\S]{0,300}Одна капля\. Целый мир\./);
    assert.match(app, /\{intro === "news" && activeDrawer == null \?[\s\S]{0,300}Капля стала гуще/);
  });

  it("the new drop is saved at the switch, so a quick reload does not bring the water back", () => {
    const app = read("../components/droplet-app.tsx");
    const choose = app.slice(app.indexOf("function chooseWorld("), app.indexOf("function settleForEasy("));
    assert.match(choose, /if \(!stashRef\.current\) world\.persist\(\);/);
  });
});

describe("the cell the X-ray opens", () => {
  const pond = () => {
    const w = new World(7);
    for (let i = 0; i < 60; i++) w.step(1 / 30);
    const alive = w.orgs.filter((o) => !o.dead);
    const far = alive.reduce((a, b) => (Math.hypot(b.x - 500, b.y - 500) > Math.hypot(a.x - 500, a.y - 500) ? b : a));
    return { w, alive, far };
  };

  it("is the chosen one, not the nearest to the middle", () => {
    const { w, far } = pond();
    assert.notEqual(cellToOpen(w, 500, 500), far.id);
    w.selectedId = far.id;
    assert.equal(cellToOpen(w, 500, 500), far.id);
  });

  it("is of the kind chosen in the list when no cell is chosen", () => {
    const { w, alive, far } = pond();
    w.highlightLineage = far.lineage;
    const id = cellToOpen(w, 500, 500);
    assert.equal(alive.find((o) => o.id === id)!.lineage, far.lineage);
  });

  it("falls back to the nearest one when the chosen cell or kind is gone", () => {
    const { w, far } = pond();
    const nearest = cellToOpen(w, 500, 500);
    far.dead = true;
    w.selectedId = far.id;
    w.highlightLineage = -5;
    assert.equal(cellToOpen(w, 500, 500), nearest);
  });
});

describe("words and numbers", () => {
  it("decimals have a comma; versions and lone numbers stay", () => {
    assert.equal(num(0.742, 2), "0,74");
    assert.equal(num(7.4, 2), "7,40");
    assert.equal(num(12, 0), "12");
    assert.equal(commas("pH 7.4, доза +0.25; 3.5–4.5 мкл."), "pH 7,4, доза +0,25; 3,5–4,5 мкл.");
    assert.equal(commas("версия 2.0.1, день 12. Дальше"), "версия 2.0.1, день 12. Дальше");
    assert.equal(plainText("Объём 6.05 мкл", true), "Объём 6,05 мкл");
  });

  it("the version comes from package.json", () => {
    const { version } = JSON.parse(read("../../package.json")) as { version: string };
    assert.match(version, /^\d+\.\d+\.\d+$/);
    assert.equal(versionLabel(version), `v${version}`);
    assert.equal(versionLabel(undefined), "");
    assert.match(read("../../vite.config.ts"), /__APP_VERSION__: JSON\.stringify\(version\)/);
    for (const f of ["easy/world-choice", "hud/shortcuts-modal"]) assert.match(read(`../components/${f}.tsx`), /\{`Капля \$\{VERSION\}`\}/);
  });

  it("in a drop of blood nothing speaks of water: tour, tools, atlas", () => {
    const water = /вод[ауые]|водоросл|дожд|погод|посев|скрещив/i;
    for (const step of TOUR_STEPS) assert.doesNotMatch(tourBody(step, true), water, step.id);
    assert.match(tourBody(TOUR_STEPS[2]!, false), /воду/);
    for (const s of SECTIONS) assert.ok(entriesOf(s, true).length > 0 && entriesOf(s, true).every((e) => !e.tool));
    const w = new World(3);
    startBlood(w, "malaria");
    for (const e of ATLAS) {
      if (e.id.startsWith("blood-")) assert.doesNotMatch(originOf(e, true)?.join(" ") ?? "", /переключитесь/);
      else if (e.sow) assert.match(sowRefusal(w, e, false)!, /житель воды/);
    }
    assert.ok(ATLAS.some((e) => originOf(e, false)?.[0].includes("переключитесь")));
  });

  it("the lens shows a whole cell: a big one is seen from farther", () => {
    const fov = Math.PI / 4;
    for (const [r, aspect] of [[0.4, 375 / 812], [0.4, 1.6], [0.9, 0.5]] as const) {
      const share = r / (lensDistance(r, fov, aspect) * Math.tan(fov / 2) * Math.min(1, aspect));
      assert.ok(share > 0.1 && share <= 0.301, String(share));
    }
    assert.equal(lensDistance(0.01, fov, 1), MICROSCOPE_DISTANCE_3D);
  });

  it("the atlas sends to the switch of the top bar for the cells of blood", () => {
    const blood = ATLAS.filter((e) => e.id.startsWith("blood-") && e.model?.type === "cell");
    assert.ok(blood.length > 0);
    for (const e of blood) for (const text of e.origin!) {
      assert.match(text, /переключитесь на «Кровь» в верхней панели/);
      assert.doesNotMatch(text, /раздел|вкладк|профиль/);
    }
  });
});
