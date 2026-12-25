import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ASSUMPTIONS, falseClaim } from "../validate/registry.ts";
import { PRESETS, World } from "../world.ts";
import { capture, applyCapture } from "../world/persistence.ts";
import { conservation } from "../world/views.ts";
import { addBloodCell, countForm, cytokineTotal, enableBlood, tickBlood } from "./blood.ts";

const live = (w: World) => w.orgs.filter((o) => !o.dead);

function plasma(seed = 7, red = 12, macro = 2, neutro = 2) {
  const w = new World(seed);
  enableBlood(w);
  for (let i = 0; i < red; i++) addBloodCell(w, "erythrocyte");
  for (let i = 0; i < macro; i++) addBloodCell(w, "macrophage");
  for (let i = 0; i < neutro; i++) addBloodCell(w, "neutrophil");
  w.markBooks();
  return w;
}

function run(w: World, seconds: number) {
  for (let i = 0; i < seconds * 10; i++) w.step(0.1);
}

function residuals(w: World) {
  const c = conservation(w);
  return { c: c.carbon.residual, n: c.nitrogen.residual, p: c.phosphorus.residual, o: c.oxygen.residual };
}

/** Foreign cells land beside the phagocytes: how bacteria fare at 37 °C is a Phase 22B question. */
function infect(w: World, count: number) {
  const hosts = live(w).filter((o) => o.form === "macrophage" || o.form === "neutrophil");
  for (let i = 0; i < count; i++) {
    const h = hosts.length ? hosts[i % hosts.length]! : { x: 470 + 12 * i, y: 500 };
    w.sow(PRESETS.scavenger!, h.x + 14, h.y + 6 * (i % 3));
  }
}

