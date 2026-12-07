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
 * uninterrupted run of the same 700 steps ("continuous"). Since stage R they must be EQUAL: the save is an exact
 * resume point. (Stage 1a pinned them as different; that was the bug stage R fixed.)
 *
 * Stage R added one key, `exact`, at the END of capture(). `capture`/`continuous` hash the full capture; the
 * `legacy*` hashes are the capture with that key removed and keep the values pinned before stage R. They prove
 * the trajectory of the uninterrupted run did not change: only the format grew.
 *
 * Hashes use JSON.stringify (key order matters, so the order of fields in capture() is pinned too).
 * snapshot() is hashed without `pace` (the only wall-clock dependent field: step timing).
 */

const DT = 1 / 30;
const STEPS = 600;
const AFTER = 100;

type Hashes = { capture: string; snapshot: string; continuous: string; restored: string; legacyCapture: string; legacyContinuous: string };

function hashSnapshot(w: World): string {
  const snap = w.snapshot() as unknown as Record<string, unknown>;
  const { pace: _pace, ...rest } = snap;
  void _pace;
  return fnv1a(JSON.stringify(rest));
}

function hashCapture(w: World): string {
  return fnv1a(JSON.stringify(w.capture()));
}

/** capture() as it was before stage R: the same object without the trailing `exact` key. */
function hashLegacy(w: World): string {
  const { exact: _exact, ...rest } = w.capture();
  void _exact;
  return fnv1a(JSON.stringify(rest));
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
  const legacyCapture = hashLegacy(w);
  const snapshot = hashSnapshot(w);
  const saved = JSON.stringify(w.capture());
  advance(w, STEPS, STEPS + AFTER);
  const continuous = hashCapture(w);
  const legacyContinuous = hashLegacy(w);

  const copy = new World(999);
  assert.equal(copy.applyCapture(saved), true);
  advance(copy, STEPS, STEPS + AFTER);
  const restored = hashCapture(copy);
  return { capture, snapshot, continuous, restored, legacyCapture, legacyContinuous };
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

type Pinned = Omit<Hashes, "restored">;

// Phase 13 golden master (A018 structural maturation, A019 single-Monod DOC + 1.8x/2.5x calibration).
// Previous Phase 12 golden hashes were pinned before Phase 13; `legacyCapture` / `legacyContinuous` still hash
// capture() without the trailing stage-R `exact` block. `restored === continuous` holds for all five scenarios.
const GOLDEN: Record<string, Pinned> = {
  "sandbox-1": { capture: "585dd083", snapshot: "7aa28a9e", continuous: "520357fd", legacyCapture: "e25d072f", legacyContinuous: "03907310" },
  "sandbox-7": { capture: "ad582187", snapshot: "955a3a53", continuous: "dcd112ed", legacyCapture: "4042720c", legacyContinuous: "f36bffdc" },
  "sandbox-42": { capture: "f9ceecdd", snapshot: "89e0bda3", continuous: "d0e28fe7", legacyCapture: "48f71b1c", legacyContinuous: "35781adb" },
  "laboratory-7": { capture: "c93b66b6", snapshot: "be6ec326", continuous: "9e8ddccb", legacyCapture: "56672322", legacyContinuous: "15bb5b32" },
  "sandbox-7-interventions": { capture: "a22e522d", snapshot: "9f3d01a5", continuous: "ac24281a", legacyCapture: "c8702653", legacyContinuous: "0d08be11" },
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
      const { restored, ...pinned } = got;
      assert.deepEqual(pinned, GOLDEN[name]);
      // the save is an exact resume point: continuing from capture() is the uninterrupted run
      assert.equal(restored, got.continuous, `${name}: restored must equal continuous`);
    });
  }
});
