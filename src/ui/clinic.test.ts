import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { addLymph } from "../sim/blood/adaptive.ts";
import { addBloodCell, countForm, enableBlood } from "../sim/blood/blood.ts";
import { BIOTECH_IDS, DISEASE_IDS, DRUG_IDS, PROCEDURE_IDS, stormOf, WAVE_SECONDS, type ClinicId } from "../sim/blood/clinic.ts";
import { ASSUMPTIONS } from "../sim/validate/registry.ts";
import { BLOOD_FORMS } from "../sim/world/species22.ts";
import { CX, CY, type Organism } from "../sim/world/shared.ts";
import { conservation } from "../sim/world/views.ts";
import { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";
import { bloodSprites, MAX_BLOOD_SPRITES } from "./blood-fx.ts";
import { BIOTECH, CLINIC_SPLASH, clinicEntry, DISEASES, DRUGS, PROCEDURES } from "./clinic-tools.ts";
import { DropFx, type Sprite } from "./drop-fx.ts";
import { actWithTool, cueOf, splashAt, splashOf, toolHint } from "./easy-tools.ts";
import { FX_SHAPES } from "./fx-paint.ts";
import { liveKindOf } from "./live-body.ts";

const DT = 0.1;
const ALL: readonly ClinicId[] = [...DISEASE_IDS, ...DRUG_IDS, ...BIOTECH_IDS, ...PROCEDURE_IDS];
const healthy = (seed = 11) => {
  const w = new World(seed);
  startBlood(w, "healthy");
  return w;
};
/** Plasma with red cells only: nobody but the tool under test acts. */
const plain = (red = 12, seed = 5) => {
  const w = new World(seed);
  enableBlood(w);
  for (let i = 0; i < red; i++) addBloodCell(w, "erythrocyte");
  return w;
};
const run = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) w.step(DT);
  return w;
};
const at = (w: World, id: ClinicId, x = 0, y = 0) => w.treat(id, CX + x, CY + y);
/** The tool over the whole drop. */
const flood = (w: World, id: ClinicId) => {
  at(w, id);
  for (let i = 0; i < 6; i++) at(w, id, Math.cos(i * 1.047) * 130, Math.sin(i * 1.047) * 130);
  for (let i = 0; i < 12; i++) at(w, id, Math.cos(i * 0.524) * 265, Math.sin(i * 0.524) * 265);
};
const forms = (w: World, form: string) => w.orgs.filter((o) => !o.dead && o.form === form);
const clinic = (w: World) => w.blood!.clinic!;

describe("clinic: bacteria swim (A057)", () => {
  it("every bacterium leaves its place with its head forward, and a group spreads over the drop", () => {
    const w = plain(0);
    const germs: Organism[] = [];
    for (let i = 0; i < 10; i++) germs.push(addBloodCell(w, "bacterium", CX + (i - 5) * 14, CY)!);
    const from = germs.map((o) => ({ x: o.x, y: o.y }));
    const path = germs.map(() => 0);
    let ahead = 0;
    let steps = 0;
    for (let s = 0; s < 100; s++) {
      const was = germs.map((o) => ({ x: o.x, y: o.y }));
      w.step(0.05);
      germs.forEach((o, i) => {
        path[i]! += Math.hypot(o.x - was[i]!.x, o.y - was[i]!.y);
        steps++;
        if (Math.cos(Math.atan2(o.vy, o.vx) - o.angle) > 0.5) ahead++;
      });
    }
    const gone = germs.map((o, i) => Math.hypot(o.x - from[i]!.x, o.y - from[i]!.y));
    assert.ok(path.every((d) => d > 120), `way: ${path.map(Math.round)}`);
    assert.ok(gone.reduce((a, b) => a + b, 0) / gone.length > 50, `moved: ${gone.map(Math.round)}`);
    assert.ok(ahead / steps > 0.7, `${ahead / steps}`);
    for (const o of germs) assert.ok(w.contains(o.x, o.y, 0));
  });

  it("sown by hand in healthy blood they swim across the drop", () => {
    const w = healthy();
    at(w, "sepsis", 80, -100);
    const from = new Map(forms(w, "bacterium").map((o) => [o.id, { x: o.x, y: o.y }]));
    run(w, 3);
    const gone = forms(w, "bacterium").flatMap((o) => {
      const a = from.get(o.id);
      return a ? [Math.hypot(o.x - a.x, o.y - a.y)] : [];
    });
    assert.ok(gone.length >= 2 && Math.max(...gone) > 120, `${gone.map(Math.round)}`);
  });

  it("a bacterium without its motor or without strength is slower", () => {
    const way = (change: (o: Organism) => void) => {
      const w = plain(0);
      const o = addBloodCell(w, "bacterium", CX, CY)!;
      change(o);
      let d = 0;
      for (let i = 0; i < 40; i++) {
        const { x, y } = o;
        w.step(0.05);
        d += Math.hypot(o.x - x, o.y - y);
      }
      return d;
    };
    const well = way(() => undefined);
    assert.ok(way((o) => (o.lost = ["flagellum"])) < well * 0.5);
    assert.ok(way((o) => (o.energy = 4)) < well);
  });
});

