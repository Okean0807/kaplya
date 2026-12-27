import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { CX, CY, World } from "../sim/world.ts";
import { summarise } from "../view3d/bench.ts";
import { collectOrganisms, createOrgFrame, recordPoses } from "../view3d/data.ts";
import { keepInCap } from "../view3d/edge.ts";
import { PoseBuffer } from "../view3d/interp.ts";
import { MODES, opticsOf } from "../view3d/microscope.ts";
import { capOf, SCENE_PER_UM } from "../view3d/units.ts";
import { ATLAS } from "./atlas.ts";
import { BLOOD_SCENARIOS, startBlood } from "./blood.ts";
import { insideEdge, pressIn } from "./drop-edge.ts";
import { SCENARIOS } from "./scenarios.ts";
import { entriesOf, SECTIONS } from "./sections.ts";
import { keepingPace } from "./world-switch.ts";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** A drop whose cells are all pushed as far out as the model lets them go. */
function crowdedEdge(blood: boolean): World {
  const w = new World(7);
  if (blood) startBlood(w, "bacteria");
  for (let i = 0; i < 30; i++) w.step(1 / 30);
  w.orgs.forEach((o, i) => {
    const a = i * 2.399963;
    o.x = CX + Math.cos(a) * 5000;
    o.y = CY + Math.sin(a) * 5000;
    w.contain(o);
  });
  return w;
}

function flatInside(w: World, reach: number) {
  let atEdge = 0;
  for (const o of w.orgs) {
    const p = { x: o.x, y: o.y };
    insideEdge(p, o.radius, o.radius * reach, (a) => w.membraneRadius(a));
    const d = Math.hypot(p.x - CX, p.y - CY);
    const rim = w.membraneRadius(Math.atan2(p.y - CY, p.x - CX));
    assert.ok(d + o.radius * reach <= rim + 1e-6, `${o.form ?? "cell"} ${d + o.radius * reach} of ${rim}`);
    if (d + o.radius * reach > rim * 0.9) atEdge++;
  }
  assert.ok(atEdge > 5, "the cells are really at the edge");
}

function roundInside(w: World, cellScale: number) {
  const poses = new PoseBuffer();
  recordPoses(w, poses, 0);
  const frame = createOrgFrame(1024);
  collectOrganisms(w, poses, 0, frame, cellScale);
  keepInCap(w, frame, cellScale);
  const cap = capOf(w.droplet);
  assert.ok(frame.count > 5);
  for (let i = 0; i < frame.count; i++) {
    const [x, y, z, r] = [frame.x[i]!, frame.y[i]!, frame.z[i]!, frame.radius[i]!].map((v) => v / SCENE_PER_UM) as [number, number, number, number];
    assert.ok(Math.hypot(x, z, y - cap.c) + r <= cap.R + 0.05, "under the surface");
    assert.ok(y >= r - 0.05, "over the glass");
  }
}

