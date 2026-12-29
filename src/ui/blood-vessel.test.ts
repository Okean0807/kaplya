/** Stage B2 in the interface: the wound card, the donor switch, the chronicle, the drawings and the words. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DE } from "../i18n/dict/de.ts";
import { EN } from "../i18n/dict/en.ts";
import { countForm } from "../sim/blood/blood.ts";
import { DISEASE_IDS } from "../sim/blood/clinic.ts";
import { compatible, BLOOD_GROUPS } from "../sim/blood/vessel.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { World } from "../sim/world.ts";
import { paintTear } from "./blood-2d.ts";
import { startBlood } from "./blood.ts";
import { Chronicle, EVENT_TEXT, readWatch } from "./blood-chronicle.ts";
import { bloodSprites } from "./blood-fx.ts";
import { bloodRows, readBloodLook } from "./blood-look.ts";
import { woundRefusal } from "./blood-threats.ts";
import { clinicEntry, DISEASES, VESSEL } from "./clinic-tools.ts";
import type { Sprite } from "./drop-fx.ts";
import { readCase, type DutyCase } from "./duty-case.ts";
import { actWithTool, threatOf, toolHint } from "./easy-tools.ts";

const source = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const healthy = (seed = 7) => {
  const w = new World(seed);
  startBlood(w, "healthy");
  return w;
};
const run = (w: World, seconds: number) => {
  for (let i = 0; i < Math.round(seconds * 30); i++) w.step(1 / 30);
};
const edge = (w: World) => ({ x: CX + w.membraneRadius(0) - 8, y: CY });
/** A drop that had two portions of red cells of a wrong group. */
function clumped() {
  const w = healthy();
  w.typeDrop();
  const donor = BLOOD_GROUPS.find((g) => !compatible(w.blood!.groups!.own, g));
  // the group of this seed must have a group that does not fit
  w.blood!.groups!.own = "O";
  for (const dx of [0, 40]) actWithTool(w, { kind: "clinic", id: "transfusion", donor: donor === "O" || !donor ? "A" : donor }, { x: CX + dx, y: CY }, false);
  return w;
}

describe("the wound tool", () => {
  it("stands on the shelf of the threats without being one of the illnesses", () => {
    assert.equal(DISEASE_IDS.length, 8);
    assert.equal(DISEASES.length, 8);
    assert.deepEqual(VESSEL.map((e) => e.id), ["wound"]);
    assert.equal(threatOf({ kind: "clinic", id: "wound" }), null);
    assert.match(source("../components/easy/easy-dock.tsx"), /\[\.\.\.DISEASES, \.\.\.VESSEL(, \.\.\.ALLERGEN)?\]/);
    assert.equal(clinicEntry("wound").name, "Микро-рана");
  });

  it("works at the edge and says why it does not elsewhere", () => {
    const w = healthy();
    assert.equal(actWithTool(w, { kind: "clinic", id: "wound" }, { x: CX, y: CY }, false), false);
    assert.equal(woundRefusal(w, CX, CY), "Надрыв ставят у самой кромки капли");
    assert.equal(actWithTool(w, { kind: "clinic", id: "wound" }, edge(w), false), true);
    assert.equal(woundRefusal(w, edge(w).x, edge(w).y), "Здесь надрыв уже есть или их уже слишком много");
    assert.equal(actWithTool(w, { kind: "clinic", id: "wound" }, edge(w), true), false, "a stroke makes no more");
  });
});

describe("the transfusion in hand", () => {
  it("gives the donor group of the switch to the model", () => {
    const w = healthy();
    const own = w.typeDrop()!;
    const before = countForm(w, "erythrocyte");
    assert.equal(actWithTool(w, { kind: "clinic", id: "transfusion", donor: own }, { x: CX, y: CY }, false), true);
    assert.equal(countForm(w, "erythrocyte"), before + 6);
    assert.equal(w.blood!.groups!.stuck.size, 0);
    assert.ok(clumped().blood!.groups!.stuck.size > 0);
  });

  it("shows the group of the drop and four donor buttons, and says that the Rh factor is left out", () => {
    const dock = source("../components/easy/easy-dock.tsx");
    assert.match(dock, /BLOOD_GROUPS\.map/);
    assert.match(dock, /data-drop-group/);
    assert.match(toolHint({ kind: "clinic", id: "transfusion" }, true).hint, /Резус в модели не учитывается/);
    assert.match(source("../components/droplet-app.tsx"), /world\.typeDrop\(\)/);
    assert.match(source("../components/blood/blood-hud.tsx"), /data-working-oxygen/);
  });

  it("does not count stuck cells as red cells of a case", () => {
    const w = clumped();
    const c: DutyCase = { seed: 1, threats: [], conditions: [] };
    assert.equal(readCase(w, c).red, countForm(w, "erythrocyte") - w.blood!.groups!.stuck.size);
  });

  it("says so in the card of a stuck cell", () => {
    const w = clumped();
    run(w, 1);
    const [id] = w.blood!.groups!.stuck.keys();
    const rows = bloodRows(readBloodLook(w, id!)!, false);
    assert.ok(rows.some((r) => r.id === "stuck" && r.bad));
  });
});

