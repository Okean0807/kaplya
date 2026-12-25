import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyReturn, returnRefusal } from "../cell-lab/bridge.ts";
import { World } from "../sim/world.ts";
import { CX, CY } from "../sim/world/shared.ts";
import { speciesByName } from "../sim/world/species21.ts";
import { sampleParts } from "../view3d/xray/sample.ts";
import { ATLAS, ATLAS_GROUPS, SOWN_CELLS, SOWN_VIRUSES, sowEntry, sowRefusal, type AtlasEntry } from "./atlas.ts";
import { actionsFor } from "./xray-actions.ts";
import { sampleCellCard } from "./xray-cards.ts";
import { KIND_NOTE } from "./xray-kind.ts";
import { isCellPart, type ThingPart } from "./xray-parts.ts";
import { sampleThingCard, THING_NAME } from "./xray-things.ts";
import { reagentById } from "./reagents.ts";

const entry = (id: string): AtlasEntry => ATLAS.find((e) => e.id === id)!;
function empty(): World {
  const w = new World(21);
  for (const o of w.orgs) o.dead = true;
  w.microbes.phages.length = 0;
  w.step(1 / 60);
  return w;
}
const state = (w: World) => JSON.stringify(w.capture());

describe("«Атлас капли»", () => {
  it("has five groups, each with something in it, and no entry twice", () => {
    assert.deepEqual(ATLAS_GROUPS.map((g) => g.label), ["Живые", "Спящие", "Полуживые", "Неживые", "Вещества"]);
    for (const g of ATLAS_GROUPS) assert.ok(ATLAS.some((e) => e.group === g.id), g.id);
    assert.equal(new Set(ATLAS.map((e) => e.id)).size, ATLAS.length);
  });

  it("shows every look of the X-ray that the drop can have", () => {
    const kinds = new Set(ATLAS.flatMap((e) => (e.model?.type === "cell" ? [e.model.kind] : [])));
    const things = new Set(ATLAS.flatMap((e) => (e.model?.type === "thing" ? [e.model.look] : [])));
    // a ball, a rod awake and the amoeba in a house are the looks of cells that differ in genes only
    assert.deepEqual(Object.keys(KIND_NOTE).filter((k) => !kinds.has(k as never)), ["coccus", "shelled"]);
    assert.deepEqual(Object.keys(THING_NAME).filter((k) => !things.has(k as never)), []);
  });

  it("plain texts are short and free of terms", () => {
    const jargon = /[A-Za-z]|фаг(?!о)|лизис|липид|капсид|прокариот|эукариот|фагоцит|осмот/i;
    for (const e of ATLAS.filter((x) => x.group !== "substance")) {
      for (const text of [e.name[0], e.text[0], ...(e.origin ? [e.origin[0]] : [])]) {
        const known = text.replace(/3D/g, "");
        assert.ok(!jargon.test(known), `${e.id}: ${text}`);
        assert.ok(text.length <= 130, `${e.id}: ${text.length}`);
      }
      assert.ok(e.sow || e.origin, `${e.id}: neither sown nor explained`);
    }
  });

  it("every sample has parts, and each of them a card without numbers of the drop", () => {
    for (const e of ATLAS) {
      if (!e.model) continue;
      const parts = sampleParts(e.model);
      assert.ok(parts.length >= 2, e.id);
      for (const p of parts) {
        for (const science of [false, true]) {
          const c = isCellPart(p) ? sampleCellCard(p, science) : sampleThingCard(p as ThingPart, science);
          assert.ok(c.what.length > 10 && c.broken.length > 10, `${e.id} ${p}`);
        }
      }
    }
  });

  it("the prion is one textbook card: not sown, not drawn", () => {
    const absent = ATLAS.filter((e) => e.absent);
    assert.deepEqual(absent.map((e) => e.id), ["prion"]);
    assert.ok(!absent[0]!.sow && !absent[0]!.model);
    const w = empty();
    const before = state(w);
    assert.equal(sowEntry(w, absent[0]!, false, false).ok, false);
    assert.equal(state(w), before);
  });

  it("a substance leads to a reagent that exists", () => {
    for (const e of ATLAS.filter((x) => x.group === "substance")) assert.equal(reagentById(e.reagent!)?.kind.type, "substance", e.id);
  });

  it("one click sows the species that the card names", () => {
    for (const e of ATLAS) {
      if (e.sow?.type !== "cells") continue;
      const w = empty();
      assert.deepEqual(sowEntry(w, e, false, false).ok, true, e.id);
      const born = w.orgs.filter((o) => !o.dead);
      assert.equal(born.length, SOWN_CELLS, e.id);
      assert.ok(speciesByName(e.sow.preset));
      assert.ok(e.model?.type === "cell");
      for (const o of born) assert.deepEqual([o.domain, o.form], [e.model.domain, e.model.form], e.id);
    }
  });

  it("a virus is refused until its host lives in the drop", () => {
    const hosts = { phage: ["sip", "hunter"], enveloped: ["hunter", "yeast"], giant: ["hunter", "archaeon"] } as const;
    for (const [id, [host, other]] of Object.entries(hosts)) {
      const w = empty();
      assert.match(sowRefusal(w, entry(id), false)!, /Сначала посейте/);
      sowEntry(w, entry(other), false, false);
      assert.match(sowRefusal(w, entry(id), false)!, /Сначала посейте/, `${id} in ${other}`);
      sowEntry(w, entry(host), false, false);
      assert.equal(sowRefusal(w, entry(id), false), null);
      assert.ok(sowEntry(w, entry(id), false, false).ok);
      assert.equal(w.microbes.phages.length, SOWN_VIRUSES);
      assert.ok(w.microbes.phages.every((p) => (p.genome.kind ?? "phage") === id));
    }
  });

  it("nothing is sown during an experiment, under a protocol or into a full drop", () => {
    const w = empty();
    const before = state(w);
    assert.match(sowEntry(w, entry("algae"), true, false).text, /опыт/);
    w.protocolLock = true;
    assert.match(sowEntry(w, entry("algae"), false, false).text, /протокол/);
    w.protocolLock = false;
    assert.equal(state(w), before);
    w.birthCap = 0;
    assert.match(sowEntry(w, entry("algae"), false, false).text, /полна/);
  });
});

describe("Viruses of complex cells in the X-ray", () => {
  const one = (preset: string) => {
    const w = empty();
    w.sow(speciesByName(preset)!, CX, CY);
    const o = w.orgs.find((x) => !x.dead)!;
    w.selectedId = o.id;
    return { w, o };
  };

  it("each cell is offered one button with the viruses of its own kind", () => {
    assert.deepEqual(["prokaryote", "eukaryote"].map((d) => actionsFor(d as never).filter((a) => a.label === "Вирусы").map((a) => a.id)), [["phage"], ["virus"]]);
  });

  it("they are released next to an amoeba and refused at a bacterium, an archaeon and yeast", () => {
    const { w, o } = one("hunter");
    assert.ok(applyReturn(w, o.id, { type: "virus", strength: 1 }, false).ok);
    assert.ok(w.microbes.phages.length > 0 && w.microbes.phages.every((p) => p.genome.kind === "enveloped"));
    for (const name of ["sip", "archaeon", "yeast"]) {
      const no = one(name);
      const before = state(no.w);
      assert.ok(returnRefusal(no.w, no.o.id, { type: "virus", strength: 1 }, false), name);
      assert.equal(applyReturn(no.w, no.o.id, { type: "virus", strength: 1 }, false).ok, false);
      assert.equal(state(no.w), before);
    }
  });
});
