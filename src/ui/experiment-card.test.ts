import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { canonical, fnv1a } from "../sim/lab/hash.ts";
import { SCIENCE_FINGERPRINT } from "../sim/perf/baselines.ts";
import { VERDICT_BASELINE } from "../sim/validate/baselines.ts";
import { World } from "../sim/world.ts";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  buildExperimentCardData,
  escapeXml,
  formatExperimentReport,
  renderExperimentCardSvg,
  renderExperimentCardToCanvas,
  type CardCanvasContext,
} from "./experiment-card.ts";
import { buildSharePayload, encodeShareCode } from "./share-config.ts";

const BANNED_CLAIMS_RE =
  /(физически точн|реалистичн|доказывает биолог|как в природе|настоящая биолог|верифицирован|calibrated against real|true to nature|physically exact)/i;

function createMockCanvasCtx(): { ctx: CardCanvasContext; texts: string[]; rects: number } {
  const texts: string[] = [];
  let rects = 0;
  const ctx: CardCanvasContext = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    fillRect() {
      rects++;
    },
    strokeRect() {
      rects++;
    },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fillText(text: string) {
      texts.push(text);
    },
  };
  return {
    ctx,
    texts,
    get rects() {
      return rects;
    },
  };
}

describe("v1.2 experiment card", () => {
  it("builds ExperimentCardData strictly read-only without changing World.snapshot()", () => {
    const w = new World(13);
    const snapBefore = w.snapshot();
    const digestOf = (snap: typeof snapBefore) => {
      const { pace: _pace, ...rest } = snap;
      void _pace;
      return fnv1a(canonical(rest));
    };
    const hashBefore = digestOf(snapBefore);
    const captureBefore = fnv1a(JSON.stringify(w.capture()));
    const rngBefore = w.rng.state;

    const payload = buildSharePayload({
      kind: "profile",
      ref: "glass-slide",
      substrate: snapBefore.physics.substrate,
      volumeUl: w.droplet.volumeUl,
      seed: 13,
    });
    const code = encodeShareCode(payload);
    const card = buildExperimentCardData({
      snap: snapBefore,
      droplet: w.droplet,
      sharePayload: payload,
      shareCode: code,
      activeProfileId: "glass-slide",
      volumeHeld: false,
    });

    const hashAfter = digestOf(w.snapshot());
    assert.equal(hashAfter, hashBefore);
    assert.equal(fnv1a(JSON.stringify(w.capture())), captureBefore);
    assert.equal(w.rng.state, rngBefore);
    assert.equal(card.fingerprint, SCIENCE_FINGERPRINT);
    assert.equal(card.verdict, VERDICT_BASELINE);
    assert.equal(card.modelStatus, "ПРИБЛИЖЕНИЕ");
    assert.equal(card.shareCode, code);
  });

  it("renders valid SVG with baselines and safely escapes XML meta-characters", () => {
    assert.equal(escapeXml(`<a&b>"'`), "&lt;a&amp;b&gt;&quot;&#39;");

    const w = new World(13);
    const payload = buildSharePayload({ kind: "profile", ref: "pond", seed: 5 });
    const card = buildExperimentCardData({
      snap: w.snapshot(),
      droplet: w.droplet,
      sharePayload: payload,
      shareCode: encodeShareCode(payload),
      activeScenarioTitle: 'Тест <"медь"> & соль',
      scenarioProgress: {
        status: "won",
        elapsedS: 90,
        timeFraction: 1,
        aliveFraction: 0.72,
        firedLabels: [],
        nextLabel: null,
      },
    });

    const svg = renderExperimentCardSvg(card);
    assert.ok(svg.startsWith("<svg ") && svg.endsWith("</svg>"));
    assert.ok(svg.includes(`width="${CARD_WIDTH}" height="${CARD_HEIGHT}"`));
    assert.ok(svg.includes(SCIENCE_FINGERPRINT));
    assert.ok(svg.includes(VERDICT_BASELINE));
    assert.ok(svg.includes("ПРИБЛИЖЕНИЕ"));
    assert.ok(svg.includes("&lt;&quot;медь&quot;&gt; &amp; соль"));
    assert.equal(svg.includes('<"медь">'), false);
  });

  it("draws onto Canvas 2D mock and builds text report cleanly", () => {
    const w = new World(13);
    const payload = buildSharePayload({
      kind: "profile",
      ref: "leaf-dew",
      substrate: "organic",
      volumeUl: 0.45,
      seed: 13,
    });
    const code = encodeShareCode(payload);
    const card = buildExperimentCardData({
      snap: w.snapshot(),
      droplet: w.droplet,
      sharePayload: payload,
      shareCode: code,
      activeProfileId: "leaf-dew",
    });

    const mock = createMockCanvasCtx();
    assert.doesNotThrow(() => renderExperimentCardToCanvas(mock.ctx, card));
    const joined = mock.texts.join("\n");
    assert.ok(mock.rects > 6);
    assert.ok(joined.includes(card.title));
    assert.ok(joined.includes(SCIENCE_FINGERPRINT));
    assert.ok(joined.includes(VERDICT_BASELINE));

    const report = formatExperimentReport(card);
    assert.ok(report.includes(SCIENCE_FINGERPRINT));
    assert.ok(report.includes(VERDICT_BASELINE));
    assert.ok(report.includes("ПРИБЛИЖЕНИЕ"));
    assert.ok(report.includes(code));
    assert.equal(BANNED_CLAIMS_RE.test(report), false);
  });

  it("keeps experiment-card.ts free of RNG, lazy fields and banned claims", () => {
    const src = readFileSync(new URL("./experiment-card.ts", import.meta.url), "utf8");
    assert.equal(/simRandom|Math\.random|ensureLazy|ensureGenes|countNear/.test(src), false);
    assert.equal(BANNED_CLAIMS_RE.test(src), false);
  });
});
