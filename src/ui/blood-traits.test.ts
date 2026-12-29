/** Stage B4 in the interface: the traits panel and the presets, the sickle and the plasma cell, the chronicle and the words. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DE } from "../i18n/dict/de.ts";
import { EN } from "../i18n/dict/en.ts";
import { countForm } from "../sim/blood/blood.ts";
import { DISEASE_IDS } from "../sim/blood/clinic.ts";
import { THICK } from "../sim/blood/traits.ts";
import { World } from "../sim/world.ts";
import { ATLAS } from "./atlas.ts";
import { COINFECTIONS, flipTrait, startBlood, traitsOf, TRAITS } from "./blood.ts";
import { Chronicle, EVENT_TEXT, readWatch } from "./blood-chronicle.ts";
import { bloodSprites, MAX_BLOOD_SPRITES } from "./blood-fx.ts";
import { BLOOD_NAME, BLOOD_NOTE, bloodRows, readBloodLook } from "./blood-look.ts";
import type { Sprite } from "./drop-fx.ts";
import { liveKindOf } from "./live-body.ts";
import { kindOf } from "./xray-kind.ts";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const run = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 10); i++) w.step(0.1);
  return w;
};
const drop = (traits: Parameters<typeof startBlood>[2], threats: Parameters<typeof startBlood>[3] = [], seed = 7) => {
  const w = new World(seed);
  startBlood(w, "healthy", traits, threats);
  return w;
};
/** Blasts sour the plasma and the red cells of a carrier bend. */
const bent = () => run(drop({ sickle: true }, ["blasts"]), 60);

