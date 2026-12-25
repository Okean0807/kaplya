import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BLOOD_ADAPTIVE_FINGERPRINT, BLOOD_ADAPTIVE_STEPS, BLOOD_LEUKEMIA_FINGERPRINT, BLOOD_LEUKEMIA_STEPS, BLOOD_DISEASE_FINGERPRINT, BLOOD_DISEASE_STEPS, BLOOD_FINGERPRINT, BLOOD_FINGERPRINT_DT, BLOOD_FINGERPRINT_STEPS } from "./blood/baselines.ts";
import { adaptiveFingerprint, adaptiveScenario, leukemiaFingerprint, leukemiaScenario, bloodFingerprint, bloodScenario, diseaseFingerprint, diseaseScenario } from "./blood/scenario.ts";
import { fnv1a } from "./lab/hash.ts";
import { World } from "./world.ts";
import { applyCapture, capture } from "./world/persistence.ts";

/**
 * Golden master of the plasma world (Phase 22A). The water golden (world-golden.test.ts) is not touched.
 * The constant moves only in a scientific blood phase, in its own commit, with an explanation.
 */
describe("blood golden master", () => {
  it("the plasma scenario hashes to BLOOD_FINGERPRINT", () => {
    assert.equal(bloodFingerprint(), BLOOD_FINGERPRINT);
  });

  it("restored equals continuous in the plasma world", () => {
    const half = BLOOD_FINGERPRINT_STEPS / 2;
    const a = bloodScenario(half);
    const raw = JSON.stringify(capture(a));
    const b = new World(1);
    applyCapture(b, raw);
    for (let i = 0; i < half; i++) {
      a.step(BLOOD_FINGERPRINT_DT);
      b.step(BLOOD_FINGERPRINT_DT);
    }
    const continuous = fnv1a(JSON.stringify(capture(bloodScenario())));
    assert.equal(fnv1a(JSON.stringify(capture(a))), continuous);
    assert.equal(fnv1a(JSON.stringify(capture(b))), continuous);
  });

  it("the sepsis and malaria scenario hashes to BLOOD_DISEASE_FINGERPRINT", () => {
    assert.equal(diseaseFingerprint(), BLOOD_DISEASE_FINGERPRINT);
  });

  it("restored equals continuous in the middle of an infection", () => {
    const half = BLOOD_DISEASE_STEPS / 2;
    const a = diseaseScenario(half);
    const b = new World(1);
    applyCapture(b, JSON.stringify(capture(a)));
    for (let i = 0; i < half; i++) {
      a.step(BLOOD_FINGERPRINT_DT);
      b.step(BLOOD_FINGERPRINT_DT);
    }
    const continuous = fnv1a(JSON.stringify(capture(diseaseScenario())));
    assert.equal(fnv1a(JSON.stringify(capture(a))), continuous);
    assert.equal(fnv1a(JSON.stringify(capture(b))), continuous);
  });

  it("the adaptive scenario hashes to BLOOD_ADAPTIVE_FINGERPRINT", () => {
    assert.equal(adaptiveFingerprint(), BLOOD_ADAPTIVE_FINGERPRINT);
  });

  it("restored equals continuous in the middle of an adaptive answer", () => {
    const half = BLOOD_ADAPTIVE_STEPS / 2;
    const a = adaptiveScenario(half);
    const b = new World(1);
    applyCapture(b, JSON.stringify(capture(a)));
    for (let i = 0; i < half; i++) {
      a.step(BLOOD_FINGERPRINT_DT);
      b.step(BLOOD_FINGERPRINT_DT);
    }
    const continuous = fnv1a(JSON.stringify(capture(adaptiveScenario())));
    assert.equal(fnv1a(JSON.stringify(capture(a))), continuous);
    assert.equal(fnv1a(JSON.stringify(capture(b))), continuous);
  });

  it("the leukaemia scenario hashes to BLOOD_LEUKEMIA_FINGERPRINT", () => {
    assert.equal(leukemiaFingerprint(), BLOOD_LEUKEMIA_FINGERPRINT);
  });

  it("restored equals continuous in the middle of a treatment", () => {
    const half = BLOOD_LEUKEMIA_STEPS / 2;
    const a = leukemiaScenario(half);
    const b = new World(1);
    applyCapture(b, JSON.stringify(capture(a)));
    for (let i = 0; i < half; i++) {
      a.step(BLOOD_FINGERPRINT_DT);
      b.step(BLOOD_FINGERPRINT_DT);
    }
    const continuous = fnv1a(JSON.stringify(capture(leukemiaScenario())));
    assert.equal(fnv1a(JSON.stringify(capture(a))), continuous);
    assert.equal(fnv1a(JSON.stringify(capture(b))), continuous);
  });
});
