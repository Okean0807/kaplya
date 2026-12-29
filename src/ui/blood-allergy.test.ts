/** Stage B3 in the interface: pollen and the antihistamine in the dock, the mast cell, the chronicle, the drawings and the words. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DE } from "../i18n/dict/de.ts";
import { EN } from "../i18n/dict/en.ts";
import { HIS } from "../sim/blood/allergy.ts";
import { countForm } from "../sim/blood/blood.ts";
import { DISEASE_IDS } from "../sim/blood/clinic.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { BLOOD_FORMS } from "../sim/world/species22.ts";
import { World } from "../sim/world.ts";
import { ATLAS } from "./atlas.ts";
import { startBlood } from "./blood.ts";
import { Chronicle, EVENT_TEXT, readWatch } from "./blood-chronicle.ts";
import { bloodSprites, MAX_BLOOD_SPRITES } from "./blood-fx.ts";
import { BLOOD_NAME, BLOOD_NOTE, bloodRows, readBloodLook } from "./blood-look.ts";
import { ALLERGEN, clinicEntry, DISEASES, DRUGS } from "./clinic-tools.ts";
import type { Sprite } from "./drop-fx.ts";
import { actWithTool, threatOf, toolHint } from "./easy-tools.ts";
import { liveKindOf } from "./live-body.ts";
import { kindOf } from "./xray-kind.ts";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const healthy = (seed = 7) => {
  const w = new World(seed);
  startBlood(w, "healthy");
  return w;
};
const run = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 30); i++) w.step(1 / 30);
};
const pollen = (w: World) => actWithTool(w, { kind: "clinic", id: "pollen" }, { x: CX, y: CY }, false);

describe("the tools of allergy", () => {
  it("puts pollen on the shelf of the threats without making it an illness of the duty doctor", () => {
    assert.equal(DISEASE_IDS.length, 8);
    assert.equal(DISEASES.length, 8);
    assert.deepEqual(ALLERGEN.map((e) => e.id), ["pollen"]);
    assert.equal(threatOf({ kind: "clinic", id: "pollen" }), null);
    assert.match(source("../components/easy/easy-dock.tsx"), /\.\.\.VESSEL, \.\.\.ALLERGEN\]/);
    assert.equal(clinicEntry("pollen").name, "Пыльца");
  });

  it("puts the antihistamine among the drugs", () => {
    assert.ok(DRUGS.some((d) => d.id === "antihistamine"));
    assert.equal(clinicEntry("antihistamine").name, "Антигистаминное");
    assert.match(toolHint({ kind: "clinic", id: "antihistamine" }, true).hint, /защита от инфекций/);
  });

  it("sprinkles pollen into the blood drop and the dock does not block the touch", () => {
    const w = healthy();
    assert.equal(countForm(w, "mast"), 0);
    assert.equal(pollen(w), true);
    assert.equal(countForm(w, "mast"), HIS.mast);
    assert.ok(w.blood!.allergy!.pollen.length > 0);
    assert.match(source("../components/droplet-app.tsx"), /Пыльцы в капле уже достаточно/);
  });

  it("knows no drug names and no doses", () => {
    for (const e of [...ALLERGEN, clinicEntry("antihistamine")]) assert.ok(!/\d|мг|таблет|супрастин|лоратад|цетиризин|адреналин/i.test(`${e.name} ${e.habit} ${e.hint}`), e.name);
  });
});

describe("the mast cell in the cards", () => {
  it("has a name, a note, a live portrait and a 3D body of its own", () => {
    assert.ok(BLOOD_FORMS.includes("mast"));
    assert.equal(BLOOD_NAME.mast[0], "Тучная клетка");
    assert.match(BLOOD_NOTE.mast[0], /Форма условная/);
    const w = healthy();
    pollen(w);
    const cell = w.orgs.find((o) => o.form === "mast")!;
    assert.equal(liveKindOf(cell), "mast");
    assert.equal(kindOf({ domain: "eukaryote", role: "graze", traits: [], form: "mast" }), "neutrophil");
    assert.ok(ATLAS.some((e) => e.id === "blood-mast" && e.model?.type === "cell" && e.model.form === "mast"));
  });

  it("tells whether the granules are full or empty", () => {
    const w = healthy();
    pollen(w);
    const id = w.orgs.find((o) => o.form === "mast")!.id;
    const full = bloodRows(readBloodLook(w, id)!, false).find((r) => r.id === "granules")!;
    assert.equal(full.value, "полные");
    run(w, 5);
    const burst = w.orgs.filter((o) => o.form === "mast").map((o) => bloodRows(readBloodLook(w, o.id)!, false).find((r) => r.id === "granules")!);
    assert.ok(burst.some((r) => r.value === "опустели" && r.bad));
  });

  it("reads the world only", () => {
    const w = healthy();
    pollen(w);
    run(w, 3);
    const before = w.rng.state;
    const snap = JSON.stringify(w.blood!.allergy!.books);
    for (const o of w.orgs) readBloodLook(w, o.id);
    readWatch(w);
    bloodSprites(w, 1000, []);
    assert.equal(w.rng.state, before);
    assert.equal(JSON.stringify(w.blood!.allergy!.books), snap);
  });
});

describe("the chronicle of stage B3", () => {
  it("tells the burst and the end of it, and names no pollen and no histamine when the diagnosis is hidden", () => {
    const w = healthy();
    const book = new Chronicle();
    book.feed(readWatch(w), 0);
    pollen(w);
    run(w, 4);
    assert.equal(book.feed(readWatch(w), 5000), "histamine");
    const told: string[] = [];
    for (let t = 1; t < 14; t++) {
      run(w, 5);
      const line = book.feed(readWatch(w), 5000 + t * 5000);
      if (line) told.push(line);
    }
    assert.ok(told.includes("calmed"), told.join());
    for (const id of ["histamine", "calmed"] as const) assert.ok(!/пыльц|аллерг|гистамин|тучн|мастоц/i.test(EVENT_TEXT[id].hidden), id);
    assert.ok(EVENT_TEXT.histamine.open.length <= 34);
  });

  it("does not add the allergy to the blind cases of the duty doctor", () => {
    assert.ok(!/pollen|allergy|ALLERGY/.test(source("./duty-case.ts")));
  });
});

describe("the drawings and the words", () => {
  it("draws the grains of pollen and a soft haze of histamine", () => {
    const w = healthy();
    pollen(w);
    let out: Sprite[] = [];
    bloodSprites(w, 0, out);
    assert.ok(out.some((s) => s.shape === "grain" && s.tone[0] === 255 && s.tone[1] === 218), "the grains");
    run(w, 2);
    out = [];
    bloodSprites(w, 0, out);
    assert.ok(out.some((s) => s.shape === "cloud" && s.tone[0] === 255 && s.tone[1] === 176), "the haze");
    assert.ok(out.length <= MAX_BLOOD_SPRITES);
  });

  it("draws the mast cell with soft skin and no dark outline, and keeps still for reduced motion", () => {
    assert.ok(!/strokeStyle = "(#000|black|rgba\(0, 0, 0)/.test(source("../sim/render.ts").slice(source("../sim/render.ts").indexOf('form === "mast"'))));
    assert.ok(!/Math\.random/.test(source("./blood-fx.ts")));
  });

  it("has every new line in English and German, capital first, with no Cyrillic and no colon in a hint", () => {
    const hints = [...ALLERGEN.map((e) => e.hint), clinicEntry("antihistamine").hint];
    const words = [
      ...ALLERGEN.flatMap((e) => [e.name, e.habit, e.hint]),
      ...["name", "habit", "hint"].map((k) => clinicEntry("antihistamine")[k as "name"]),
      "Пыльцы в капле уже достаточно",
      ...BLOOD_NAME.mast,
      ...BLOOD_NOTE.mast,
      "Зёрна с гистамином",
      "Гранулы",
      "полные",
      "заполнены",
      "опустели",
      "дегранулирована",
      "Только что выбросила гистамин",
      "Спит, вся в зёрнах",
      ...ATLAS.filter((e) => e.id === "blood-mast").flatMap((e) => [...e.text]),
      ...(["histamine", "calmed"] as const).flatMap((id) => [EVENT_TEXT[id].open, EVENT_TEXT[id].hidden]),
    ];
    for (const dict of [EN, DE] as readonly Readonly<Record<string, string>>[])
      for (const w of words) {
        assert.ok(dict[w], w);
        assert.ok(!/[а-яё]/i.test(dict[w]!), w);
      }
    for (const hint of hints) {
      assert.ok(!hint.includes(": "), hint);
      assert.ok(/^[А-ЯЁ]/.test(hint), hint);
      for (const dict of [EN, DE] as readonly Readonly<Record<string, string>>[]) {
        assert.ok(!dict[hint]!.includes(": "), hint);
        assert.ok(/^\p{Lu}/u.test(dict[hint]!), hint);
      }
    }
  });
});