describe("clinic: the drop and its books", () => {
  it("a drop that no tool has touched has no clinic, also in its save", () => {
    const w = run(healthy(), 2);
    assert.equal(w.blood!.clinic, undefined);
    assert.equal("clinic" in (JSON.parse(JSON.stringify(w.capture())).blood as object), false);
  });

  it("every tool acts in the blood, and none in the water or outside the drop", () => {
    for (const id of ALL) {
      const w = healthy();
      assert.equal(at(w, id), true, id);
      assert.equal(w.treat(id, CX + 5000, CY), false, id);
      assert.equal(w.treat(id, Number.NaN, CY), false, id);
      assert.equal(new World(3).treat(id, CX, CY), false, id);
      run(w, 1);
    }
  });

  it("matter stays in balance through every illness and its cure", () => {
    for (const pair of [["sepsis", "antibiotic", "serum"], ["malaria", "antiparasite", "filter"], ["stormVirus", "steroid", "filter"], ["blasts", "cart", "cooler"], ["candida", "antifungal", "drip"], ["clot", "lytic", "transfusion"], ["autoimmune", "steroid", "macrophage"], ["sepsis", "phage", "platelet"]] as const) {
      const w = healthy();
      w.markBooks();
      at(w, pair[0], 60, 20);
      run(w, 6);
      flood(w, pair[1]);
      at(w, pair[2]);
      run(w, 6);
      const c = conservation(w);
      for (const key of ["carbon", "nitrogen", "phosphorus", "oxygen"] as const) assert.ok(Math.abs(c[key].residual) < 1e-12, `${pair} ${key} ${c[key].residual}`);
    }
  });

  it("a save in the middle of everything continues exactly", () => {
    const w = healthy();
    DISEASE_IDS.forEach((id, i) => at(w, id, Math.cos(i) * 150, Math.sin(i) * 150));
    run(w, 4);
    ["serum", "phage", "cart", "chemo", "lytic", "filter", "vaccine"].forEach((id, i) => at(w, id as ClinicId, Math.cos(i) * 120, Math.sin(i) * 120));
    run(w, 0.5);
    const raw = JSON.stringify(w.capture());
    const twin = new World(1);
    assert.equal(twin.applyCapture(raw), true);
    assert.equal(JSON.stringify(twin.capture()), raw);
    run(w, 4);
    run(twin, 4);
    assert.equal(JSON.stringify(twin.capture()), JSON.stringify(w.capture()));
  });
});

