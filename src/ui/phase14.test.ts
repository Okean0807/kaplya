import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fnv1a } from "../sim/lab/hash.ts";
import { PRESETS, World } from "../sim/world.ts";
import {
  MAX_ZOOM_2D,
  MIN_ZOOM_2D,
  clampFocus2D,
  clampZoom2D,
  damp,
  formatZoomLabel,
  magnification3D,
  panDeltaFromKeys,
  panLimit2D,
  presetPose3D,
  umPerPixel2D,
  umPerPixel3D,
} from "./camera-math.ts";
import {
  DROPLET_SIZE_PRESETS,
  describeDropletGeometry,
  dropletVolumeBoundsUl,
  nearestDropletPresetId,
  radiusScaleForVolumeUl,
  sliderToVolumeUl,
  volumeUlToSlider,
} from "./droplet-presets.ts";
import {
  buildEventFeed,
  classifyEventText,
  classifyJournalType,
  eventFeedEqual,
  formatJournalEntry,
  readWorldEventFeed,
} from "./events.ts";
import { readCellDetails } from "./inspect.ts";
import { MATURE_FRACTION } from "../sim/world/reproduction.ts";
import { formatUm, niceScaleBar } from "./scale-bar.ts";
import {
  UI_INTERACTION_MIN_MS,
  UI_POLL_MS,
  cameraHudEqual,
  createThrottleGate,
} from "./throttle.ts";
import {
  SHORTCUT_GROUPS,
  buildCursorPreview2D,
  pipetteDispersionRadiusWorld,
  resolveEscapeAction,
} from "./tool-preview.ts";

function digest(w: World) {
  const snap = w.snapshot() as unknown as Record<string, unknown>;
  const { pace: _pace, ...rest } = snap;
  void _pace;
  return {
    capture: fnv1a(JSON.stringify(w.capture())),
    snapshot: fnv1a(JSON.stringify(rest)),
    rng: w.rng.state,
  };
}

describe("Phase 14 camera math", () => {
  it("clamps zoom bounds and damps smoothly", () => {
    assert.equal(clampZoom2D(0.2), MIN_ZOOM_2D);
    assert.equal(clampZoom2D(42), MAX_ZOOM_2D);
    assert.equal(clampZoom2D(Number.NaN), MIN_ZOOM_2D);
    assert.equal(clampZoom2D(6.5), 6.5);

    const next = damp(1, 5, 10, 0.1);
    assert.ok(next > 1 && next < 5);
    assert.equal(damp(3, 8, 10, 0), 3);
  });

  it("bounds 2D pan radius and keeps focus at center on overview", () => {
    assert.equal(panLimit2D(1000, 1), 0);
    const lim = panLimit2D(1000, 4);
    assert.ok(lim > 300 && lim < 500);
    assert.deepEqual(clampFocus2D(800, 900, 500, 500, 1000, 1), { x: 500, y: 500 });

    const clamped = clampFocus2D(5000, 500, 500, 500, 1000, 4);
    assert.ok(Math.abs(Math.hypot(clamped.x - 500, clamped.y - 500) - lim) < 1e-9);
  });

  it("computes pixel scale and magnification for 2D and 3D", () => {
    assert.equal(umPerPixel2D(0.5), 4);
    assert.equal(umPerPixel2D(0), 0);
    const scale3d = umPerPixel3D(10, 38, 800);
    assert.ok(scale3d > 0.5 && scale3d < 2);
    assert.equal(umPerPixel3D(10, 38, 0), 0);
    assert.ok(Math.abs(magnification3D(7, 14) - 2) < 1e-9);
    assert.equal(formatZoomLabel(1.01), "обзор");
    assert.equal(formatZoomLabel(2.46), "×2.5");
    assert.equal(formatZoomLabel(14.2), "×14");
  });

  it("builds 3D preset poses and normalized keyboard pan deltas", () => {
    for (const preset of ["top", "iso", "side"] as const) {
      const pose = presetPose3D(preset, 10);
      const dist = Math.hypot(
        pose.position.x - pose.target.x,
        pose.position.y - pose.target.y,
        pose.position.z - pose.target.z,
      );
      assert.ok(Math.abs(dist - 10) < 1e-6, `${preset} dist=${dist}`);
    }
    const iso = presetPose3D("iso", 10);
    assert.ok(iso.position.x > 0 && iso.position.y > iso.target.y && iso.position.z > 0);

    const leftUp = panDeltaFromKeys({ up: true, down: false, left: true, right: false }, 0.5, 100);
    const upOnly = panDeltaFromKeys({ up: true, down: false, left: false, right: false }, 0.5, 100);
    assert.ok(leftUp.dx > 0 && leftUp.dy > 0);
    assert.ok(Math.abs(Math.hypot(leftUp.dx, leftUp.dy) - 50) < 1e-9);
    assert.deepEqual(upOnly, { dx: 0, dy: 50 });
    assert.deepEqual(panDeltaFromKeys({ up: true, down: true, left: true, right: true }, 0.5, 100), {
      dx: 0,
      dy: 0,
    });
  });
});