describe("the traits of the body", () => {
  it("are all off unless chosen, and stay with the person in the next drop", () => {
    const w = new World(7);
    startBlood(w, "healthy");
    assert.deepEqual(traitsOf(w), {});
    startBlood(w, "healthy", { sickle: true });
    startBlood(w, "malaria");
    assert.deepEqual(traitsOf(w), { sickle: true });
    startBlood(w, "healthy", {});
    assert.deepEqual(traitsOf(w), {});
  });

  it("offers four traits, and a weak and an over-eager defence shut each other out", () => {
    assert.deepEqual(TRAITS.map((t) => t.id), ["sickle", "thick", "weak", "strong"]);
    assert.deepEqual(flipTrait({}, "weak"), { weak: true });
    assert.deepEqual(flipTrait({ weak: true, sickle: true }, "strong"), { strong: true, sickle: true });
    assert.deepEqual(flipTrait({ strong: true }, "weak"), { weak: true });
    assert.deepEqual(flipTrait({ thick: true }, "thick"), {});
  });

  it("brings half the guards with a weak defence", () => {
    const guards = (w: World) => w.orgs.length - countForm(w, "erythrocyte");
    const usual = guards(drop({}));
    assert.ok(Math.abs(guards(drop({ weak: true })) - usual / 2) <= 1);
    assert.equal(countForm(drop({ thick: true }), "plasmocyte"), THICK.cells);
  });

  it("sets down the two threats of a preset at once, with the list of illnesses as it was", () => {
    assert.equal(DISEASE_IDS.length, 8);
    assert.deepEqual(COINFECTIONS.map((c) => c.threats), [["spyVirus", "candida"], ["sepsis", "clot"]]);
    const fungus = drop({}, COINFECTIONS[0]!.threats);
    assert.ok(countForm(fungus, "candida") > 0 && fungus.blood!.adaptive.particles.length > 0);
    const clots = drop({}, COINFECTIONS[1]!.threats);
    assert.ok(countForm(clots, "bacterium") > 0 && countForm(clots, "platelet") > 0);
    assert.ok(COINFECTIONS.every((c) => !/ДВС/.test(c.name)));
  });

  it("has the panel in the row of the plasma, away from a case of the duty doctor", () => {
    const hud = source("../components/blood/blood-hud.tsx");
    assert.match(hud, /aria-label="Особенности организма"/);
    assert.match(hud, /role="switch"/);
    assert.match(hud, /duty \? null : \(\s+<button type="button" data-body/);
    assert.match(source("../components/droplet-app.tsx"), /onBody=\{handleNewBody\}/);
  });
});

describe("the sickle cell and the plasma cell in the cards", () => {
  it("tells the shape of a red cell of a carrier, and nothing of it to others", () => {
    const w = bent();
    const id = [...w.blood!.traits!.sickled].find((i) => w.find(i))!;
    const row = bloodRows(readBloodLook(w, id)!, false).find((r) => r.id === "shape")!;
    assert.equal(row.value, "изогнута серпом");
    const plain = drop({});
    const red = plain.orgs.find((o) => o.form === "erythrocyte")!;
    assert.equal(bloodRows(readBloodLook(plain, red.id)!, false).some((r) => r.id === "shape"), false);
  });

  it("gives the plasma cell a name, a note, a live portrait, a 3D body and a line about its protein", () => {
    assert.match(BLOOD_NOTE.plasmocyte[0], /Форма условная/);
    const w = run(drop({ thick: true }), 90);
    const cell = w.orgs.find((o) => o.form === "plasmocyte")!;
    assert.equal(liveKindOf(cell), "plasmocyte");
    assert.equal(kindOf({ domain: "eukaryote", role: "graze", traits: [], form: "plasmocyte" }), "bcell");
    assert.ok(ATLAS.some((e) => e.id === "blood-plasmocyte" && e.model?.type === "cell" && e.model.form === "plasmocyte"));
    const row = bloodRows(readBloodLook(w, cell.id)!, false).find((r) => r.id === "protein")!;
    assert.equal(row.value, "очень много");
  });

  it("reads the world only", () => {
    const w = run(drop({ sickle: true, thick: true, strong: true }, ["blasts"]), 40);
    const before = w.rng.state;
    const snap = JSON.stringify(w.capture());
    for (const o of w.orgs) readBloodLook(w, o.id);
    readWatch(w);
    bloodSprites(w, 1000, []);
    assert.equal(w.rng.state, before);
    assert.equal(JSON.stringify(w.capture()), snap);
  });
});

describe("the chronicle and the drawings of stage B4", () => {
  it("tells the bending, the microclot and the thick plasma, naming no illness when the diagnosis is hidden", () => {
    const calm = readWatch(drop({}));
    const book = new Chronicle();
    book.feed(calm, 0);
    const told = [1, 2, 3, 4].map((i) => book.feed({ ...calm, time: i, sickled: 9, links: 3, protein: 2 }, i * 5000));
    assert.deepEqual(told.slice(0, 3), ["microclot", "sickle", "thick"]);
    assert.equal(book.feed({ ...calm, time: 9, protein: 0.1 }, 60000), "thinned");
    for (const id of ["sickle", "microclot", "thick", "misfire"] as const) assert.ok(!/серп|миелом|плазмоцит|аутоимм|белк/i.test(EVENT_TEXT[id].hidden), id);
  });

  it("draws the haze of a microclot and the veil of thick plasma within the ceiling", () => {
    const clot: Sprite[] = [];
    bloodSprites(bent(), 0, clot);
    assert.ok(clot.some((s) => s.shape === "cloud" && s.tone[0] === 112 && s.tone[1] === 24), "microclot");
    const veil: Sprite[] = [];
    bloodSprites(run(drop({ thick: true }), 60), 0, veil);
    assert.ok(veil.some((s) => s.shape === "cloud" && s.tone[0] === 240 && s.tone[1] === 220), "veil");
    assert.ok(clot.length <= MAX_BLOOD_SPRITES && veil.length <= MAX_BLOOD_SPRITES);
    assert.ok(!/Math\.random|simRandom/.test(source("./blood-fx.ts")));
  });

  it("has every new line in English and German, capital first, with no Cyrillic, no colon in a hint and «du» in German", () => {
    const hints = TRAITS.map((t) => t.hint);
    const words = [
      ...TRAITS.flatMap((t) => [t.name, t.hint]),
      ...COINFECTIONS.map((c) => c.name),
      "Особенности организма",
      "Они врождённые и действуют в новой капле",
      "Начать новую каплю",
      "Две угрозы сразу",
      ...BLOOD_NAME.plasmocyte,
      ...BLOOD_NOTE.plasmocyte,
      ...["Форма клетки", "изогнута серпом", "круглая", "Слиплась с другими", "кислорода носит меньше", "Белок в крови", "очень много", "много", "мало"],
      ...["Изогнулась серпом", "Застряла в комке серпов", "Гонит лишний белок"],
      ...ATLAS.filter((e) => e.id === "blood-plasmocyte").flatMap((e) => [...e.text]),
      ...(["sickle", "microclot", "thick", "thinned", "misfire"] as const).flatMap((id) => [EVENT_TEXT[id].open, EVENT_TEXT[id].hidden]),
    ];
    for (const dict of [EN, DE] as readonly Readonly<Record<string, string>>[])
      for (const w of words) {
        assert.ok(dict[w], w);
        assert.ok(!/[а-яё]/i.test(dict[w]!), w);
        // no formal address («Sie sind angeboren» is «they», which German writes the same way)
        assert.ok(!/(Drücken|Berühren|Tippen|Wählen|Beginnen|Schauen|Ziehen) Sie|\b(Ihnen|Ihr(e|em|en|er|es)?)\b/.test(dict[w]!), `${w}: ${dict[w]}`);
      }
    for (const hint of hints) {
      assert.ok(!hint.includes(": ") && /^[А-ЯЁ]/.test(hint), hint);
      for (const dict of [EN, DE] as readonly Readonly<Record<string, string>>[]) assert.ok(!dict[hint]!.includes(": ") && /^\p{Lu}/u.test(dict[hint]!), hint);
    }
  });
});
