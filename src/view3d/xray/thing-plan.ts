import * as THREE from "three";
import { lookOf, type Thing, type ThingLook } from "../../ui/xray-target.ts";
import type { ThingFacts } from "../../ui/xray-things.ts";
import type { QualityLevel } from "../quality.ts";
import { DETAIL } from "./plan.ts";

export type ThingPlan = { thing: ThingLook; seed: number; hue: number; complex: boolean; detail: number; /** A particle of the blood: draw antibody marks on its spikes. */ antibody?: boolean };

/** Numbers of the model that the drawing follows. */
export type ThingVisual = {
  /** Share of the life that is left; a free virus has no such limit. */
  left: number;
  /** Ripeness of a spore. */
  ripe: number;
  store: number;
  /** Blood virus only: share of the spikes that antibody holds. */
  antibody?: number;
};

/** Moving parts of a thing. `inject` plays the drawn sting of a virus, 0..1. */
export type ThingParts = { follow?: (v: ThingVisual) => void; turn?: (seconds: number) => void; inject?: (p: number) => void };

export function thingPlanOf(t: Thing, seed: number, level: QualityLevel, facts?: ThingFacts): ThingPlan {
  const hue = t.kind === "phage" || t.kind === "particle" ? 330 : t.kind === "spore" ? t.item.genome.hue : t.item.hue;
  const antibody = facts?.kind === "particle" && facts.cover > 0.02;
  // a particle without antibody is drawn as a bare envelope virus
  return { thing: t.kind === "particle" && !antibody ? "enveloped" : lookOf(t), seed, hue: Math.round(hue), complex: t.kind === "spore" && t.item.domain === "eukaryote", detail: DETAIL[level], ...(antibody ? { antibody } : {}) };
}

export function thingVisualOf(f: ThingFacts): ThingVisual {
  if (f.kind === "phage") return { left: 1, ripe: 1, store: 1 };
  if (f.kind === "particle") return { left: 1, ripe: 1, store: 1, antibody: f.cover };
  if (f.kind === "spore") return { left: f.left, ripe: f.ripe, store: f.carbon > 0 ? 1 : 0 };
  return { left: f.left, ripe: 1, store: 1 };
}

export const hueColor = (hue: number, s = 0.62, l = 0.6) => new THREE.Color().setHSL((((hue % 360) + 360) % 360) / 360, s, l).getHex();