describe("clinic: eight illnesses", () => {
  it("sepsis: bacteria divide, keep the resistance in the family and poison the plasma", () => {
    const w = plain();
    at(w, "sepsis");
    assert.equal(clinic(w).resistant.size, 1);
    run(w, 14);
    assert.ok(countForm(w, "bacterium") >= 10, String(countForm(w, "bacterium")));
    assert.ok(clinic(w).resistant.size >= 2);
    assert.ok(clinic(w).patches.some((p) => p.kind === "toxin"));
  });

  it("malaria: red cells burst together in waves and the young enter new ones", () => {
    const w = plain(20);
    at(w, "malaria");
    assert.equal(w.blood!.disease.parasites.size, 3);
    const deaths = new Set<number>();
    let left = countForm(w, "erythrocyte");
    for (let i = 0; i < 160; i++) {
      w.step(DT);
      const now = countForm(w, "erythrocyte");
      if (now < left) deaths.add(Math.floor((w.time + 1e-6) / WAVE_SECONDS));
      left = now;
    }
    assert.ok(left <= 17 && deaths.size <= 1, `${left} ${[...deaths]}`);
    assert.ok(w.blood!.disease.parasites.size > 3);
  });

  it("the two viruses choose their own hosts, and the storm one raises the alarm", () => {
    for (const [id, host] of [["spyVirus", "helper"], ["stormVirus", "macrophage"]] as const) {
      const w = healthy();
      at(w, id);
      const seen = new Set<string>();
      let storm = 0;
      for (let i = 0; i < 200; i++) {
        w.step(DT);
        for (const cell of w.blood!.adaptive.infected.keys()) seen.add(w.find(cell)?.form ?? "gone");
        storm = Math.max(storm, stormOf(w.blood!));
      }
      seen.delete("gone");
      assert.deepEqual([...seen], [host], id);
      if (id === "stormVirus") assert.ok(storm > 1, String(storm));
    }
  });

  it("blasts multiply, eat the sugar and sour the plasma", () => {
    const w = plain();
    const sugar = w.chemicals.lazy?.fields.glucose?.mean() ?? 0;
    const pH = w.chemicals.pHMean();
    at(w, "blasts");
    run(w, 18);
    assert.ok(w.blood!.leukemia.blasts.size > 12, String(w.blood!.leukemia.blasts.size));
    assert.ok(w.chemicals.lazy!.fields.glucose!.mean() < sugar);
    assert.ok(w.chemicals.pHMean() < pH - 0.004, String(w.chemicals.pHMean() - pH));
  });

  it("the fungus grows as a net on its hyphae in front of the phagocytes", () => {
    const w = healthy();
    at(w, "candida");
    run(w, 24);
    assert.ok(countForm(w, "candida") > 3, String(countForm(w, "candida")));
    assert.ok(clinic(w).threads.filter((t) => t.kind === "hypha").length > 2);
  });

  it("a clot catches red cells and holds them in place", () => {
    const w = healthy();
    at(w, "clot");
    run(w, 10);
    const held = new Set(clinic(w).threads.filter((t) => t.kind === "fibrin").flatMap((t) => [t.a, t.b]));
    const caught = forms(w, "erythrocyte").filter((o) => held.has(o.id));
    assert.ok(caught.length >= 3, String(caught.length));
    for (const o of caught) assert.ok(Math.hypot(o.x - CX, o.y - CY) < 150);
  });

  it("the autoimmune fault turns the guards against the red cells for a time", () => {
    const w = healthy();
    at(w, "autoimmune");
    run(w, 20);
    assert.ok(countForm(w, "erythrocyte") < 32, String(countForm(w, "erythrocyte")));
    assert.equal(clinic(w).rage, 0);
  });
});

