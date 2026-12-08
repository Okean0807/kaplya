import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { canonical, fnv1a } from "../sim/lab/hash.ts";
import { ENGINE, MODEL_VERSION } from "../sim/lab/model.ts";
import { SCIENCE_FINGERPRINT } from "../sim/perf/baselines.ts";
import { VERDICT_BASELINE } from "../sim/validate/baselines.ts";
import { World } from "../sim/world.ts";
import { applyEnvironmentProfile, substrateVolumeBoundsUl } from "./environment-profiles.ts";
import {
  MAX_SHARE_CODE_LENGTH,
  SHARE_SCHEMA,
  buildSharePayload,
  buildShareUrl,
  describeSharePayload,
  encodeBase64Url,
  encodeShareCode,
  extractShareCodeFromSearch,
  parseShareCode,
} from "./share-config.ts";

const BANNED_CLAIMS_RE =
  /(физически точн|реалистичн|доказывает биолог|как в природе|настоящая биолог|верифицирован|calibrated against real|true to nature|physically exact)/i;

function forgeEnvelopeCode(rawPayloadJson: string): string {
  const payload = JSON.parse(rawPayloadJson) as unknown;
  const checksum = fnv1a(canonical(payload));
  const full = canonical({ payload, checksum });
  return encodeBase64Url(new TextEncoder().encode(full));
}

