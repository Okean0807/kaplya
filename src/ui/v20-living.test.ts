import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import { fnv1a } from "../sim/lab/hash.ts";
import { PIPETTE_MAX_MEAN, substanceOf } from "../sim/chemistry/substances.ts";
import { CX, CY, World } from "../sim/world.ts";
import { speciesByName } from "../sim/world/species21.ts";
import { capHeightAt } from "../view3d/dose-preview.ts";
import {
  AUTO_BOOKMARK_GAP,
  MAX_AUTO_BOOKMARKS,
  MAX_MANUAL_BOOKMARKS,
  addBookmark,
  autoBookmarkDue,
  loadBookmarks,
  saveBookmarks,
  type Bookmark,
} from "./bookmarks.ts";
import { LENSES, nextLensView } from "./lenses.ts";
import { detectMoments, type MomentSource } from "./moments.ts";
import {
  COCKTAILS,
  REAGENTS,
  REAGENT_TABS,
  applyCocktail,
  applyReagent,
  clampDose,
  deliveriesOf,
  doseChips,
  doseRange,
  edtaForCopper,
  formatDose,
  reagentById,
  reagentTone,
  reagentsOf,
} from "./reagents.ts";
import { ExposureLog, readRecords } from "./records.ts";
import { CUES, CUE_GAP_MS, TONE_GAP_MS, cueDue, loadSoundOn, saveSoundOn, tonesDue, waterNoise } from "./sound.ts";
import { buildCursorPreview2D } from "./tool-preview.ts";

const hash = (w: World) => fnv1a(JSON.stringify(w.capture()));
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step(0.1);
};
const at = { x: CX, y: CY };