describe("clinic: every tool hits its own target only", () => {
  const cure = (disease: ClinicId, tool: ClinicId, count: (w: World) => number, grow = 3, wait = 3) => {
    const w = plain();
    at(w, disease);
    run(w, grow);
    const before = count(w);
    flood(w, tool);
    run(w, wait);
    return { before, after: count(w), red: countForm(w, "erythrocyte") };
  };
  const germs = (w: World) => countForm(w, "bacterium");
  const yeasts = (w: World) => countForm(w, "candida");
  const blasts = (w: World) => w.blood!.leukemia.blasts.size;

  it("the antibiotic kills plain bacteria, but not resistant ones, fungus or blasts", () => {
    const w = plain();
    at(w, "sepsis");
    run(w, 1);
    flood(w, "antibiotic");
    run(w, 3);
    assert.ok(germs(w) >= 1);
    assert.equal(germs(w), clinic(w).resistant.size);
    const fungus = cure("candida", "antibiotic", yeasts);
    assert.ok(fungus.after >= fungus.before);
    const cancer = cure("blasts", "antibiotic", blasts);
    assert.ok(cancer.after >= cancer.before);
  });

  it("the antifungal kills the fungus and breaks its hyphae, but not bacteria", () => {
    assert.equal(cure("candida", "antifungal", yeasts).after, 0);
    const other = cure("sepsis", "antifungal", germs);
    assert.ok(other.after >= other.before);
  });

  it("phages kill resistant bacteria too and spare the blood cells", () => {
    const w = plain();
    at(w, "sepsis");
    run(w, 1);
    at(w, "phage");
    run(w, 14);
    assert.equal(germs(w), 0);
    assert.equal(countForm(w, "erythrocyte"), 12);
  });

  it("the antiviral removes viruses, the antiparasite frees the red cells", () => {
    const w = healthy();
    at(w, "stormVirus");
    flood(w, "antiviral");
    run(w, 4);
    assert.ok(w.blood!.adaptive.particles.length <= 1);
    const m = plain();
    at(m, "malaria");
    flood(m, "antiparasite");
    run(m, 5);
    assert.equal(m.blood!.disease.parasites.size, 0);
    assert.equal(countForm(m, "erythrocyte"), 12, "the red cells live");
  });

  it("the chemotherapy and the CAR-T squad destroy the blasts", () => {
    const chemo = cure("blasts", "chemo", blasts, 3, 5);
    assert.ok(chemo.before > 0 && chemo.after === 0);
    assert.equal(chemo.red, 12);
    const w = healthy();
    at(w, "blasts", 90, 0);
    run(w, 6);
    assert.ok(blasts(w) >= 4);
    at(w, "cart", -90, 0);
    assert.equal(clinic(w).cart.size, 3);
    run(w, 14);
    assert.equal(blasts(w), 0);
    const twin = healthy();
    at(twin, "blasts", 90, 0);
    run(twin, 20);
    assert.ok(blasts(twin) > 8, "without the squad they grow");
  });

  it("the clot falls apart under the thrombolytic and under ultrasound", () => {
    const fibrin = (w: World) => clinic(w).threads.filter((t) => t.kind === "fibrin").length;
    for (const id of ["lytic", "ultrasound"] as const) {
      const w = healthy();
      at(w, "clot");
      run(w, 3);
      assert.ok(fibrin(w) > 8);
      for (let i = 0; i < 6; i++) {
        at(w, id);
        run(w, 0.8);
      }
      assert.ok(fibrin(w) <= 1, `${id} ${fibrin(w)}`);
    }
  });

  it("the steroid ends the cytokine storm and the autoimmune attack; the vaccine only feeds the attack", () => {
    const peak = (help: boolean) => {
      const w = healthy();
      at(w, "stormVirus");
      let storm = 0;
      for (let i = 0; i < 200; i++) {
        w.step(DT);
        storm = Math.max(storm, stormOf(w.blood!));
        if (storm > 1 && help) flood(w, "steroid");
        if (storm > 1 && help) storm = 1;
      }
      return stormOf(w.blood!);
    };
    assert.ok(peak(true) < 0.2 && peak(false) > 1, `${peak(true)} ${peak(false)}`);
    const rage = (id: ClinicId) => {
      const w = healthy();
      at(w, "autoimmune");
      at(w, id);
      return clinic(run(w, 5)).rage;
    };
    assert.equal(rage("steroid"), 0);
    assert.ok(rage("vaccine") > 11);
  });

  it("antibodies cover the enemy and slow it, the vaccine wakes the guards", () => {
    const w = plain();
    at(w, "sepsis");
    at(w, "serum");
    run(w, 0.3);
    assert.ok(clinic(w).tags.size >= 4);
    const v = plain();
    for (let i = 0; i < 6; i++) addLymph(v, "killer");
    at(v, "vaccine");
    run(v, 5);
    assert.ok([...v.blood!.adaptive.lymph.values()].some((s) => s.state === "memory"));
  });

  it("the filter washes out acid and poison, the cooler lowers the fever, the drip revives weak cells", () => {
    const w = plain();
    at(w, "blasts");
    run(w, 16);
    const sour = w.chemicals.pHMean();
    flood(w, "filter");
    run(w, 1);
    assert.ok(w.chemicals.pHMean() > sour);
    const hot = healthy();
    at(hot, "clot");
    clinic(hot).fever = 1;
    at(hot, "cooler");
    run(hot, 1.5);
    assert.ok(clinic(hot).fever < 0.4);
    const weak = plain();
    for (const o of weak.orgs) o.energy = 10;
    const near = forms(weak, "erythrocyte")[0]!;
    const far = forms(weak, "erythrocyte").find((o) => Math.hypot(o.x - near.x, o.y - near.y) > 200)!;
    weak.treat("drip", near.x, near.y);
    run(weak, 1);
    assert.ok(near.energy > 20 && far.energy < 12, `${near.energy} ${far.energy}`);
  });
});