describe("Phase 22A: plasma world", () => {
  it("is off in the water drop and a water save has no blood key", () => {
    const w = new World(7);
    assert.equal(w.blood, null);
    assert.equal("blood" in (capture(w) as object), false);
  });

  it("loads a save that has no blood", () => {
    const w = new World(7);
    run(w, 3);
    const raw = JSON.stringify(capture(w));
    const other = plasma();
    assert.ok(other.blood);
    applyCapture(other, raw);
    assert.equal(other.blood, null);
    assert.equal(other.chemicals.heldC, 0);
  });

  it("plasma profile: 37 °C, no light, closed, pH about 7.4, glucose present", () => {
    const w = plasma();
    assert.equal(w.temperature.celsius, 37);
    assert.equal(w.lightPower, 0);
    assert.equal(w.exchange, "closed");
    assert.ok(Math.abs(w.chemicals.pHMean() - 7.4) < 0.01, `pH ${w.chemicals.pHMean()}`);
    run(w, 120);
    assert.ok(Math.abs(w.chemicals.pHMean() - 7.4) < 0.05, `pH after 120 s ${w.chemicals.pHMean()}`);
    assert.ok(Math.abs(w.temperature.celsius - 37) < 0.5);
    assert.ok((w.chemicals.lazy?.fields.glucose?.mean() ?? 0) > 0.1);
  });

  it("erythrocytes never divide and keep their number for 300 s", () => {
    const w = plasma(7, 12, 0, 0);
    run(w, 300);
    assert.equal(countForm(w, "erythrocyte"), 12);
    assert.equal(live(w).length, 12);
  });

  it("a hypotonic solution bursts the erythrocytes, an isotonic one does not", () => {
    const w = new World(7);
    enableBlood(w, undefined, 0.05);
    for (let i = 0; i < 12; i++) addBloodCell(w, "erythrocyte");
    w.markBooks();
    run(w, 60);
    assert.equal(countForm(w, "erythrocyte"), 0);
    assert.equal(w.blood!.bound.size, 0);
    const r = residuals(w);
    assert.ok(Object.values(r).every((x) => Math.abs(x) < 1e-9), JSON.stringify(r));
  });

  it("erythrocytes carry oxygen: held O₂ is positive and the O₂ book closes", () => {
    const w = plasma(7, 12, 0, 0);
    run(w, 60);
    assert.ok(w.chemicals.heldO > 0);
    assert.ok(Math.abs(residuals(w).o) < 1e-9);
  });

  it("without glucose the erythrocytes starve, with glucose they live", () => {
    const fed = plasma(7, 8, 0, 0);
    const starved = new World(7);
    enableBlood(starved, 0);
    for (let i = 0; i < 8; i++) addBloodCell(starved, "erythrocyte");
    starved.markBooks();
    run(fed, 400);
    run(starved, 400);
    assert.equal(countForm(fed, "erythrocyte"), 8);
    assert.ok(countForm(starved, "erythrocyte") < 8);
  });

  it("phagocytes engulf foreign cells and a control without phagocytes engulfs nothing", () => {
    const w = plasma(7, 6, 3, 3);
    infect(w, 8);
    run(w, 120);
    assert.ok((w.blood?.books.engulfed ?? 0) > 0);
    const control = plasma(7, 6, 0, 0);
    infect(control, 8);
    run(control, 120);
    assert.equal(control.blood?.books.engulfed, 0);
  });

  it("macrophages that see a foreign cell send a cytokine and it decays", () => {
    const w = plasma(7, 6, 4, 0);
    infect(w, 6);
    run(w, 40);
    assert.ok((w.blood?.books.cytokineMadeC ?? 0) > 0);
    assert.ok((w.blood?.books.cytokineDecayedC ?? 0) > 0);
    const made = w.blood?.books.cytokineMadeC ?? 0;
    const left = cytokineTotal(w.blood!);
    assert.ok(left < made);
    assert.ok(Math.abs(made - (w.blood?.books.cytokineDecayedC ?? 0) - left) < 1e-12);
  });

  it("phagocytes climb a cytokine gradient", () => {
    const toward = (withSignal: boolean) => {
      const w = new World(11);
      enableBlood(w);
      const cells = [];
      for (let i = 0; i < 10; i++) cells.push(addBloodCell(w, "neutrophil", 420, 500 + (i - 5) * 12)!);
      w.markBooks();
      if (withSignal) {
        const uv = w.chemicals.coords(640, 500, w.geometry.heightUm * 0.5, 500, 500, w.geometry.footprintRadiusWorld, w.geometry.heightUm);
        for (let k = 0; k < 6; k++) w.blood!.cyto.addAt(uv.u, uv.v, 0.1 + k * 0.16, 4e-7);
        w.chemicals.heldC = cytokineTotal(w.blood!);
      }
      for (let i = 0; i < 80; i++) tickBlood(w, 0.1);
      return cells.reduce((s, o) => s + o.x, 0) / cells.length;
    };
    assert.ok(toward(true) > toward(false) + 8);
  });

  it("closed plasma with an infection keeps matter: C/N/P/O₂ residuals below 1e-9", () => {
    const w = plasma(7, 12, 3, 3);
    infect(w, 8);
    run(w, 200);
    const r = residuals(w);
    assert.ok(Math.abs(r.c) < 1e-9 && Math.abs(r.n) < 1e-9 && Math.abs(r.p) < 1e-9 && Math.abs(r.o) < 1e-9, JSON.stringify(r));
  });

  it("open plasma refills cells through the flux and still balances", () => {
    const w = plasma(7, 6, 1, 1);
    w.flux.organismInput = 1;
    run(w, 30);
    assert.ok(countForm(w, "erythrocyte") >= 12);
    assert.ok(Math.abs(residuals(w).c) < 1e-9);
  });

  it("save resumes exactly in the plasma world", () => {
    const a = plasma(7, 8, 2, 2);
    infect(a, 5);
    run(a, 40);
    const raw = JSON.stringify(capture(a));
    const b = new World(1);
    applyCapture(b, raw);
    run(a, 20);
    run(b, 20);
    assert.equal(JSON.stringify(capture(b)), JSON.stringify(capture(a)));
  });

  it("assumptions A036-A042 are registered and use no banned claim", () => {
    for (const id of ["A036", "A037", "A038", "A039", "A040", "A041", "A042"]) {
      const a = ASSUMPTIONS.find((x) => x.id === id);
      assert.ok(a, id);
      assert.equal(falseClaim(`${a.description} ${a.approximation}`), null);
    }
  });
});
