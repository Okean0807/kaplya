import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { envelope, nucleus, reticulum, ribosomes, segments, skeleton } from "./euk-parts.ts";
import type { Anatomy } from "./live.ts";
import { chloroplast, COLOR, golgi, mitochondrion, peroxisome, vacuole, type Spot } from "./organelles.ts";
import type { Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, type Body } from "./shape.ts";

const NUC = { x: -0.22, z: -0.06, r: 0.3 };

export function buildEukaryote(shop: Workshop, plan: CellPlan): Anatomy {
  const { seg, small } = segments(plan);
  const s = plan.seed;
  const body: Body = { x: 1, y: 0.66, z: 0.82, rod: 0, uneven: 0.035, seed: s % 17 };
  envelope(shop, body, seg, plan.wall ? "wall" : null);
  if (plan.tail) {
    const pts = Array.from({ length: 16 }, (_, i) => new THREE.Vector3(-0.96 - i * 0.075, -0.05, 0));
    shop.part = "flagellum";
    shop.zone(pts, 0.07, { outer: true });
    shop.tube(pts, 0.022, { color: COLOR.membrane, wave: 0.13, rim: 0.5 }, undefined, false, 6);
  }
  const core = nucleus(shop, NUC, s, small);
  const onSheet = reticulum(shop, NUC, plan);
  golgi(shop, { x: 0.42, z: 0.42, turn: 0.75, size: 1.05 }, s, plan.detail);

  // organelles keep to free places; the seed only turns them a little
  const jitter = (i: number) => (hash01(s * 5 + i) - 0.5) * 0.35;
  const power: Spot[] = [
    { x: 0.63, z: -0.3, turn: 0.75 },
    { x: 0.7, z: 0.1, turn: 1.45 },
    { x: 0.2, z: -0.58, turn: 0.08 },
    { x: -0.05, z: 0.55, turn: -0.15 },
    { x: -0.7, z: 0.22, turn: 1.1 },
  ];
  const leaves: Spot[] = [
    { x: -0.42, z: 0.49, turn: -0.45 },
    { x: -0.42, z: -0.54, turn: 0.4 },
    { x: 0.46, z: -0.02, turn: 1.5, size: 0.9 },
  ];
  // a green cell gives some places to chloroplasts
  const kept = plan.green ? [power[0]!, power[1]!, power[2]!, { x: 0.05, z: 0.6, turn: -0.05, size: 0.9 }] : [...power, { x: -0.52, z: -0.5, turn: 0.55 }];
  kept.forEach((p, i) => mitochondrion(shop, { ...p, y: 0.02, turn: (p.turn ?? 0) + jitter(i) * 0.6 }, s + i, small));
  if (plan.green) leaves.slice(0, 2).forEach((p, i) => chloroplast(shop, { ...p, y: 0.025, turn: (p.turn ?? 0) + jitter(i + 9) * 0.4 }, s + i, small));
  else vacuole(shop, { x: -0.36, y: 0.01, z: 0.5 }, s);
  vacuole(shop, { x: -0.78, y: -0.02, z: -0.14, size: 0.8 }, s + 4);
  for (const p of [{ x: 0.83, z: -0.12 }, { x: 0.45, z: -0.52 }, { x: 0.16, z: 0.36 }, { x: -0.62, z: 0.43 }]) peroxisome(shop, { ...p, y: 0.01 });
  const all = ribosomes(shop, body, plan, [NUC], onSheet);
  skeleton(shop, body, plan, new THREE.Vector3(0.2, -0.04, 0.26));
  shop.part = undefined;
  return {
    ...core,
    ribosomes: all,
    power: kept.map((p) => new THREE.Vector3(p.x, 0.02, p.z)),
    rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.017, out),
  };
}