describe("clinic: shelves and pictures", () => {
  const SHELVES = [DISEASES, DRUGS, BIOTECH, PROCEDURES];
  it("every tool of the model stands on a shelf with a name, a hint, a sound and a splash", () => {
    assert.deepEqual(DISEASES.map((e) => e.id), [...DISEASE_IDS]);
    assert.deepEqual(DRUGS.map((e) => e.id), [...DRUG_IDS]);
    assert.deepEqual(BIOTECH.map((e) => e.id), [...BIOTECH_IDS]);
    assert.deepEqual(PROCEDURES.map((e) => e.id), [...PROCEDURE_IDS, "whirl", "laser"]);
    for (const e of SHELVES.flat()) for (const text of [e.name, e.habit, e.hint]) assert.ok(text.length > 2 && !/[A-Za-z]/.test(text), text);
    for (const id of ALL) {
      const tool = { kind: "clinic", id } as const;
      assert.equal(toolHint(tool, true).name, clinicEntry(id).name);
      assert.ok(cueOf(tool) && CLINIC_SPLASH[id]);
      const fx = new DropFx();
      splashAt(fx, splashOf(tool), CX, CY, 0, true);
      assert.ok(fx.busy(10));
      assert.equal(actWithTool(healthy(), tool, { x: CX, y: CY }, true), true, id);
      assert.equal(actWithTool(new World(2), tool, { x: CX, y: CY }, true), false, id);
    }
    assert.match(toolHint({ kind: "toy", id: "whirl" }, true).hint, /кровь/);
  });

  it("the blood dock has five sections and no scenarios; the science panel keeps them", () => {
    const dock = readFileSync(new URL("../components/easy/easy-dock.tsx", import.meta.url), "utf8");
    for (const name of ["Болезни", "Аптечка", "Биотех", "Процедуры", "Заглянуть"]) assert.ok(dock.includes(`"${name}"`), name);
    assert.ok(!dock.includes("Сценарии"));
    assert.match(dock, /не медицинский совет/);
    const app = readFileSync(new URL("../components/droplet-app.tsx", import.meta.url), "utf8");
    const touch = app.slice(app.indexOf("function apply(p:"), app.indexOf("applyRef.current = apply"));
    assert.ok(touch.indexOf('"easy"') < touch.indexOf("world.blood"), "the hand of «Чайник» acts before the ban on water tools");
    assert.match(readFileSync(new URL("../components/drawers/blood-panel.tsx", import.meta.url), "utf8"), /onScenario/);
  });

  it("the picture only reads the world, stays within its limits and knows every shape", () => {
    const w = healthy();
    DISEASE_IDS.forEach((id, i) => at(w, id, Math.cos(i) * 150, Math.sin(i) * 150));
    flood(w, "serum");
    flood(w, "antibiotic");
    for (let i = 0; i < 8; i++) at(w, "phage", i * 10);
    run(w, 1);
    const before = JSON.stringify(w.capture());
    const out: Sprite[] = [];
    bloodSprites(w, 1000, out);
    bloodSprites(w, 1016, out);
    assert.equal(JSON.stringify(w.capture()), before);
    assert.ok(out.length / 2 <= MAX_BLOOD_SPRITES && out.length > 40);
    for (const s of out) assert.ok(FX_SHAPES.includes(s.shape) && Number.isFinite(s.x + s.y + s.size + s.alpha + s.turn));
    for (const shape of ["antibody", "fibrin", "hypha", "phage", "spiky", "worm"] as const) assert.ok(out.some((s) => s.shape === shape), shape);
    for (const form of BLOOD_FORMS) if (form !== "erythrocyte") assert.ok(liveKindOf({ ...w.orgs[0]!, form }), form);
  });

  it("the new assumptions are written down", () => {
    for (const id of ["A057", "A058"]) assert.ok(ASSUMPTIONS.some((a) => a.id === id), id);
  });
});