describe("Phase 14 scale bar", () => {
  it("formats micrometres and millimetres and picks 1-2-5 steps inside pixel window", () => {
    assert.equal(formatUm(2), "2.0 мкм");
    assert.equal(formatUm(250), "250 мкм");
    assert.equal(formatUm(1000), "1 мм");
    assert.equal(formatUm(2500), "2.5 мм");
    assert.equal(niceScaleBar(0), null);
    assert.equal(niceScaleBar(Number.NaN), null);

    for (const umPerPx of [0.15, 0.5, 1.8, 4.5, 18]) {
      const bar = niceScaleBar(umPerPx);
      assert.ok(bar !== null);
      assert.ok(bar.px >= 44 && bar.px <= 140, `bar.px=${bar.px} for umPerPx=${umPerPx}`);
    }
  });
});

describe("Phase 14 event feed & droplet size helpers", () => {
  it("classifies, groups consecutive journal entries, and respects filters", () => {
    assert.equal(classifyEventText("Конъюгация: A → B, ген «Фото»"), "genetics");
    assert.equal(classifyEventText("Дождь. Снаружи пришла вода"), "environment");
    assert.equal(classifyJournalType("pipette"), "lab");
    assert.match(formatJournalEntry({ time: 10, type: "birth", detail: "деление" }), /Размножение/);

    const feed = buildEventFeed(
      [
        { id: 1, text: "Снаружи: весна, ясно" },
        { id: 2, text: "Новый вид: Род-2, пастух" },
      ],
      [
        { time: 10, type: "birth", detail: "деление" },
        { time: 11.5, type: "birth", detail: "деление" },
        { time: 12.2, type: "birth", detail: "деление" },
        { time: 20, type: "pipette", detail: "phosphate" },
      ],
      { mode: "journal" },
    );
    assert.equal(feed.length, 2);
    assert.equal(feed[0]?.category, "lab");
    assert.equal(feed[1]?.count, 3);
    assert.match(feed[1]!.text, /×3$/);

    const chr = buildEventFeed(
      [
        { id: 1, text: "Снаружи: весна, ясно" },
        { id: 2, text: "Новый вид: Род-2, пастух" },
      ],
      [],
      { mode: "chronicle", category: "genetics" },
    );
    assert.equal(chr.length, 1);
    assert.equal(chr[0]?.text, "Новый вид: Род-2, пастух");
  });

  it("readWorldEventFeed keeps capture, snapshot and rng strictly untouched", () => {
    const a = new World(7);
    a.sow(PRESETS.grazer, 460, 480);
    a.addSubstance("phosphate", 0.05, 500, 500);

    const b = new World(7);
    b.sow(PRESETS.grazer, 460, 480);
    b.addSubstance("phosphate", 0.05, 500, 500);

    for (let i = 0; i < 120; i++) {
      a.step(1 / 30);
      b.step(1 / 30);
      readWorldEventFeed(a, { mode: "chronicle", category: "all" });
      readWorldEventFeed(a, { mode: "journal", category: "ecology" });
    }
    assert.deepEqual(digest(a), digest(b));
  });

  it("maps droplet volumes cleanly between µL, radiusScale, presets, and geometry", () => {
    const { minUl, maxUl } = dropletVolumeBoundsUl();
    assert.ok(minUl > 0.15 && minUl < 0.3);
    assert.ok(maxUl > 15 && maxUl < 20);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const ul = sliderToVolumeUl(t, minUl, maxUl);
      assert.ok(Math.abs(volumeUlToSlider(ul, minUl, maxUl) - t) < 1e-9);
    }
    assert.ok(Math.abs(radiusScaleForVolumeUl(0.588) - 1) < 0.01);
    assert.equal(nearestDropletPresetId(DROPLET_SIZE_PRESETS[2]!.volumeUl), "medium");
    assert.equal(nearestDropletPresetId(3.0), null);

    const w = new World(3);
    const info = describeDropletGeometry(w.droplet);
    assert.ok(info.diameterUm > 1000 && info.heightUm > 400 && Math.abs(info.contactAngleDeg - 68) < 1e-6);
  });

  it("readCellDetails returns null for missing ids and full 3-tab readout for living cells", () => {
    const w = new World(5);
    assert.equal(readCellDetails(w, null), null);
    assert.equal(readCellDetails(w, -1), null);
    assert.equal(readCellDetails(w, 999999), null);

    for (let i = 0; i < 30; i++) w.step(1 / 30);
    const cell = w.orgs[0];
    assert.ok(cell, "expected living organism");
    const d = readCellDetails(w, cell.id);
    assert.ok(d, "expected details for live organism");

    assert.equal(d.id, cell.id);
    assert.ok(d.domainLabel.length > 0 && d.roleLabel.length > 0);
    assert.ok(d.physioLabel.length > 0 && d.zoneLabel.length > 0 && d.reproModeLabel.length > 0);
    assert.ok(Number.isFinite(d.radiusUm) && d.radiusUm > 0);
    assert.ok(Number.isFinite(d.biomassPg) && d.biomassPg > 0);
    assert.ok(Number.isFinite(d.expectedLifespanS) && d.expectedLifespanS >= 20);
    assert.equal(d.matureFraction, MATURE_FRACTION);
    assert.equal(d.divisionGates.length, 6);
    assert.deepEqual(
      d.divisionGates.map((g) => g.id),
      ["state", "age", "energy", "maturity", "reserve", "space"],
    );
    assert.equal(d.loci.length, 23);
    assert.ok(d.activeLociCount >= 1 && d.activeLociCount <= 23);
    assert.ok(d.loci.every((l) => l.label.length > 0 && l.groupLabel.length > 0));
    assert.equal(d.medium.glucose, null);
    assert.equal(d.medium.antibiotic, null);
    assert.equal(d.medium.copper, null);
  });

  it("readCellDetails surfaces immature A018 gate and dosed lazy fields without allocating untouched ones", () => {
    const w = new World(9);
    const parent = w.orgs[0];
    assert.ok(parent);
    w.selectedId = parent.id;
    w.splitSelected();
    const daughter = w.orgs[w.orgs.length - 1];
    assert.ok(daughter && daughter.id !== parent.id, "expected newly split daughter");

    w.addSubstanceUniform("glucose", 0.12);
    const d = readCellDetails(w, daughter.id);
    assert.ok(d);
    assert.equal(d.structuralMature, false);
    const maturityGate = d.divisionGates.find((g) => g.id === "maturity");
    assert.ok(maturityGate);
    assert.equal(maturityGate.met, false);
    assert.equal(d.readyToDivide, false);
    assert.ok(d.medium.glucose !== null && d.medium.glucose > 0);
    assert.equal(d.medium.antibiotic, null);
    assert.equal(d.medium.copper, null);
    assert.equal(w.chemicals.anyField("antibiotic"), undefined);
    assert.equal(w.chemicals.anyField("copper"), undefined);
  });

  it("builds accurate 2D cursor previews for pipette spread/uniform, seed, cross, and brush tools", () => {
    assert.equal(
      buildCursorPreview2D({
        tool: "watch",
        x: 500,
        y: 500,
        footprintRadiusWorld: 240,
        membraneRadius0: 240,
        pipetteId: "phosphate",
        pipetteDoseIndex: 1,
        pipetteMode: "spread",
        presetLabel: "Водоросль",
        presetGene: { size: 0.4, hue: 110 },
        mate: null,
      }),
      null,
    );

    const spread = buildCursorPreview2D({
      tool: "pipette",
      x: 510,
      y: 490,
      footprintRadiusWorld: 240,
      membraneRadius0: 240,
      pipetteId: "glucose",
      pipetteDoseIndex: 2,
      pipetteMode: "spread",
      presetLabel: "Водоросль",
      presetGene: { size: 0.4, hue: 110 },
      mate: null,
    });
    assert.ok(spread && spread.kind === "pipette" && spread.mode === "spread");
    assert.equal(spread.radius, pipetteDispersionRadiusWorld(240));
    assert.match(spread.label ?? "", /C₆H₁₂O₆/);
    assert.match(spread.sublabel ?? "", /точечно/i);

    const uniform = buildCursorPreview2D({
      tool: "pipette",
      x: 510,
      y: 490,
      footprintRadiusWorld: 240,
      membraneRadius0: 255,
      pipetteId: "antibiotic",
      pipetteDoseIndex: 0,
      pipetteMode: "uniform",
      presetLabel: "Водоросль",
      presetGene: { size: 0.4, hue: 110 },
      mate: null,
    });
    assert.ok(uniform && uniform.kind === "pipette" && uniform.mode === "uniform");
    assert.equal(uniform.uniformRadius, 255);
    assert.match(uniform.sublabel ?? "", /uniform/i);

    const seed = buildCursorPreview2D({
      tool: "seed",
      x: 450,
      y: 470,
      footprintRadiusWorld: 240,
      membraneRadius0: 240,
      pipetteId: "phosphate",
      pipetteDoseIndex: 1,
      pipetteMode: "spread",
      presetLabel: "Медуза",
      presetGene: { size: 0.6, hue: 145 },
      mate: null,
    });
    assert.ok(seed && seed.kind === "seed" && seed.hue === 145 && seed.radius >= 14);
    assert.equal(seed.label, "Медуза");

    const crossLinked = buildCursorPreview2D({
      tool: "cross",
      x: 560,
      y: 520,
      footprintRadiusWorld: 240,
      membraneRadius0: 240,
      pipetteId: "phosphate",
      pipetteDoseIndex: 1,
      pipetteMode: "spread",
      presetLabel: "Водоросль",
      presetGene: { size: 0.4, hue: 110 },
      mate: { x: 480, y: 495, name: "Хлорелла" },
    });
    assert.ok(crossLinked && crossLinked.kind === "cross");
    assert.equal(crossLinked.fromX, 480);
    assert.equal(crossLinked.fromY, 495);
    assert.match(crossLinked.sublabel ?? "", /Хлорелла/);

    const toxin = buildCursorPreview2D({
      tool: "toxin",
      x: 500,
      y: 500,
      footprintRadiusWorld: 240,
      membraneRadius0: 240,
      pipetteId: "phosphate",
      pipetteDoseIndex: 1,
      pipetteMode: "spread",
      presetLabel: "Водоросль",
      presetGene: { size: 0.4, hue: 110 },
      mate: null,
    });
    assert.ok(toxin && toxin.kind === "brush" && toxin.radius === 78);
  });

  it("resolves Escape priority chain cleanly and ships complete shortcut reference", () => {
    assert.equal(
      resolveEscapeAction({
        shortcutsOpen: true,
        activeDrawer: "env",
        microscopeOn: true,
        tool: "pipette",
        hasMate: true,
        hasSelection: true,
      }),
      "close-shortcuts",
    );
    assert.equal(
      resolveEscapeAction({
        shortcutsOpen: false,
        activeDrawer: "events",
        microscopeOn: true,
        tool: "pipette",
        hasMate: true,
        hasSelection: true,
      }),
      "close-drawer",
    );
    assert.equal(
      resolveEscapeAction({
        shortcutsOpen: false,
        activeDrawer: null,
        microscopeOn: true,
        tool: "pipette",
        hasMate: false,
        hasSelection: true,
      }),
      "exit-microscope",
    );
    assert.equal(
      resolveEscapeAction({
        shortcutsOpen: false,
        activeDrawer: null,
        microscopeOn: false,
        tool: "cross",
        hasMate: true,
        hasSelection: true,
      }),
      "reset-tool",
    );
    assert.equal(
      resolveEscapeAction({
        shortcutsOpen: false,
        activeDrawer: null,
        microscopeOn: false,
        tool: "watch",
        hasMate: false,
        hasSelection: true,
      }),
      "clear-selection",
    );
    assert.equal(
      resolveEscapeAction({
        shortcutsOpen: false,
        activeDrawer: null,
        microscopeOn: false,
        tool: "watch",
        hasMate: false,
        hasSelection: false,
      }),
      "none",
    );

    assert.equal(SHORTCUT_GROUPS.length, 3);
    const allKeys = SHORTCUT_GROUPS.flatMap((g) => g.items.map((item) => item.keys));
    assert.ok(allKeys.some((k) => k.includes("M")));
    assert.ok(allKeys.some((k) => k.includes("?")));
    assert.ok(allKeys.some((k) => k.includes("Esc")));
  });
});

