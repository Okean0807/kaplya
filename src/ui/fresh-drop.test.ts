/**
 * A second drop in the same World must start like a drop in a new one: nothing of the first one stays, whichever way the
 * person came to it. And the journal of the plasma does not tell the story of the pond's birth.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyCapture, capture } from "../sim/world/persistence.ts";
import { World } from "../sim/world.ts";
import { startBlood } from "./blood.ts";
import { applyEnvironmentProfile } from "./environment-profiles.ts";
import { POND_BIRTH_LINES, readWorldEventFeed } from "./events.ts";
import { SCENARIOS, startScenario } from "./scenarios.ts";

const text = (w: World) => JSON.stringify(capture(w));
const run = (w: World, steps: number) => {
  for (let i = 0; i < steps; i++) w.step(0.1);
};
const mean = (values: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i]!;
  return s / values.length;
};
const sugar = (w: World) => (w.chemicals.lazy?.fields.glucose ? mean(w.chemicals.lazy.fields.glucose.values) : 0);

/** A pond that has been lived in: substances from the pipette, another size, a lab run, a journal. */
function usedPond(): World {
  const w = new World(3);
  w.addSubstance("antibiotic", 0.5, 480, 360);
  w.addSubstance("copper", 0.5, 500, 380);
  w.addSubstance("glucose", 0.5, 460, 360);
  w.volume = 1.4;
  w.stir();
  run(w, 150);
  w.setMode("laboratory");
  return w;
}

/** A plasma drop that has been lived in: bacteria, yeast of the sandbox, acid and signals. */
function usedPlasma(): World {
  const w = new World(3);
  startBlood(w, "bacteria");
  w.treat("candida", 480, 360);
  run(w, 200);
  return w;
}

/** Runs the same path on a used world and on a new one from the same state of the generator: the drops must be the same. */
function sameAsNew(used: World, path: (w: World) => void, fresh: (w: World) => void = path): World {
  const clean = new World(21);
  used.rng.state = clean.rng.state;
  path(used);
  fresh(clean);
  assert.equal(text(used), text(clean));
  run(used, 40);
  run(clean, 40);
  assert.equal(text(used), text(clean), "and they stay the same while they run");
  return used;
}

describe("a second drop in the same World", () => {
  it("plasma to a new plasma: the sugar does not pile up", () => {
    const w = sameAsNew(usedPlasma(), (x) => startBlood(x, "healthy"));
    const once = new World(5);
    startBlood(once, "healthy");
    for (let i = 0; i < 4; i++) startBlood(w, "healthy");
    assert.ok(Math.abs(sugar(w) - sugar(once)) < 1e-12, `${sugar(w)} vs ${sugar(once)}`);
  });

  it("pond to plasma: what the pipette left does not move into the blood", () => {
    const w = sameAsNew(usedPond(), (x) => startBlood(x, "healthy"));
    assert.equal(w.chemicals.lazy?.fields.antibiotic ?? null, null);
    assert.equal(w.chemicals.lazy?.fields.copper ?? null, null);
  });

  it("plasma to pond: the sugar and the buffer of the plasma stay behind", () => {
    const pond = (x: World) => void applyEnvironmentProfile(x, "glass-slide", { resetCommunity: true });
    // leaving the plasma starts the drop anew through genesis(); the new world gets the same genesis by hand
    const used = sameAsNew(usedPlasma(), pond, (x) => {
      x.genesis();
      pond(x);
    });
    assert.equal(sugar(used) > 0.3, false, `plasma sugar left: ${sugar(used)}`);
    assert.ok(used.chemicals.alkalinity > 0.9, `plasma buffer left: ${used.chemicals.alkalinity}`);
  });

  it("reset in the pond: substances, lab mode and size go", () => {
    const w = sameAsNew(usedPond(), (x) => x.reset(), (x) => x.genesis());
    assert.equal(w.mode, "sandbox");
    const again = usedPond();
    again.reset();
    assert.equal(again.volume, 1);
    assert.equal(again.chemicals.lazy, null);
  });

  it("the same seed gives the same drop, whatever was on the screen", () => {
    for (const scenario of [SCENARIOS[0]!, SCENARIOS[SCENARIOS.length - 1]!]) {
      for (const used of [usedPond(), usedPlasma()]) {
        const clean = new World();
        startScenario(used, scenario, 7);
        startScenario(clean, scenario, 7);
        run(used, 40);
        run(clean, 40);
        assert.equal(text(used), text(clean), scenario.id);
      }
    }
  });

  it("a save is loaded the same into a used world and into a new one", () => {
    const source = new World(9);
    run(source, 60);
    const raw = JSON.stringify(source.capture());
    const clean = new World(1);
    const used = usedPlasma();
    assert.ok(applyCapture(clean, raw));
    assert.ok(applyCapture(used, raw));
    assert.equal(text(used), text(clean));
    run(source, 40);
    run(used, 40);
    assert.equal(text(used), text(source), "and goes on as the saved drop would have");
  });

  it("the journal of a new drop holds nothing of the old one", () => {
    const used = usedPond();
    assert.ok(used.journal.length > 0);
    used.reset();
    assert.equal(used.journal.length, 0);
  });
});

describe("the journal of the plasma", () => {
  it("does not tell of plankton and the spring outside, the pond still does", () => {
    const pond = new World(2);
    const lines = (w: World) => readWorldEventFeed(w).map((e) => e.text);
    for (const line of POND_BIRTH_LINES) assert.ok(lines(pond).includes(line), line);
    const plasma = new World(2);
    startBlood(plasma, "healthy");
    for (const line of POND_BIRTH_LINES) assert.ok(!lines(plasma).includes(line), line);
    // the model keeps them: only the screen leaves them out
    assert.ok(plasma.events.some((e) => POND_BIRTH_LINES.has(e.text)));
  });
});