describe("v1.2 share-config codes", () => {
  it("round-trips profile, scenario and preset share codes identically", () => {
    const cases = [
      buildSharePayload({
        kind: "profile",
        ref: "pond",
        substrate: "organic",
        volumeUl: 15,
        pondSubmode: "closed",
        volumeHeld: true,
        seed: 42,
      }),
      buildSharePayload({
        kind: "scenario",
        ref: "antibiotic-wave",
        substrate: "glass",
        volumeUl: 0.59,
        seed: 7,
      }),
      buildSharePayload({
        kind: "preset",
        ref: "evaporation",
        seed: 1001,
      }),
      buildSharePayload({
        kind: "preset",
        ref: "persisters-bacteria",
      }),
    ];

    for (const payload of cases) {
      const code = encodeShareCode(payload);
      assert.ok(code.length > 10 && code.length <= MAX_SHARE_CODE_LENGTH, payload.ref);
      const parsed = parseShareCode(code);
      assert.equal(parsed.ok, true, payload.ref);
      if (!parsed.ok) continue;
      assert.equal(parsed.warnings.length, 0, payload.ref);
      assert.deepEqual(parsed.payload, payload);
      assert.equal(encodeShareCode(parsed.payload), code);

      const desc = describeSharePayload(parsed.payload);
      assert.ok(desc.title.length > 0 && desc.lines.length > 0);
      assert.equal(
        BANNED_CLAIMS_RE.test(`${desc.title} ${desc.kindLabel} ${desc.reproducibilityNote}`),
        false,
      );
    }
  });

  it("extracts and parses share codes from URLs and query strings", () => {
    const payload = buildSharePayload({
      kind: "profile",
      ref: "pond",
      pondSubmode: "open",
      volumeHeld: true,
      seed: 19,
    });
    const url = buildShareUrl("https://kaplya.vercel.app/?bench=0", payload);
    const search = new URL(url).search;
    const extracted = extractShareCodeFromSearch(search);
    assert.equal(extracted, encodeShareCode(payload));

    const fromUrl = parseShareCode(url);
    assert.equal(fromUrl.ok, true);
    if (fromUrl.ok) assert.deepEqual(fromUrl.payload, payload);

    const fromQuery = parseShareCode(`?exp=${encodeShareCode(payload)}`);
    assert.equal(fromQuery.ok, true);
  });

  it("rejects oversized, malformed, tampered, proto-polluting, unknown-ref and incompatible payloads", () => {
    assert.equal(parseShareCode("").ok, false);
    const tooLong = parseShareCode("A".repeat(MAX_SHARE_CODE_LENGTH + 1));
    assert.equal(tooLong.ok, false);
    if (!tooLong.ok) assert.equal(tooLong.code, "TOO_LONG");

    for (const bad of [
      "not+valid+chars!",
      "abc",
      encodeBase64Url(new TextEncoder().encode("{bad")),
    ]) {
      const r = parseShareCode(bad);
      assert.equal(r.ok, false, bad);
      if (!r.ok) assert.equal(r.code, "INVALID");
    }

    const valid = encodeShareCode(buildSharePayload({ kind: "profile", ref: "glass-slide" }));
    const middle = Math.floor(valid.length / 2);
    const flipped = valid[middle] === "A" ? "B" : "A";
    const tampered = `${valid.slice(0, middle)}${flipped}${valid.slice(middle + 1)}`;
    const tamperRes = parseShareCode(tampered);
    assert.equal(tamperRes.ok, false);
    if (!tamperRes.ok) assert.ok(tamperRes.code === "BAD_CHECKSUM" || tamperRes.code === "INVALID");

    const unknownRefCode = forgeEnvelopeCode(
      JSON.stringify({
        v: SHARE_SCHEMA,
        kind: "profile",
        ref: "unknown-biome",
        engine: ENGINE,
        engineVersion: MODEL_VERSION.engineVersion,
        fingerprint: SCIENCE_FINGERPRINT,
        verdict: VERDICT_BASELINE,
      }),
    );
    const refRes = parseShareCode(unknownRefCode);
    assert.equal(refRes.ok, false);
    if (!refRes.ok) assert.equal(refRes.code, "INVALID");

    const protoCode = forgeEnvelopeCode(
      `{"v":"${SHARE_SCHEMA}","kind":"profile","ref":"glass-slide","engine":"${ENGINE}","engineVersion":"${MODEL_VERSION.engineVersion}","fingerprint":"${SCIENCE_FINGERPRINT}","verdict":"${VERDICT_BASELINE}","__proto__":{"polluted":true}}`,
    );
    const protoRes = parseShareCode(protoCode);
    assert.equal(protoRes.ok, false);
    if (!protoRes.ok) assert.equal(protoRes.code, "INVALID");

    const extraKeyCode = forgeEnvelopeCode(
      JSON.stringify({
        v: SHARE_SCHEMA,
        kind: "profile",
        ref: "glass-slide",
        engine: ENGINE,
        engineVersion: MODEL_VERSION.engineVersion,
        fingerprint: SCIENCE_FINGERPRINT,
        verdict: VERDICT_BASELINE,
        extraField: 123,
      }),
    );
    const extraRes = parseShareCode(extraKeyCode);
    assert.equal(extraRes.ok, false);
    if (!extraRes.ok) assert.equal(extraRes.code, "INVALID");

    const badSchemaCode = forgeEnvelopeCode(
      JSON.stringify({
        v: "kaplya-exp@99",
        kind: "profile",
        ref: "glass-slide",
        engine: ENGINE,
        engineVersion: MODEL_VERSION.engineVersion,
        fingerprint: SCIENCE_FINGERPRINT,
        verdict: VERDICT_BASELINE,
      }),
    );
    const schemaRes = parseShareCode(badSchemaCode);
    assert.equal(schemaRes.ok, false);
    if (!schemaRes.ok) assert.equal(schemaRes.code, "INCOMPATIBLE");

    const badVerCode = forgeEnvelopeCode(
      JSON.stringify({
        v: SHARE_SCHEMA,
        kind: "profile",
        ref: "glass-slide",
        engine: ENGINE,
        engineVersion: "99.0.0",
        fingerprint: SCIENCE_FINGERPRINT,
        verdict: VERDICT_BASELINE,
      }),
    );
    const verRes = parseShareCode(badVerCode);
    assert.equal(verRes.ok, false);
    if (!verRes.ok) assert.equal(verRes.code, "INCOMPATIBLE");
  });

  it("clamps out-of-range volumeUl on import with a clear warning", () => {
    const oversizedCode = forgeEnvelopeCode(
      JSON.stringify({
        v: SHARE_SCHEMA,
        kind: "profile",
        ref: "glass-slide",
        substrate: "glass",
        volumeUl: 999,
        engine: ENGINE,
        engineVersion: MODEL_VERSION.engineVersion,
        fingerprint: SCIENCE_FINGERPRINT,
        verdict: VERDICT_BASELINE,
      }),
    );
    const res = parseShareCode(oversizedCode);
    assert.equal(res.ok, true);
    if (!res.ok) return;
    const bounds = substrateVolumeBoundsUl("glass");
    assert.equal(res.payload.volumeUl, bounds.maxUl);
    assert.ok(res.warnings.length >= 1);
  });

  it("reproduces identical world evolution after decoded seed + profile across fresh Worlds", () => {
    const code = encodeShareCode(
      buildSharePayload({
        kind: "profile",
        ref: "pond",
        pondSubmode: "closed",
        volumeHeld: true,
        seed: 77,
      }),
    );
    const parsed = parseShareCode(code);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const run = () => {
      const w = new World(1);
      if (typeof parsed.payload.seed === "number") w.reseed(parsed.payload.seed);
      applyEnvironmentProfile(w, "pond", {
        resetCommunity: true,
        pondSubmode: parsed.payload.pondSubmode,
      });
      for (let i = 0; i < 20; i++) w.step(1 / 30);
      return {
        countsHash: fnv1a(canonical(w.snapshot().counts)),
        volumeUl: w.droplet.volumeUl,
      };
    };

    assert.deepEqual(run(), run());
  });

  it("keeps share-config.ts and share-panel.tsx free of unsafe APIs and banned claims", () => {
    const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
    for (const rel of ["ui/share-config.ts", "components/hud/share-panel.tsx"]) {
      const src = read(rel);
      assert.equal(
        /simRandom|Math\.random|ensureLazy|ensureGenes|countNear|\beval\(|innerHTML/.test(src),
        false,
        rel,
      );
      assert.equal(BANNED_CLAIMS_RE.test(src), false, rel);
    }
  });
});