describe("Phase 14 Step 5 UI throttling and deduplication", () => {
  it("keeps polling and continuous gesture gates inside 4-6 Hz bounds over 60 FPS input bursts", () => {
    assert.ok(UI_POLL_MS >= 167 && UI_POLL_MS <= 250, `UI_POLL_MS=${UI_POLL_MS}`);
    assert.ok(
      UI_INTERACTION_MIN_MS >= 160 && UI_INTERACTION_MIN_MS <= 250,
      `UI_INTERACTION_MIN_MS=${UI_INTERACTION_MIN_MS}`,
    );

    const gate = createThrottleGate(UI_INTERACTION_MIN_MS);
    let fires = 0;
    for (let f = 0; f < 60; f++) {
      const nowMs = f * (1000 / 60);
      if (gate.shouldRun(nowMs, false)) fires++;
    }
    assert.ok(fires >= 4 && fires <= 6, `expected 4..6 updates over 1s 60 FPS burst, got ${fires}`);

    // Forced discrete action updates immediately and resets window via mark()
    assert.equal(gate.shouldRun(990, true), true);
    assert.equal(gate.shouldRun(1010, false), false);
    gate.mark(1050);
    assert.equal(gate.shouldRun(1100, false), false);
    assert.equal(gate.shouldRun(1050 + UI_INTERACTION_MIN_MS, false), true);
    gate.reset();
    assert.equal(gate.shouldRun(1060, false), true);
  });

  it("deduplicates unchanged camera HUD snapshots", () => {
    const base = { zoom: 4.0, follow: false, umPerPixel: 0.75 };
    assert.equal(
      cameraHudEqual(base, { zoom: 4.005, follow: false, umPerPixel: 0.755 }),
      true,
    );
    assert.equal(
      cameraHudEqual(base, { zoom: 4.02, follow: false, umPerPixel: 0.75 }),
      false,
    );
    assert.equal(
      cameraHudEqual(base, { zoom: 4.0, follow: true, umPerPixel: 0.75 }),
      false,
    );
    assert.equal(
      cameraHudEqual(base, { zoom: 4.0, follow: false, umPerPixel: 0.77 }),
      false,
    );
  });

  it("deduplicates identical event feeds across polling ticks", () => {
    const a = [
      {
        key: "ev-1",
        source: "chronicle" as const,
        category: "ecology" as const,
        text: "Деление клетки",
        time: null,
        day: null,
        count: 1,
      },
      {
        key: "jr-0",
        source: "journal" as const,
        category: "lab" as const,
        text: "Пипетка: PO₄³⁻ ×2",
        time: 12.5,
        day: 1,
        count: 2,
      },
    ];
    const same = a.map((item) => ({ ...item }));
    assert.equal(eventFeedEqual(a, same), true);

    const changedCount = [{ ...a[0]! }, { ...a[1]!, count: 3, text: "Пипетка: PO₄³⁻ ×3" }];
    assert.equal(eventFeedEqual(a, changedCount), false);
    assert.equal(eventFeedEqual(a, [a[0]!]), false);
  });
});

