import { speciesByName } from "../sim/world/species21.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fnv1a } from "../sim/lab/hash.ts";
import { SUBSTRATES, substrateOf, type SubstrateId } from "../sim/physics/surface.ts";
import { PRESETS, World } from "../sim/world.ts";
import type { MicroscopeMode } from "../view3d/microscope.ts";
import {
  SLIDE_SPAN_3D,
  resolve2DSubstrateStyle,
  resolveLensVisuals,
  resolveSlideMaterial,
  substrateVisualOf,
} from "../view3d/substrate-visuals.ts";
import { MAX_DISTANCE_3D, presetPose3D } from "./camera-math.ts";
import {
  ENVIRONMENT_PROFILES,
  SUBSTRATE_ORDER,
  SUBSTRATE_PROFILES,
  applyEnvironmentProfile,
  applySubstrate,
  buildProfileLabControls,
  describeSubstratePhysics,
  detectPondSubmode,
  environmentProfileOf,
  isVolumeHeld,
  resolveProfileFlux,
  setVolumeHold,
  substrateContactAngleDeg,
  substrateProfileOf,
  substrateVolumeBoundsUl,
  type EnvironmentProfileId,
} from "./environment-profiles.ts";

const BANNED_CLAIMS_RE =
  /(физически точн|реалистичн|доказывает биолог|как в природе|настоящая биолог|верифицирован|calibrated against real|true to nature|physically exact)/i;

const DT = 1 / 30;

function assertBooksBalanced(w: World, label: string) {
  const c = w.conservation();
  assert.ok(Math.abs(c.water.residual) < 1e-9, `${label} water residual ${c.water.residual}`);
  assert.ok(Math.abs(c.carbon.residual) < 1e-9, `${label} carbon residual ${c.carbon.residual}`);
  assert.ok(
    Math.abs(c.nitrogen.residual) < 1e-9,
    `${label} nitrogen residual ${c.nitrogen.residual}`,
  );
  assert.ok(
    Math.abs(c.phosphorus.residual) < 1e-9,
    `${label} phosphorus residual ${c.phosphorus.residual}`,
  );
}

describe("v1.1 substrate and environment registries", () => {
  it("covers all 6 physical substrates with matching contact angles and bounds", () => {
    const coreIds = Object.keys(SUBSTRATES).sort();
    assert.deepEqual([...SUBSTRATE_ORDER].sort(), coreIds);
    assert.deepEqual(Object.keys(SUBSTRATE_PROFILES).sort(), coreIds);

    for (const id of SUBSTRATE_ORDER) {
      const profile = substrateProfileOf(id);
      const core = substrateOf(id);
      const phys = describeSubstratePhysics(id);
      const bounds = substrateVolumeBoundsUl(id);

      assert.equal(profile.id, id);
      assert.ok(
        profile.label.length > 0 && profile.shortLabel.length > 0 && profile.note.length > 0,
      );
      assert.ok(Math.abs(profile.contactAngleDeg - substrateContactAngleDeg(id)) < 1e-12);
      assert.ok(Math.abs(profile.contactAngleDeg - (core.contactAngle * 180) / Math.PI) < 1e-12);
      assert.equal(phys.adhesion, core.adhesion);
      assert.equal(phys.roughness, core.roughness);
      assert.equal(phys.hydrophobicity, core.hydrophobicity);
      assert.equal(phys.wettability, core.wettability);
      assert.ok(bounds.minUl > 0 && bounds.minUl < bounds.maxUl);
      assert.equal(BANNED_CLAIMS_RE.test(`${profile.label} ${profile.note}`), false);
    }
  });

  // PR 22E added a seventh profile, «Плазма крови»: a closed drop of the blood mode. It has no water community
  // (its cells come from `ui/blood.ts`), so only the "has pond species" checks below skip it; the six water
  // profiles are checked exactly as before, and the plasma profile has its own test.
  it("defines the 7 water profiles and the plasma profile within physical substrate volume bounds", () => {
    const expectedIds: EnvironmentProfileId[] = [
      "glass-slide",
      "leaf-dew",
      "stone-puddle",
      "plastic-bead",
      "brackish-biofilm",
      "salt-lake",
      "pond",
      "plasma",
    ];
    assert.deepEqual(
      ENVIRONMENT_PROFILES.map((p) => p.id),
      expectedIds,
    );

    const presetNames = new Set(Object.keys(PRESETS));
    for (const profile of ENVIRONMENT_PROFILES) {
      assert.equal(environmentProfileOf(profile.id).id, profile.id);
      const bounds = substrateVolumeBoundsUl(profile.substrate);
      assert.ok(
        profile.volumeUl >= bounds.minUl && profile.volumeUl <= bounds.maxUl,
        `${profile.id} volumeUl=${profile.volumeUl} outside [${bounds.minUl}, ${bounds.maxUl}]`,
      );
      if (profile.blood) assert.equal(profile.populations.length, 0);
      else assert.ok(profile.populations.length > 0);
      for (const pop of profile.populations) {
        // a species of the later catalogue (the salt lover) is found by the same look-up that sows it
        assert.ok(presetNames.has(pop.preset) || speciesByName(pop.preset), `unknown preset ${pop.preset}`);
        assert.ok(pop.count > 0);
      }
      const text = `${profile.label} ${profile.shortLabel} ${profile.tagline} ${profile.description}`;
      assert.equal(BANNED_CLAIMS_RE.test(text), false, `banned phrase in ${profile.id}`);
    }
  });
});

