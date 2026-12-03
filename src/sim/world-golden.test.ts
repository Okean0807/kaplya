import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fnv1a } from "./lab/hash.ts";
import { DISTURBANCES } from "./ecology/disturbance.ts";
import { PRESETS, World } from "./world.ts";

/**
 * Golden master before stage 1 (world.ts split).
 * Hashes of World.capture() and snapshot() after fixed scenarios, plus a capture -> applyCapture round trip.
 * The constants below pin the behaviour of the whole step: weather, spores, gene transfer, phages,
 * reproduction, saving. Change them only in a scientific phase, in their own commit, with an explanation.
 *
 * Round trip: capture -> new World -> applyCapture -> 100 more steps ("restored") is hashed next to the
 * uninterrupted run of the same 700 steps ("continuous"). They are not equal today: the existing save does not
 * restore every field of orgs/spores exactly. This is pinned, not asserted equal.
 *
 * Hashes use JSON.stringify (key order matters, so the order of fields in capture() is pinned too).
 * snapshot() is hashed without `pace` (the only wall-clock dependent field: step timing).
 */

const DT = 1 / 30;
const STEPS = 600;
const AFTER = 100;

type Hashes = { capture: string; snapshot: string; continuous: string; restored: string };

function hashSnapshot(w: World): string {
  const snap = w.snapshot() as unknown as Record<string, unknown>;
  const { pace: _pace, ...rest } = snap;
  void _pace;
  return fnv1a(JSON.stringify(rest));
}

function hashCapture(w: World): string {
  return fnv1a(JSON.stringify(w.capture()));
}

function advance(w: World, from: number, to: number, hooks?: Record<number, (w: World) => void>) {
  for (let i = from; i < to; i++) {
    hooks?.[i]?.(w);
    w.step(DT);
  }
}

function scenario(
  make: () => World,
  hooks?: Record<number, (w: World) => void>,
): Hashes {
  const w = make();
  advance(w, 0, STEPS, hooks);
  const capture = hashCapture(w);
  const snapshot = hashSnapshot(w);
  const saved = JSON.stringify(w.capture());
  advance(w, STEPS, STEPS + AFTER);
  const continuous = hashCapture(w);

  const copy = new World(999);
  assert.equal(copy.applyCapture(saved), true);
  advance(copy, STEPS, STEPS + AFTER);
  const restored = hashCapture(copy);
  // Known property of the current save format (see stage 1a report): applyCapture does not reproduce
  // orgs/spores bit for bit, so `restored` differs from `continuous`. Both trajectories are pinned.
  return { capture, snapshot, continuous, restored };
}

const sandbox = (seed: number) => () => new World(seed);

function laboratory(seed: number) {
  return () => {
    const w = new World(seed);
    w.setMode("laboratory");
    w.setProtocolLock(true);
    return w;
  };
}

const interventions: Record<number, (w: World) => void> = {
  20: (w) => w.sow(PRESETS.hunter, 420, 470),
  40: (w) => w.sow(PRESETS.parasite, 560, 520),
  60: (w) => w.sow(PRESETS.symbiont, 500, 430),
  80: (w) => w.sow(PRESETS.spore, 470, 560),
  120: (w) => w.dropNutrients(430, 520),
  160: (w) => w.dropToxin(520, 480),
  200: (w) => w.stir(),
  240: (w) => w.disturb(DISTURBANCES[0]),
  280: (w) => w.disturb(DISTURBANCES[DISTURBANCES.length - 1]),
  320: (w) => w.beginDrying(),
  420: (w) => w.pourFresh(0.5),
  480: (w) => w.sow(PRESETS.scavenger, 540, 500),
};

// golden master before stage 1; change only in a scientific phase
const GOLDEN: Record<string, Hashes> = {
  "sandbox-1": {
    capture: "34b76981",
    snapshot: "7a8d5351",
    continuous: "79f9f72c",
    restored: "b2f8f0e4",
  },
  "sandbox-7": {
    capture: "5593a9e6",
    snapshot: "bc639224",
    continuous: "cc26a0b5",
    restored: "f4986004",
  },
  "sandbox-42": {
    capture: "6e7ab120",
    snapshot: "083dced7",
    continuous: "90dc2e4e",
    restored: "4166a54d",
  },
  "laboratory-7": {
    capture: "e487e698",
    snapshot: "b8cfe3fb",
    continuous: "50017bbb",
    restored: "0e326323",
  },
  "sandbox-7-interventions": {
    capture: "70aa038a",
    snapshot: "2168d14c",
    continuous: "c8c72e9a",
    restored: "d1ac38dd",
  },
};

const CASES: Record<string, () => Hashes> = {
  "sandbox-1": () => scenario(sandbox(1)),
  "sandbox-7": () => scenario(sandbox(7)),
  "sandbox-42": () => scenario(sandbox(42)),
  "laboratory-7": () => scenario(laboratory(7)),
  "sandbox-7-interventions": () => scenario(sandbox(7), interventions),
};

describe("world golden master", () => {
  for (const [name, run] of Object.entries(CASES)) {
    it(`${name}: ${STEPS} steps of dt 1/30 match the golden hashes`, () => {
      const got = run();
      if (process.env.GOLDEN_PRINT) console.log(`GOLDEN ${name} ${JSON.stringify(got)}`);
      assert.deepEqual(got, GOLDEN[name]);
    });
  }
});
