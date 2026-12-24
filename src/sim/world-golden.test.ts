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

// Phase 21A golden master (A032): bacteriophages and the host genes they carry are limited to bacteria, so phages, random draws and
// trajectories differ from the first seconds. The format of a drop without the new viruses is the same, and
// `restored === continuous` still holds. The Phase 16 hashes were pinned at SCIENCE_FINGERPRINT = "35b4b337".
// Phase 16 golden master (anisotropic vertical diffusion XY explicit + Z TDMA with H_eff, nz-invariant gas exchange
// and pipette kernel, GRID_NZ = 6; A021). Previous Phase 15 hashes were pinned at SCIENCE_FINGERPRINT = "91cf7c6d"
// (GRID_NZ = 4, A020 parasite/sip C/N/P transfer);
// `legacyCapture` / `legacyContinuous` still hash capture() without the trailing stage-R `exact` block.
// `restored === continuous` holds for all five scenarios.
const GOLDEN: Record<string, Pinned> = {
  "sandbox-1": { capture: "2b670bc1", snapshot: "01828ae2", continuous: "0ff4738e", legacyCapture: "41e13321", legacyContinuous: "b43761cf" },
  "sandbox-7": { capture: "3731bb57", snapshot: "18bd3eb0", continuous: "df4f686a", legacyCapture: "682fb5e9", legacyContinuous: "d64463c0" },
  "sandbox-42": { capture: "5d011705", snapshot: "4681e7dd", continuous: "593d050f", legacyCapture: "77fed8c8", legacyContinuous: "a0ec2a8b" },
  "laboratory-7": { capture: "c07cf820", snapshot: "911c866a", continuous: "ae91ee18", legacyCapture: "bc85085b", legacyContinuous: "8d46d982" },
  "sandbox-7-interventions": { capture: "71cdd164", snapshot: "26a2ba5e", continuous: "03277a0b", legacyCapture: "5c895c55", legacyContinuous: "6a337430" },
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