describe("v1.1 applySubstrate", () => {
  it("switches across all 6 substrates preserving volumeUl, RNG, journal, and MatterBooks", () => {
    const w = new World(11);
    w.adoptVolume(1.19, true);
    w.applyLabControls({ substrate: "glass", volumeUl: 1.0, book: false });
    const startVol = w.droplet.volumeUl;
    assert.ok(Math.abs(startVol - 1.0) < 1e-6);

    w.logLab("marker", "keep-journal");
    const rngBefore = w.rng.state;
    const journalLenBefore = w.labJournal().length;

    for (const id of SUBSTRATE_ORDER) {
      const res = applySubstrate(w, id);
      assert.equal(res.substrate, id);
      assert.equal(res.clamped, false);
      assert.ok(Math.abs(res.volumeUl - startVol) < 1e-6, `${id} volume drift ${res.volumeUl}`);
      assert.ok(
        Math.abs(res.contactAngleDeg - substrateContactAngleDeg(id)) < 1e-6,
        `${id} contactAngleDeg ${res.contactAngleDeg}`,
      );
      assert.equal(w.snapshot().physics.substrate, id);
      assert.equal(w.chemicals.lazy, null);
      assertBooksBalanced(w, `applySubstrate(${id})`);
    }

    assert.equal(w.rng.state, rngBefore);
    assert.equal(w.labJournal().length, journalLenBefore);
  });

  it("clamps oversized volume smoothly when moving from mineral to biofilm without conservation residual", () => {
    const w = new World(17);
    const biofilmBounds = substrateVolumeBoundsUl("biofilm");
    const oversizedUl = biofilmBounds.maxUl + 5;
    applySubstrate(w, "mineral");
    w.applyLabControls({
      substrate: "mineral",
      contactAngleDeg: substrateContactAngleDeg("mineral"),
      volumeUl: oversizedUl,
      book: false,
    });
    assert.ok(Math.abs(w.droplet.volumeUl - oversizedUl) < 1e-4);

    const res = applySubstrate(w, "biofilm");
    assert.equal(res.substrate, "biofilm");
    assert.equal(res.clamped, true);
    assert.ok(Math.abs(res.volumeUl - biofilmBounds.maxUl) < 1e-5);
    assertBooksBalanced(w, "mineral->biofilm clamp");
  });
});