describe("cells stay inside the drawn drop", () => {
  for (const blood of [false, true]) {
    it(`${blood ? "blood" : "water"}: flat and round view, before and after a reload`, () => {
      const w = crowdedEdge(blood);
      const back = new World(1);
      assert.ok(back.applyCapture(JSON.stringify(w.capture())));
      const before = JSON.stringify(w.capture());
      for (const drop of [w, back]) {
        // bodies of the science view and the large ones of the playful view, with the widest frame of a body
        for (const reach of [1.1, 1.75 * 1.1, 1.75 * 2.2]) flatInside(drop, reach);
        for (const scale of [1, 2]) roundInside(drop, scale);
      }
      assert.equal(JSON.stringify(w.capture()), before, "the picture only reads the model");
    });
  }

  it("keeps the order of the cells, moves nothing in the middle and never jumps", () => {
    let last = -0.5;
    for (let d = 0; d <= 300; d += 0.5) {
      const to = pressIn(d, 300, 260);
      assert.ok(to > last && to - last <= 0.5 + 1e-9 && to <= 260);
      if (d <= 130) assert.equal(to, d);
      last = to;
    }
    assert.equal(pressIn(90, 100, 120), 90, "a small body stays where the model has it");
    assert.equal(pressIn(50, 100, -4), 0, "a body larger than the drop sits in the middle");
  });

  it("both views use it after all softening", () => {
    assert.match(read("sim/render.ts"), /insideEdge\(p, o\.radius/);
    const scene = read("view3d/scene.ts");
    assert.ok(scene.indexOf("keepInCap(world, orgFrame") > scene.lastIndexOf("glide.show("));
    assert.equal(UM_PER_WORLD > 0, true);
  });
});

describe("the other world", () => {
  it("does not start the time by itself, nor stop it", () => {
    const blood = new World(3);
    startBlood(blood, "healthy");
    const raw = JSON.stringify(blood.capture());
    for (const paused of [true, false]) {
      const w = new World(2);
      w.setSpeed(5);
      w.paused = paused;
      keepingPace(w, () => assert.ok(w.applyCapture(raw)));
      assert.deepEqual([w.blood !== null, w.paused, w.speed], [true, paused, 5]);
      keepingPace(w, () => startBlood(w, "bacteria"));
      assert.deepEqual([w.paused, w.speed], [paused, 5]);
    }
    assert.match(read("components/droplet-app.tsx"), /keepingPace\(world, \(\) => \{/);
  });

  it("the playful screen opens on the whole drop", () => {
    const app = read("components/droplet-app.tsx");
    const change = app.slice(app.indexOf("function changeMode"), app.indexOf("function leaveLab"));
    assert.match(change, /applyFollow\(false\);\s+resetZoom\(\);/);
    assert.match(app, /onClose=\{\(\) => toggleMicroscope\(false\)\}/);
  });
});

describe("nothing of the pond is left in «Наука → Кровь»", () => {
  it("«Опыты» offers the drops of blood and no scenario of the pond", () => {
    const ids = new Set<string>(BLOOD_SCENARIOS.map((s) => s.id));
    assert.ok(SCENARIOS.every((s) => !ids.has(s.id)));
    const panel = read("components/hud/scenario-panel.tsx");
    const [ours, pond] = [panel.indexOf("BLOOD_SCENARIOS.map"), panel.indexOf("filtered.map")];
    const other = panel.indexOf(") : (", ours);
    assert.ok(ours > panel.indexOf("{onBlood ? (") && other > ours && pond > other, "the two lists exclude each other");
    assert.match(read("components/droplet-app.tsx"), /onBlood=\{kind === "blood" \? handleBloodScenario : undefined\}/);
  });

  it("has no tab for the lab or the size of a water drop", () => {
    const blood = SECTIONS.flatMap((s) => entriesOf(s, true).map((e) => e.id));
    for (const id of ["lab", "size", "seed", "nutrient"]) assert.ok(!blood.includes(id), id);
    assert.deepEqual(SECTIONS.flatMap((s) => entriesOf(s, false).map((e) => e.id)), SECTIONS.flatMap((s) => s.entries.map((e) => e.id)));
    for (const s of SECTIONS) assert.equal(entriesOf(s, true)[0]!.id, s.entries[0].id, "the button still opens its panel");
    assert.ok(!SECTIONS.some((s) => entriesOf(s, true).some((e) => /Погода/.test(e.label))), "a closed drop has no weather");
    assert.match(read("components/drawers/environment-drawer.tsx"), /\{blood \? null : \(\s+<div className="mt-3 border-t border-line pt-3">[\s\S]{0,300}Готовые капли/);
  });

  it("its words speak of blood", () => {
    const texts = [
      ...ATLAS.filter((e) => e.id.startsWith("blood-")).flatMap((e) => [...e.name, ...e.text]),
      ...BLOOD_SCENARIOS.flatMap((s) => [...s.name, ...s.note]),
      ...[...read("components/drawers/blood-panel.tsx").matchAll(/>([^<>{}]*[а-яё][^<>{}]*)</gi)].map((m) => m[1]!),
      ...[...read("ui/blood-cards.ts").matchAll(/"([^"]*[а-яё][^"]*)"/gi)].map((m) => m[1]!),
      ...[...read("ui/blood.ts").matchAll(/"([^"]*[а-яё][^"]*)"/gi)].map((m) => m[1]!),
    ];
    assert.match(read("ui/surgery.ts"), /acid: "Клетка больше не закисляет среду вокруг\."/);
    assert.ok(texts.length > 60);
    for (const t of texts) assert.ok(!/(^|[^а-яё])(вод[аыуе]|водой|водн[а-яё]+)(?![а-яё])/i.test(t), t);
  });

  it("the lens keeps the ruby of the plasma", () => {
    for (const mode of ["bright", "dark", "phase"] as const) {
      const { bg, filter } = opticsOf(mode, true);
      for (const c of bg!) {
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
        assert.ok(r >= g && r >= b, `${mode} ${c}`);
      }
      assert.ok(!/hue-rotate|grayscale/.test(filter));
      assert.equal(opticsOf(mode, false), MODES[mode], "water looks as before");
    }
  });
});

describe("the slowest frames of the speed test", () => {
  it("are never faster than the average", () => {
    // the case of the audit: a few long frames pull the average down, the old percentile did not see them
    const audit = summarise([...new Array(970).fill(1000 / 63.2), ...new Array(30).fill(40)]);
    assert.ok(audit.fps5 < audit.fpsAvg && audit.fps5 < 45, `${audit.fps5}`);
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 300; k++) {
      const s = summarise(Array.from({ length: 1 + Math.floor(random() * 200) }, () => 5 + random() ** 6 * 200));
      assert.ok(s.fps5 <= s.fpsAvg + 1e-9 && s.fps5 > 0);
    }
  });

  it("can be started from the help", () => {
    const help = read("components/hud/shortcuts-modal.tsx");
    for (const href of ['"/?bench=1"', '"/?bench=1&blood=1"']) assert.ok(help.includes(href));
  });
});

describe("panels of «Наука» on a phone", () => {
  const app = read("components/droplet-app.tsx");
  it("Feedback gives its corner to the panel of the lens, so «Выйти» is free", () => {
    assert.match(read("components/hud/top-hud.tsx"), /menu !== null \|\| xrayOn \|\| microscopeOn \? "max-sm:hidden"/);
    assert.match(app, /microscopeOn=\{microscopeOn\}\s+onToggleXray/);
  });

  it("the counter stands over the lens in the flow and is away under an open menu", () => {
    assert.match(app, /!xrayOn && hudMenu === null/);
    assert.match(app, /microscopeOn \? "relative py-1/);
    assert.ok(app.indexOf("ref={pillRef}") < app.indexOf("<MicroscopeOverlay"));
  });

  it("an open panel gives way to the counter and scrolls inside", () => {
    assert.match(app, /microscopeOn \? "min-h-fit" : "min-h-12"/);
    assert.match(app, /ref=\{botRef\}\s+className=\{`flex min-h-0 flex-col/);
    assert.match(app, /pointer-events-auto flex min-h-0 flex-col gap-1\.5 overflow-y-auto overscroll-contain/);
  });
});

describe("rows that go on to the right", () => {
  it("fade at the edge, and «Жители» turns whole pages", () => {
    assert.match(read("styles.css"), /\.kaplya-more \{\s+mask-image/);
    for (const path of ["components/drawers/reagent-rack.tsx", "components/hud/tool-dock.tsx"]) assert.match(read(path), /kaplya-more/);
    assert.match(read("components/easy/easy-dock.tsx"), /residents: <Shelf key="residents" label="Жители"/);
  });
});