describe("reagent rack", () => {
  it("has the four groups with every requested reagent", () => {
    assert.deepEqual(REAGENT_TABS.map((t) => t.label), ["Питание", "Газы и pH", "Стресс и защита", "Биология"]);
    const ids = (tab: "food" | "gases" | "stress" | "biology") => reagentsOf(tab).map((r) => r.id);
    assert.deepEqual(ids("food"), ["glucose", "doc", "ammonium", "nitrate", "phosphate"]);
    assert.deepEqual(ids("gases"), ["oxygen", "carbonDioxide", "acid", "base", "bicarbonate"]);
    assert.deepEqual(ids("stress"), ["antibiotic", "copper", "peroxide", "chelator", "hardness", "dissolvedSolids"]);
    assert.deepEqual(ids("biology"), ["phage", "cells-algae", "cells-school", "cells-hunter", "cells-scavenger", "cells-cleaner", "cells-halo", "cells-spore"]);
    assert.equal(new Set(REAGENTS.map((r) => r.id)).size, REAGENTS.length);
  });

  it("describes each one and keeps doses ordered and inside the slider", () => {
    for (const r of REAGENTS) {
      assert.ok(r.formula.length > 0 && r.role.length > 20 && r.role.length < 110, r.id);
      if (r.kind.type === "substance") assert.equal(substanceOf(r.kind.substance)?.pipette, true, r.id);
      if (r.kind.type === "cells") assert.ok(speciesByName(r.kind.preset), r.id);
      assert.match(reagentTone(r), /^(rgb|hsl)\(\d+, \d+%?, \d+%?\)$/);
      for (const mode of deliveriesOf(r)) {
        const chips = doseChips(r, mode);
        assert.ok(chips[0] < chips[1] && chips[1] < chips[2], `${r.id} ${mode}`);
        for (const d of chips) assert.equal(clampDose(r, mode, d), d);
        if (mode === "spread" && r.kind.type === "substance") assert.equal(doseRange(r, mode).max, PIPETTE_MAX_MEAN);
        assert.equal(clampDose(r, mode, Number.NaN), chips[1]);
      }
    }
  });

  it("shows molar units only where the model defines them", () => {
    assert.match(formatDose(reagentById("glucose")!, 0.1), /36 мкМ/);
    assert.match(formatDose(reagentById("acid")!, 0.3), /109 мкэкв\/л/);
    assert.match(formatDose(reagentById("antibiotic")!, 0.05), /1,0 × IC50/);
    assert.doesNotMatch(formatDose(reagentById("dissolvedSolids")!, 0.1), /мкМ/);
    assert.match(formatDose(reagentById("cells-algae")!, 8), /8 кл\./);
  });

  it("gives every reagent by every delivery, books stay closed", () => {
    for (const r of REAGENTS) {
      for (const mode of deliveriesOf(r)) {
        const w = new World(5);
        w.setMode("laboratory");
        w.markBooks();
        const dose = doseChips(r, mode)[0];
        const got = applyReagent(w, r, dose, mode, at);
        assert.ok(got > 0, `${r.id} ${mode}`);
        if (r.kind.type === "substance") assert.ok(Math.abs(got - dose) < 1e-9, `${r.id} ${mode}: ${got} of ${dose}`);
        const books = w.conservation();
        for (const k of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(books[k].residual) < 1e-9, `${r.id} ${mode} ${k}`);
      }
    }
  });

  it("does nothing outside the drop, and is reproducible", () => {
    const far = { x: -500, y: -500 };
    for (const r of REAGENTS) {
      const w = new World(5);
      const before = hash(w);
      for (const mode of deliveriesOf(r)) if (mode !== "uniform") assert.equal(applyReagent(w, r, 1, mode, far), 0, r.id);
      assert.equal(hash(w), before, r.id);
    }
    const [a, b] = [new World(6), new World(6)];
    for (const w of [a, b]) {
      for (const c of COCKTAILS) applyCocktail(w, c);
      run(w, 30);
    }
    assert.equal(hash(a), hash(b));
  });

  it("cells dosed on the surface start near the surface", () => {
    const heights = (mode: "uniform" | "surface") => {
      const w = new World(5);
      const old = new Set(w.orgs.map((o) => o.id));
      applyReagent(w, reagentById("cells-algae")!, 8, mode, at);
      const z = w.orgs.filter((o) => !old.has(o.id)).map((o) => o.z);
      return z.reduce((s, x) => s + x, 0) / z.length;
    };
    assert.ok(heights("surface") > heights("uniform") * 1.2);
  });

  it("cocktails: five named ones, all parts accepted, EDTA measured by the copper present", () => {
    assert.deepEqual(COCKTAILS.map((c) => c.label), ["Питательный бульон", "Кислотный дождь", "Спасение от меди (EDTA)", "Фаговая атака", "Цветение водорослей"]);
    for (const c of COCKTAILS) {
      const w = new World(5);
      assert.equal(applyCocktail(w, c).length, c.steps(w).length, c.id);
    }
    const w = new World(5);
    w.addSubstanceUniform("copper", 0.2 * w.geometry.volumeUl);
    assert.ok(Math.abs(edtaForCopper(w) - 0.24) < 1e-9);
    applyCocktail(w, COCKTAILS.find((c) => c.id === "edta-rescue")!);
    run(w, 60);
    assert.ok(w.chemicals.lazy!.fields.copper!.mean() < 0.005);
  });

  it("acid rain breaks the buffer and lowers pH below 5", () => {
    const w = new World(5);
    applyCocktail(w, COCKTAILS.find((c) => c.id === "acid-rain")!);
    run(w, 300);
    assert.ok(w.chemicals.pHMean() < 5, `${w.chemicals.pHMean()}`);
  });
});

describe("dosing preview", () => {
  const base = {
    tool: "pipette",
    x: CX,
    y: CY,
    footprintRadiusWorld: 240,
    membraneRadius0: 250,
    pipetteId: "glucose" as const,
    pipetteDoseIndex: 1,
    presetLabel: "Водоросль",
    presetGene: { size: 0.4, hue: 110 },
    mate: null,
  };

  it("takes colour and dose from the rack and knows the surface mode", () => {
    const reagent = { label: "ЭДТА", dose: "+0.20", tone: "rgb(1, 2, 3)", cells: false };
    const p = buildCursorPreview2D({ ...base, pipetteMode: "surface", reagent });
    assert.equal(p?.mode, "surface");
    assert.equal(p?.uniformRadius, 250);
    assert.equal(p?.tone, "rgb(1, 2, 3)");
    assert.equal(p?.label, "ЭДТА +0.20");
    const cells = buildCursorPreview2D({ ...base, pipetteMode: "spread", reagent: { ...reagent, cells: true } });
    const drug = buildCursorPreview2D({ ...base, pipetteMode: "spread", reagent });
    assert.ok(cells!.radius > drug!.radius);
  });

  it("finds the free surface above a point", () => {
    const cap = { R: 100, c: 0, a: 100 };
    assert.equal(capHeightAt(cap, 0, 0), 100);
    assert.equal(capHeightAt(cap, 60, 80), 0);
    assert.ok(Math.abs(capHeightAt(cap, 60, 0) - 80) < 1e-9);
  });
});