describe("v1.1 applyEnvironmentProfile and Microaquarium / Pond mode", () => {
  it("applies the plasma profile as a closed blood drop and leaves it for a water profile without trace", () => {
    const w = new World(23);
    const res = applyEnvironmentProfile(w, "plasma");
    assert.equal(res.profileId, "plasma");
    assert.ok(w.blood);
    assert.equal(w.mode, "laboratory");
    assert.equal(w.protocolLock, true);
    assert.equal(w.exchange, "closed");
    assert.ok(w.orgs.some((o) => o.form === "erythrocyte"));
    assertBooksBalanced(w, "profile:plasma");

    const back = applyEnvironmentProfile(w, "glass-slide", { resetCommunity: false });
    assert.equal(w.blood, null);
    assert.equal(back.resetCommunity, true);
    assert.equal(w.mode, "sandbox");
    assert.equal(w.protocolLock, false);
    assert.ok(w.orgs.every((o) => o.form !== "erythrocyte"));
    assert.ok(w.living() > 0);
    assertBooksBalanced(w, "plasma->glass-slide");
  });

  it("applies every profile cleanly with community reset and balanced ledgers", () => {
    // water profiles; the plasma one is covered above (it is a closed laboratory drop, not a sandbox)
    for (const profile of ENVIRONMENT_PROFILES.filter((p) => !p.blood)) {
      const w = new World(23);
      const res = applyEnvironmentProfile(w, profile.id, { resetCommunity: true });

      assert.equal(res.profileId, profile.id);
      assert.equal(res.substrate, profile.substrate);
      assert.ok(Math.abs(res.volumeUl - profile.volumeUl) < 1e-5);
      assert.ok(Math.abs(res.contactAngleDeg - substrateContactAngleDeg(profile.substrate)) < 1e-6);
      assert.equal(res.resetCommunity, true);
      assert.equal(res.volumeHeld, profile.holdVolume);
      assert.equal(w.mode, "sandbox");
      assert.equal(w.exchange, "open");
      assert.equal(w.birthCap, profile.birthCap);
      assert.deepEqual(w.flux, resolveProfileFlux(profile, res.pondSubmode));
      assert.ok(w.living() > 0);
      assert.equal(w.chemicals.lazy, null);
      assertBooksBalanced(w, `profile:${profile.id}`);
    }
  });

  it("supports non-destructive profile adaptation (resetCommunity: false) without touching RNG or living cells", () => {
    const w = new World(31);
    for (let i = 0; i < 20; i++) w.step(DT);
    w.logLab("note", "preserve-me");

    const livingIdsBefore = w.orgs.filter((o) => !o.dead).map((o) => o.id);
    const rngBefore = w.rng.state;
    const journalLenBefore = w.labJournal().length;

    const pondProfile = environmentProfileOf("pond");
    const nonResetControls = buildProfileLabControls(pondProfile, false);
    assert.equal(nonResetControls.book, false);
    assert.equal(nonResetControls.populations, undefined);

    const res = applyEnvironmentProfile(w, "pond", {
      resetCommunity: false,
      pondSubmode: "closed",
    });
    assert.equal(res.resetCommunity, false);
    assert.equal(res.pondSubmode, "closed");
    assert.deepEqual(
      w.orgs.filter((o) => !o.dead).map((o) => o.id),
      livingIdsBefore,
    );
    assert.equal(w.rng.state, rngBefore);
    assert.equal(w.labJournal().length, journalLenBefore);
    assert.equal(w.substrate, "mineral");
    assert.ok(Math.abs(w.droplet.volumeUl - pondProfile.volumeUl) < 1e-5);
    assertBooksBalanced(w, "pond non-reset");
  });

  it("holds pond volume beyond 9s skyHold window while preserving O2/CO2 gas exchange in open and closed submodes", () => {
    for (const submode of ["open", "closed"] as const) {
      const w = new World(41);
      const res = applyEnvironmentProfile(w, "pond", {
        resetCommunity: true,
        pondSubmode: submode,
      });
      assert.equal(res.pondSubmode, submode);
      assert.equal(res.volumeHeld, true);
      assert.equal(isVolumeHeld(w), true);
      assert.equal(detectPondSubmode(w), submode);
      assert.equal(w.flux.gasExchange, true);
      assert.equal(w.flux.rainInput, 0);
      assert.equal(w.flux.organismInput, 0);
      assert.equal(w.flux.nutrientInput, submode === "open" ? 1 : 0);
      assert.equal(w.simulationAssist, submode === "open");
      assert.ok(Math.abs(w.exposure - (submode === "closed" ? 0.08 : 0.35)) < 1e-12);

      const initialVol = w.droplet.volumeUl;
      // 450 steps at 1/30s = 15 sim-seconds (strictly past the 9s holdSky("vol") horizon).
      for (let i = 0; i < 450; i++) w.step(DT);
      assert.ok(
        Math.abs(w.droplet.volumeUl - initialVol) < 1e-9,
        `${submode} pond volume drifted from ${initialVol} to ${w.droplet.volumeUl}`,
      );
      assert.ok(Math.abs(w.waterAudit()) < 1e-9, `${submode} water residual ${w.waterAudit()}`);

      // Verify O2 atmospheric gas exchange works even when rainInput = 0 (and nutrientInput = 0 in closed mode).
      w.chemicals.oxygen.scaleToMean(0.2);
      const savedBeforeGas = JSON.stringify(w.capture());
      const noGas = new World(998);
      assert.equal(noGas.applyCapture(savedBeforeGas), true);
      noGas.flux.gasExchange = false;

      const o2Before = w.chemicals.oxygen.mean();
      for (let i = 0; i < 120; i++) {
        w.step(DT);
        noGas.step(DT);
      }
      const o2After = w.chemicals.oxygen.mean();
      const o2NoGasAfter = noGas.chemicals.oxygen.mean();
      assert.ok(
        o2After > o2Before && o2After > o2NoGasAfter + 0.003,
        `${submode} O2 gas exchange failed: before=${o2Before}, after=${o2After}, noGas=${o2NoGasAfter}`,
      );
    }
  });

  it("toggles volume hold cleanly via setVolumeHold without advancing RNG", () => {
    const w = new World(53);
    applyEnvironmentProfile(w, "glass-slide", { resetCommunity: true });
    assert.equal(isVolumeHeld(w), false);

    const rngBefore = w.rng.state;
    setVolumeHold(w, true);
    assert.equal(w.flux.rainInput, 0);
    assert.equal(isVolumeHeld(w), true);
    setVolumeHold(w, false);
    assert.equal(w.flux.rainInput, 1);
    assert.equal(isVolumeHeld(w), false);
    assert.equal(w.rng.state, rngBefore);
  });

  it("supports exact save/resume continuation (capture -> applyCapture) after environment profiles", () => {
    const cases: Array<{ id: EnvironmentProfileId; pondSubmode?: "open" | "closed" }> = [
      { id: "pond", pondSubmode: "open" },
      { id: "pond", pondSubmode: "closed" },
      { id: "brackish-biofilm" },
      { id: "plastic-bead" },
    ];

    for (const c of cases) {
      const a = new World(67);
      applyEnvironmentProfile(a, c.id, { resetCommunity: true, pondSubmode: c.pondSubmode });
      for (let i = 0; i < 30; i++) a.step(DT);

      const saved = JSON.stringify(a.capture());
      const b = new World(999);
      assert.equal(b.applyCapture(saved), true);

      for (let i = 0; i < 60; i++) {
        a.step(DT);
        b.step(DT);
      }

      const hashA = fnv1a(JSON.stringify(a.capture()));
      const hashB = fnv1a(JSON.stringify(b.capture()));
      assert.equal(hashA, hashB, `exact resume mismatch for ${c.id} (${c.pondSubmode ?? "-"})`);
    }
  });
});

