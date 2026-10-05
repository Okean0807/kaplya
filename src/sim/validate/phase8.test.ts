import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runAudit, baselineDrift, verdictHash } from "./audit.ts";
import { VERDICT_BASELINE } from "./baselines.ts";
import { AMOUNT, div, LENGTH, MASS, mul, sameDimension, TIME } from "./dimensions.ts";
import { falseClaim } from "./registry.ts";
import { convert } from "./units.ts";
import { GOLDEN_IDS } from "./checks.ts";

describe("units and dimensions", () => {
  it("converts length and time and refuses to mix them", () => {
    const mm = convert(2500, "µm", "mm");
    const minutes = convert(120, "s", "min");
    assert.equal(mm, 2.5);
    assert.equal(minutes, 2);
    assert.equal(convert(1, "µm", "s"), null);
    assert.equal(convert(1, "µL", "mL"), 0.001);
    assert.equal(convert(101325, "Pa", "kPa"), 101.325);
    const umol = convert(2, "mmol", "µmol");
    assert.ok(umol != null && Math.abs(umol - 2000) < 1e-6);
    const kelvin = convert(20, "°C", "K");
    assert.ok(kelvin != null && Math.abs(kelvin - 293.15) < 1e-9);
    assert.equal(convert(20, "°C", "µm"), null);
    assert.equal(convert(1, "mol", "Pa"), null);
  });

  it("keeps velocity as length over time", () => {
    const velocity = div(LENGTH, TIME);
    assert.equal(sameDimension(velocity, { L: 1, M: 0, T: -1, Θ: 0, N: 0 }), true);
    assert.equal(sameDimension(velocity, div(velocity, TIME)), false);
    const force = mul(MASS, div(LENGTH, mul(TIME, TIME)));
    const diffusion = div(mul(LENGTH, LENGTH), TIME);
    const concentration = div(AMOUNT, mul(LENGTH, mul(LENGTH, LENGTH)));
    assert.equal(sameDimension(force, { L: 1, M: 1, T: -2, Θ: 0, N: 0 }), true);
    assert.equal(sameDimension(diffusion, { L: 2, M: 0, T: -1, Θ: 0, N: 0 }), true);
    assert.equal(sameDimension(concentration, { L: -3, M: 0, T: 0, Θ: 0, N: 1 }), true);
  });

  it("rejects a slogan the scorecard has not earned", () => {
    assert.equal(falseClaim("это приближение"), null);
    assert.ok(falseClaim("The pond is scientifically accurate"));
  });
});

describe("scientific audit", () => {
  const report = runAudit();

  it("keeps every golden experiment", () => {
    const ids = new Set(report.checks.map((check) => check.id));
    for (const id of GOLDEN_IDS) assert.ok(ids.has(id), id);
  });

  it("does not fail a critical check and repeats its verdicts", () => {
    const failed = report.checks.filter((check) => check.verdict === "FAIL").map((check) => check.id);
    assert.deepEqual(failed, []);
    assert.equal(verdictHash(report), verdictHash(runAudit()));
    assert.equal(baselineDrift(report), null);
    assert.equal(verdictHash(report), VERDICT_BASELINE);
  });

  it("names the approximations instead of hiding them", () => {
    const warning = new Set(report.checks.filter((check) => check.verdict === "WARNING").map((check) => check.id));
    assert.ok(warning.has("evap.magnitude"));
    assert.ok(warning.has("sediment.clock"));
    assert.ok(warning.has("ph.carbonate"));
    assert.equal(report.claim, "approximation");
    assert.match(report.text, /ПРИБЛИЖЕНИЕ/);
    assert.equal(falseClaim(report.text), null);
  });
});
