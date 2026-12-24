import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SECTIONS, entryIsOpen, sectionOfDrawer, sectionOfTool } from "./sections.ts";

describe("four sections of the menu", () => {
  it("every panel and every tool of the old menu has exactly one place", () => {
    const drawers = ["env/medium", "env/fields", "env/lab", "species", "genes", "events", "droplet", "scenarios", "share", "reagents", "records"];
    const tools = ["light", "nutrient", "toxin", "seed", "favor", "cross"];
    const entries = SECTIONS.flatMap((s) => s.entries);
    assert.deepEqual(SECTIONS.map((s) => s.label), ["Вещества", "Капля", "Клетки", "Опыты"]);
    assert.deepEqual(entries.flatMap((e) => (e.drawer ? [e.envTab ? `${e.drawer}/${e.envTab}` : e.drawer] : [])).sort(), drawers.sort());
    assert.deepEqual(entries.flatMap((e) => (e.tool ? [e.tool] : [])).sort(), tools.sort());
    assert.equal(new Set(entries.map((e) => e.id)).size, entries.length);
  });

  it("finds the section of the open panel and of the tool in hand", () => {
    assert.equal(sectionOfDrawer("env", "medium")?.id, "drop");
    assert.equal(sectionOfDrawer("env", "lab")?.id, "experiments");
    assert.equal(sectionOfDrawer("reagents", "medium")?.id, "substances");
    assert.equal(sectionOfDrawer(null, "medium"), undefined);
    assert.equal(sectionOfTool("pipette")?.id, "substances");
    assert.equal(sectionOfTool("cross")?.id, "cells");
    assert.equal(sectionOfTool("watch"), undefined);
    for (const s of SECTIONS) assert.ok(entryIsOpen(s.entries[0], s.entries[0].drawer, s.entries[0].envTab ?? ""), s.id);
  });
});