describe("lenses", () => {
  it("cover the requested layers and always lead back to off", () => {
    assert.deepEqual(LENSES.flatMap((l) => [...l.views]), ["ph", "oxygen", "copper", "peroxide", "antibiotic", "eps", "flow"]);
    for (const l of LENSES) {
      let view: string | null = null;
      for (const expected of l.views) assert.equal((view = nextLensView(l, view)), expected);
      assert.equal(nextLensView(l, view), null);
    }
  });
});

describe("moments", () => {
  const src = (p: Partial<MomentSource>): MomentSource => ({ time: 0, living: 50, pH: 7.6, volumeUl: 1, journal: [], events: [], ...p });

  it("counts new divisions and lyses once", () => {
    let { state } = detectMoments(null, src({ time: 1 }));
    const seen = src({
      time: 2,
      journal: [{ time: 0.5, type: "birth", detail: "" }, { time: 1.5, type: "birth", detail: "" }, { time: 1.8, type: "birth", detail: "" }],
      events: [{ id: 4, text: "Фаг разорвал клетку" }],
    });
    const first = detectMoments(state, seen);
    assert.deepEqual(first.moments, [{ kind: "division", count: 2 }, { kind: "lysis", count: 1 }]);
    state = first.state;
    assert.deepEqual(detectMoments(state, { ...seen, time: 2.1 }).moments, []);
  });

  it("finds a pH jump, drying and a bloom, and ignores slow drift", () => {
    const { state } = detectMoments(null, src({}));
    const kinds = (p: Partial<MomentSource>) => detectMoments(state, src({ time: 3, ...p })).moments.map((m) => m.kind);
    assert.deepEqual(kinds({ pH: 6.9 }), ["phSpike"]);
    assert.deepEqual(kinds({ volumeUl: 0.8 }), ["drying"]);
    assert.deepEqual(kinds({ living: 90 }), ["bloom"]);
    let slow = state;
    for (let t = 1; t <= 200; t++) {
      const r = detectMoments(slow, src({ time: t, pH: 7.6 - t * 0.01 }));
      assert.deepEqual(r.moments, []);
      slow = r.state;
    }
  });

  it("a jump back in time only takes new references", () => {
    const { state } = detectMoments(null, src({ time: 100, events: [{ id: 9, text: "a" }] }));
    const back = detectMoments(state, src({ time: 10, pH: 5, living: 200 }));
    assert.deepEqual(back.moments, []);
    assert.equal(back.state.pH, 5);
  });
});

describe("bookmarks", () => {
  const item = (time: number, auto: boolean) => ({ label: "x", auto, time, alive: 1, volumeUl: 1, profileId: null, raw: "{}" });

  it("keep their limits per sort, newest first, unique ids", () => {
    let list: Bookmark[] = [];
    for (let i = 0; i < 12; i++) list = addBookmark(list, item(i, i % 2 === 0));
    assert.equal(list.filter((b) => b.auto).length, MAX_AUTO_BOOKMARKS);
    assert.equal(list.filter((b) => !b.auto).length, Math.min(6, MAX_MANUAL_BOOKMARKS));
    assert.equal(list[0]!.time, 11);
    assert.equal(new Set(list.map((b) => b.id)).size, list.length);
    assert.equal(autoBookmarkDue(list, 10 + AUTO_BOOKMARK_GAP), true);
    assert.equal(autoBookmarkDue(list, 11), false);
  });

  it("return to the moment exactly and continue as the original did", () => {
    const a = new World(8);
    applyCocktail(a, COCKTAILS[1]!);
    run(a, 20);
    const [b] = addBookmark([], { ...item(a.time, false), raw: JSON.stringify(a.capture()) });
    run(a, 40);
    const future = hash(a);
    assert.equal(a.applyCapture(b!.raw), true);
    assert.equal(JSON.stringify(a.capture()), b!.raw);
    run(a, 40);
    assert.equal(hash(a), future);
  });

  it("without IndexedDB the store answers calmly", async () => {
    assert.deepEqual(await loadBookmarks(), []);
    assert.equal(await saveBookmarks([]), false);
  });
});