describe("v1.1 static read-only & purity audit", () => {
  it("keeps environment-profiles.ts free of RNG, lazy-field creation, DOM APIs, and banned claims", () => {
    const src = readFileSync(new URL("./environment-profiles.ts", import.meta.url), "utf8");
    for (const forbidden of [
      "simRandom",
      "ensureLazy",
      "Math.random",
      "window",
      "document",
      "localStorage",
    ]) {
      assert.equal(src.includes(forbidden), false, `forbidden symbol ${forbidden} found`);
    }
    assert.equal(BANNED_CLAIMS_RE.test(src), false, "banned falseClaim wording found");

    // Ensure every SubstrateId key is strictly typed against core SubstrateId.
    const checkIds: SubstrateId[] = [...SUBSTRATE_ORDER];
    assert.equal(checkIds.length, 6);
  });

  it("assigns distinct 2D/3D visuals per substrate, preserves brightfield legibility, and keeps render.ts pure", () => {
    const slideColors = new Set<number>();
    const patterns = new Set<string>();
    const modes: readonly MicroscopeMode[] = ["sky", "bright", "dark", "phase"];

    assert.ok(SLIDE_SPAN_3D >= 60);

    for (const id of SUBSTRATE_ORDER) {
      const spec = substrateVisualOf(id);
      slideColors.add(spec.slideColor);
      patterns.add(spec.canvas2d.pattern);

      const brightLens = resolveLensVisuals(id, "bright", true);
      assert.ok(
        brightLens.ink[0] < 0.3 && brightLens.ink[1] < 0.4,
        `${id} bright ink must stay dark`,
      );

      const bright2D = resolve2DSubstrateStyle(id, "bright");
      assert.equal(bright2D.stageFill, null);
      assert.equal(bright2D.underlayTint, null);

      for (const m of modes) {
        assert.equal(resolveLensVisuals(id, m, false).caustic, 0);
        const slideMat = resolveSlideMaterial(id, m);
        assert.ok(slideMat.opacity > 0 && slideMat.opacity <= 1);
      }
    }

    assert.equal(slideColors.size, 6);
    assert.equal(patterns.size, 6);

    for (const rel of ["../view3d/substrate-visuals.ts", "../sim/render.ts"]) {
      const src = readFileSync(new URL(rel, import.meta.url), "utf8");
      for (const forbidden of ["simRandom", "ensureLazy", "Math.random"]) {
        assert.equal(src.includes(forbidden), false, `forbidden ${forbidden} in ${rel}`);
      }
    }
  });

  it("supports unclamped 15 uL pond camera distance and keeps Step 3 UI components pure", () => {
    assert.ok(MAX_DISTANCE_3D >= 100);
    const pose = presetPose3D("iso", 88);
    const dist = Math.hypot(
      pose.position.x - pose.target.x,
      pose.position.y - pose.target.y,
      pose.position.z - pose.target.z,
    );
    assert.ok(Math.abs(dist - 88) < 1e-6, `expected unclamped distance ~88, got ${dist}`);

    for (const rel of [
      "../components/drawers/droplet-size-panel.tsx",
      "../components/drawers/environment-drawer.tsx",
      "../components/hud/top-hud.tsx",
      "../components/droplet-app.tsx",
    ]) {
      const src = readFileSync(new URL(rel, import.meta.url), "utf8");
      assert.equal(BANNED_CLAIMS_RE.test(src), false, `banned claim in ${rel}`);
      for (const forbidden of ["simRandom", "ensureLazy"]) {
        assert.equal(src.includes(forbidden), false, `forbidden ${forbidden} in ${rel}`);
      }
    }
  });
});
