import type { SubstrateId } from "../sim/physics/surface.ts";
import { SUBSTRATE_PROFILES } from "../ui/environment-profiles.ts";
import { MODES, type MicroscopeMode } from "./microscope.ts";

/**
 * Wider than max pond footprint (~49.6 scene units at SCENE_PER_UM = 0.01),
 * so large ponds and drops stay centered on the slide plate.
 */
export const SLIDE_SPAN_3D = 72;

export type SubstratePattern2D =
  | "none"
  | "micro-dots"
  | "brushed"
  | "mineral-grain"
  | "leaf-veins"
  | "biofilm-mesh";

export type SubstrateVisualSpec = {
  id: SubstrateId;
  slideColor: number;
  slideRoughness: number;
  slideMetalness: number;
  slideOpacity: number;
  rimColor3D: number;
  rimOpacity3D: number;
  causticScale: number;
  inkRgb: readonly [number, number, number];
  tintRgb: readonly [number, number, number];
  canvas2d: {
    stageFill: string | null;
    ringStroke: string;
    rimAccent: string;
    underlayTint: string | null;
    pattern: SubstratePattern2D;
    patternStroke: string;
    patternAlpha: number;
  };
};

function specFor(
  id: SubstrateId,
  extra: Omit<
    SubstrateVisualSpec,
    "id" | "slideColor" | "slideRoughness" | "slideMetalness" | "slideOpacity" | "causticScale"
  >,
): SubstrateVisualSpec {
  const v = SUBSTRATE_PROFILES[id].visual;
  return {
    id,
    slideColor: v.slideColor,
    slideRoughness: v.slideRoughness,
    slideMetalness: v.slideMetalness,
    slideOpacity: v.slideOpacity,
    causticScale: v.causticStrength,
    ...extra,
  };
}

export const SUBSTRATE_VISUALS: Record<SubstrateId, SubstrateVisualSpec> = {
  glass: specFor("glass", {
    rimColor3D: 0xbff6ff,
    rimOpacity3D: 0.55,
    inkRgb: [0.75, 0.95, 1.0],
    tintRgb: [0.28, 0.6, 0.72],
    canvas2d: {
      stageFill: null,
      ringStroke: "rgba(215, 244, 255, 0.06)",
      rimAccent: "rgba(191, 246, 255, 0.36)",
      underlayTint: null,
      pattern: "none",
      patternStroke: "rgba(191, 246, 255, 0.16)",
      patternAlpha: 0,
    },
  }),
  plastic: specFor("plastic", {
    rimColor3D: 0xc7d2fe,
    rimOpacity3D: 0.64,
    inkRgb: [0.68, 0.74, 0.96],
    tintRgb: [0.26, 0.42, 0.66],
    canvas2d: {
      stageFill: "rgba(38, 48, 84, 0.16)",
      ringStroke: "rgba(199, 210, 254, 0.08)",
      rimAccent: "rgba(165, 180, 252, 0.44)",
      underlayTint: null,
      pattern: "micro-dots",
      patternStroke: "rgba(199, 210, 254, 0.34)",
      patternAlpha: 0.18,
    },
  }),
  metal: specFor("metal", {
    rimColor3D: 0xe2e8f0,
    rimOpacity3D: 0.68,
    inkRgb: [0.8, 0.86, 0.92],
    tintRgb: [0.34, 0.48, 0.56],
    canvas2d: {
      stageFill: "rgba(56, 68, 84, 0.18)",
      ringStroke: "rgba(226, 232, 240, 0.09)",
      rimAccent: "rgba(226, 232, 240, 0.46)",
      underlayTint: null,
      pattern: "brushed",
      patternStroke: "rgba(203, 213, 225, 0.3)",
      patternAlpha: 0.16,
    },
  }),
  mineral: specFor("mineral", {
    rimColor3D: 0xe7d9b5,
    rimOpacity3D: 0.6,
    inkRgb: [0.84, 0.77, 0.62],
    tintRgb: [0.34, 0.48, 0.44],
    canvas2d: {
      stageFill: "rgba(64, 58, 44, 0.18)",
      ringStroke: "rgba(231, 217, 181, 0.08)",
      rimAccent: "rgba(214, 197, 156, 0.46)",
      underlayTint: "rgba(92, 82, 62, 0.14)",
      pattern: "mineral-grain",
      patternStroke: "rgba(214, 197, 156, 0.34)",
      patternAlpha: 0.2,
    },
  }),
  organic: specFor("organic", {
    rimColor3D: 0xa7f3d0,
    rimOpacity3D: 0.6,
    inkRgb: [0.56, 0.88, 0.68],
    tintRgb: [0.18, 0.48, 0.36],
    canvas2d: {
      stageFill: "rgba(20, 56, 36, 0.18)",
      ringStroke: "rgba(167, 243, 208, 0.08)",
      rimAccent: "rgba(134, 239, 172, 0.44)",
      underlayTint: "rgba(32, 92, 58, 0.14)",
      pattern: "leaf-veins",
      patternStroke: "rgba(134, 239, 172, 0.32)",
      patternAlpha: 0.18,
    },
  }),
  biofilm: specFor("biofilm", {
    rimColor3D: 0xd9f99d,
    rimOpacity3D: 0.62,
    inkRgb: [0.74, 0.88, 0.46],
    tintRgb: [0.3, 0.46, 0.24],
    canvas2d: {
      stageFill: "rgba(48, 56, 22, 0.2)",
      ringStroke: "rgba(217, 249, 157, 0.09)",
      rimAccent: "rgba(190, 242, 100, 0.48)",
      underlayTint: "rgba(74, 88, 38, 0.16)",
      pattern: "biofilm-mesh",
      patternStroke: "rgba(190, 242, 100, 0.34)",
      patternAlpha: 0.2,
    },
  }),
};