describe("records", () => {
  it("name the oldest line, the fastest divider and the longest survivor under copper", () => {
    const w = new World(11);
    const log = new ExposureLog();
    log.update(w);
    w.addSubstanceUniform("copper", 0.05 * w.geometry.volumeUl);
    for (let i = 0; i < 40; i++) {
      run(w, 5);
      log.update(w);
    }
    const rows = readRecords(w, log);
    const row = (id: string) => rows.find((r) => r.id === id);
    const alive = new Set(w.orgs.filter((o) => !o.dead).map((o) => o.lineage));
    const born = Math.min(...[...alive].map((id) => w.lineages.get(id)!.born));
    assert.match(row("dynasty")!.value, new RegExp(`^${Math.round(w.time - born)} с`));
    assert.ok(row("divider"));
    assert.ok(log.best.copper!.seconds > 15 && log.best.copper!.seconds <= 20.01, `${log.best.copper!.seconds}`);
    assert.equal(row("antibiotic"), undefined);
    for (const r of rows) if (r.cellId != null) assert.equal(w.find(r.cellId)?.dead, false);
    w.time = 0;
    log.update(w);
    assert.equal(log.best.copper, null);
  });
});

describe("sound", () => {
  it("is off by default and remembers the choice", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    assert.equal(loadSoundOn(store), false);
    saveSoundOn(store, true);
    assert.equal(loadSoundOn(store), true);
  });

  it("answers to the hand are short, quiet and do not merge into noise", () => {
    for (const c of Object.values(CUES)) {
      assert.ok(c.seconds <= 0.8 && c.gain <= 0.12);
      assert.ok(c.from > 0 && c.to > 0);
    }
    const last = new Map();
    assert.equal(cueDue("fizz", last, 0), true);
    assert.equal(cueDue("fizz", last, CUE_GAP_MS.fizz - 1), false);
    assert.equal(cueDue("drip", last, 1), true);
    assert.equal(cueDue("fizz", last, CUE_GAP_MS.fizz), true);
  });

  it("limits how often a signal repeats", () => {
    const last = new Map();
    const m = [{ kind: "division" as const, count: 30 }];
    assert.deepEqual(tonesDue(m, last, 0), ["division"]);
    assert.deepEqual(tonesDue(m, last, TONE_GAP_MS.division - 1), []);
    assert.deepEqual(tonesDue(m, last, TONE_GAP_MS.division), ["division"]);
  });

  it("hum is deterministic, bounded and loops without a jump", () => {
    const a = waterNoise(48000);
    assert.deepEqual(a, waterNoise(48000));
    assert.ok(a.every((x) => Math.abs(x) <= 4));
    assert.ok(Math.abs(a[a.length - 1]! - a[0]!) < 0.01);
  });
});

describe("observers are read-only", () => {
  it("records, moments and the preview leave capture and RNG untouched on a poisoned drop", () => {
    const [a, b] = [new World(12), new World(12)];
    for (const w of [a, b]) for (const c of COCKTAILS) applyCocktail(w, c);
    const log = new ExposureLog();
    let state = null;
    for (let i = 0; i < 60; i++) {
      run(a, 2);
      run(b, 2);
      log.update(a);
      readRecords(a, log);
      state = detectMoments(state, { time: a.time, living: a.living(), pH: a.chemicals.pHMean(), volumeUl: a.geometry.volumeUl, journal: a.journal, events: a.events }).state;
      for (const c of COCKTAILS) c.steps(a);
      a.capture();
    }
    assert.equal(hash(a), hash(b));
    assert.equal(a.rng.state, b.rng.state);
  });

  it("no UI source calls the model's RNG, Math.random or allocates lazy fields", () => {
    for (const dir of ["src/ui", "src/components", "src/components/hud", "src/components/drawers", "src/components/microscope", "src/view3d"]) {
      for (const f of readdirSync(dir)) {
        if (!/\.tsx?$/.test(f) || /\.test\.ts$/.test(f)) continue;
        assert.doesNotMatch(readFileSync(`${dir}/${f}`, "utf8"), /simRandom\(|ensureLazy\(|lazy[!?]*\.ensure\(|Math\.random\(/, `${dir}/${f}`);
      }
    }
  });
});