describe("the chronicle of stage B2", () => {
  it("tells a tear, its closing and a clump, and names no illness when the diagnosis is hidden", () => {
    const w = healthy();
    const book = new Chronicle();
    book.feed(readWatch(w), 0);
    actWithTool(w, { kind: "clinic", id: "wound" }, edge(w), false);
    assert.equal(book.feed(readWatch(w), 5000), "wound");
    run(w, 40);
    const told: string[] = [];
    for (let t = 1; t < 6; t++) {
      const line = book.feed(readWatch(w), 5000 + t * 5000);
      if (line) told.push(line);
    }
    assert.ok(told.includes("sealed"), told.join());
    const other = new Chronicle();
    const drop = healthy();
    other.feed(readWatch(drop), 0);
    drop.typeDrop();
    drop.blood!.groups!.own = "O";
    actWithTool(drop, { kind: "clinic", id: "transfusion", donor: "A" }, { x: CX, y: CY }, false);
    assert.equal(other.feed(readWatch(drop), 5000), "clumps");
    for (const id of ["wound", "sealed", "clumps"] as const) assert.ok(!/бласт|паразит|вирус|бактери|групп|донор/i.test(EVENT_TEXT[id].hidden), id);
  });
});

describe("the drawings and the words", () => {
  it("puts a soft haze over an open tear and over the clumps", () => {
    const w = clumped();
    actWithTool(w, { kind: "clinic", id: "wound" }, edge(w), false);
    run(w, 1);
    const out: Sprite[] = [];
    bloodSprites(w, 0, out);
    assert.ok(out.some((s) => s.shape === "cloud" && s.size === 92), "the plug");
    assert.ok(out.filter((s) => s.shape === "cloud" && s.tone[0] === 188).length > 0, "the clumps");
  });

  it("draws the tear without a dark outline and lets a healed one fade out", () => {
    const calls: string[] = [];
    const grad = { addColorStop() {} };
    const g = new Proxy({ globalAlpha: 1 } as Record<string, unknown>, {
      get: (o, k: string) => (k in o ? o[k] : k === "createRadialGradient" ? () => grad : () => calls.push(k)),
      set: (o, k: string, v) => ((o[k] = v), true),
    }) as unknown as CanvasRenderingContext2D;
    paintTear(g, 0, 0, () => 400, 0, 0.5, 0.25);
    assert.ok(calls.includes("fill"));
    assert.equal((g as unknown as { globalAlpha: number }).globalAlpha, 0.75);
    assert.ok(!/strokeStyle = "(#000|black|rgba\(0, 0, 0)/.test(source("./blood-2d.ts")));
  });

  it("has every new line in English and German, with no Cyrillic and no colon in a hint", () => {
    const words = [
      ...VESSEL.flatMap((e) => [e.name, e.habit, e.hint]),
      clinicEntry("transfusion").hint,
      "Группа крови этой капли",
      "Группа крови донора",
      "Кислород в рабочих красных клетках",
      ...(["wound", "sealed", "clumps"] as const).flatMap((id) => [EVENT_TEXT[id].open, EVENT_TEXT[id].hidden]),
    ];
    for (const dict of [EN, DE] as readonly Readonly<Record<string, string>>[])
      for (const w of words) {
        assert.ok(dict[w], w);
        assert.ok(!/[а-яё]/i.test(dict[w]!), w);
      }
    for (const hint of [VESSEL[0]!.hint, clinicEntry("transfusion").hint]) assert.ok(!hint.includes(": "), hint);
  });
});
