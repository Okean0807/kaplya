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

// Food chain golden master (A082-A084): the first algae are of mixed ages, bites take the body, grazers sleep when hungry and stinging
// clouds are weaker, so all five scenarios part from the first steps, laboratory-7 too. SCIENCE_FINGERPRINT moved "197a2ed2" ->
// "df69395d". No new keys in the save, `restored === continuous` holds. The verdict and the four blood baselines did not move.
// Jelly golden master (A079, A080): a venomous cell no longer suffers from the stinging clouds of its own kind, so the first jellies
// live on and all five scenarios part, the closed laboratory-7 too (it has the same jellies). The air that follows a held temperature
// (A080) acts only where a hand or a disturbance holds it. SCIENCE_FINGERPRINT = "197a2ed2" did not move, no new keys in the save,
// `restored === continuous` holds.
// Parasite golden master (A078): a parasite in water pulls on its host at 0.6 of the old rate, so hosts keep more energy from the
// first hold on and all five scenarios part, the closed laboratory-7 too. The snapshot of the sandboxes also lost the false link
// "hunter eats alga". SCIENCE_FINGERPRINT = "197a2ed2" did not move, no new keys in the save, `restored === continuous` holds.
// Runoff golden master (A077): water that runs off an open drop takes along salt, minerals, food, nitrogen and signals, so the four
// sandboxes part from the first steps; in the one with a dilution the drop ends less salty (0.365 -> 0.239). The closed laboratory-7 is
// the same to the bit, SCIENCE_FINGERPRINT = "197a2ed2" did not move, the save has no new keys and `restored === continuous` holds.
// Phase 25 golden master (A063, A064): spores have a height and sink to the glass instead of down the screen, and no cell has a
// force of its own up or down the screen. All five scenarios moved; a capture now carries `z` of every spore, and
// `restored === continuous` holds. Phase 24 hashes were pinned at SCIENCE_FINGERPRINT = "9766cee7".
// Phase 24 golden master (A059): in an open drop the gases follow the water, so O2 and CO2 of the four sandboxes differ from the first
// steps and the trajectories part. The closed laboratory-7 is the same to the bit, SCIENCE_FINGERPRINT did not move, the save format
// of a drop without the new events is the same and `restored === continuous` holds.
// Phase 23 golden master (A056): touching cells part softly instead of being thrown, so every trajectory differs from the first
// touch. The save format is the same and `restored === continuous` holds. Phase 21A hashes: SCIENCE_FINGERPRINT = "4aad15a1".
// Phase 21A golden master (A032): bacteriophages and the host genes they carry are limited to bacteria, so phages, random draws and
// trajectories differ from the first seconds. The format of a drop without the new viruses is the same, and
// `restored === continuous` still holds. The Phase 16 hashes were pinned at SCIENCE_FINGERPRINT = "35b4b337".
// Phase 16 golden master (anisotropic vertical diffusion XY explicit + Z TDMA with H_eff, nz-invariant gas exchange
// and pipette kernel, GRID_NZ = 6; A021). Previous Phase 15 hashes were pinned at SCIENCE_FINGERPRINT = "91cf7c6d"
// (GRID_NZ = 4, A020 parasite/sip C/N/P transfer);
// `legacyCapture` / `legacyContinuous` still hash capture() without the trailing stage-R `exact` block.
// `restored === continuous` holds for all five scenarios.
const GOLDEN: Record<string, Pinned> = {
  "sandbox-1": { capture: "f9a67d11", snapshot: "3a958dea", continuous: "db66c1f1", legacyCapture: "9cf3bf85", legacyContinuous: "10a3b768" },
  "sandbox-7": { capture: "4aca208a", snapshot: "2870407e", continuous: "cdb65c6f", legacyCapture: "307e1730", legacyContinuous: "1091c4f6" },
  "sandbox-42": { capture: "a63fc2f3", snapshot: "3f306549", continuous: "d8762483", legacyCapture: "c10317f7", legacyContinuous: "1adec252" },
  "laboratory-7": { capture: "5d07ac21", snapshot: "1311d17e", continuous: "2e95ddf2", legacyCapture: "eefc66f3", legacyContinuous: "afa46b96" },
  "sandbox-7-interventions": { capture: "5ff132c0", snapshot: "f396f90b", continuous: "2ad105c5", legacyCapture: "c3e8f503", legacyContinuous: "0e2b692e" },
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