export function substrateVisualOf(id: SubstrateId): SubstrateVisualSpec {
  return SUBSTRATE_VISUALS[id] ?? SUBSTRATE_VISUALS.glass;
}

function blendHex(hexA: number, hexB: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const ar = (hexA >> 16) & 0xff;
  const ag = (hexA >> 8) & 0xff;
  const ab = hexA & 0xff;
  const br = (hexB >> 16) & 0xff;
  const bg = (hexB >> 8) & 0xff;
  const bb = hexB & 0xff;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const b = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | b;
}

function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  weightB: number,
): [number, number, number] {
  const w = Math.max(0, Math.min(1, weightB));
  return [
    a[0] * (1 - w) + b[0] * w,
    a[1] * (1 - w) + b[1] * w,
    a[2] * (1 - w) + b[2] * w,
  ];
}

export function resolveSlideMaterial(
  id: SubstrateId,
  mode: MicroscopeMode,
): {
  color: number;
  roughness: number;
  metalness: number;
  opacity: number;
  rimColor: number;
  rimOpacity: number;
} {
  const spec = substrateVisualOf(id);
  if (mode === "bright") {
    return {
      color: blendHex(spec.slideColor, 0xd8eaef, 0.45),
      roughness: spec.slideRoughness,
      metalness: spec.slideMetalness * 0.5,
      opacity: Math.min(spec.slideOpacity, 0.34),
      rimColor: 0x3b5866,
      rimOpacity: 0.42,
    };
  }
  if (mode === "dark") {
    return {
      color: spec.slideColor,
      roughness: spec.slideRoughness,
      metalness: spec.slideMetalness,
      opacity: Math.min(spec.slideOpacity, 0.28),
      rimColor: spec.rimColor3D,
      rimOpacity: 0.78,
    };
  }
  if (mode === "phase") {
    return {
      color: blendHex(spec.slideColor, 0x5f6e65, 0.3),
      roughness: spec.slideRoughness,
      metalness: spec.slideMetalness * 0.7,
      opacity: Math.min(spec.slideOpacity, 0.44),
      rimColor: spec.rimColor3D,
      rimOpacity: 0.68,
    };
  }
  return {
    color: spec.slideColor,
    roughness: spec.slideRoughness,
    metalness: spec.slideMetalness,
    opacity: spec.slideOpacity,
    rimColor: spec.rimColor3D,
    rimOpacity: spec.rimOpacity3D,
  };
}

export function resolveLensVisuals(
  id: SubstrateId,
  mode: MicroscopeMode,
  causticsOn: boolean,
): {
  ink: [number, number, number];
  tint: [number, number, number];
  caustic: number;
} {
  const spec = substrateVisualOf(id);
  if (mode === "bright") {
    return {
      ink: [MODES.bright.ink[0], MODES.bright.ink[1], MODES.bright.ink[2]],
      tint: mixRgb([0.62, 0.82, 0.88], spec.tintRgb, 0.25),
      caustic: causticsOn ? spec.causticScale * 0.45 : 0,
    };
  }
  if (mode === "dark") {
    return {
      ink: mixRgb(MODES.dark.ink, spec.inkRgb, 0.25),
      tint: [spec.tintRgb[0], spec.tintRgb[1], spec.tintRgb[2]],
      caustic: causticsOn ? spec.causticScale * 0.85 : 0,
    };
  }
  if (mode === "phase") {
    return {
      ink: mixRgb(MODES.phase.ink, spec.inkRgb, 0.15),
      tint: mixRgb([0.52, 0.62, 0.56], spec.tintRgb, 0.35),
      caustic: causticsOn ? spec.causticScale * 0.5 : 0,
    };
  }
  return {
    ink: [spec.inkRgb[0], spec.inkRgb[1], spec.inkRgb[2]],
    tint: [spec.tintRgb[0], spec.tintRgb[1], spec.tintRgb[2]],
    caustic: causticsOn ? spec.causticScale : 0,
  };
}

export function resolve2DSubstrateStyle(
  id: SubstrateId,
  mode: MicroscopeMode,
): SubstrateVisualSpec["canvas2d"] {
  const base = substrateVisualOf(id).canvas2d;
  if (mode === "bright") {
    return {
      stageFill: null,
      ringStroke: "rgba(18, 42, 54, 0.16)",
      rimAccent: "rgba(18, 42, 54, 0.38)",
      underlayTint: null,
      pattern: base.pattern,
      patternStroke: "rgba(18, 42, 54, 0.22)",
      patternAlpha: base.pattern === "none" ? 0 : 0.08,
    };
  }
  if (mode === "dark") {
    return {
      stageFill: null,
      ringStroke: "rgba(215, 244, 255, 0.1)",
      rimAccent: base.rimAccent,
      underlayTint: null,
      pattern: base.pattern,
      patternStroke: base.patternStroke,
      patternAlpha: base.pattern === "none" ? 0 : 0.12,
    };
  }
  if (mode === "phase") {
    return {
      stageFill: null,
      ringStroke: "rgba(220, 236, 224, 0.14)",
      rimAccent: "rgba(220, 236, 224, 0.45)",
      underlayTint: null,
      pattern: base.pattern,
      patternStroke: "rgba(220, 236, 224, 0.24)",
      patternAlpha: base.pattern === "none" ? 0 : 0.09,
    };
  }
  return { ...base };
}
