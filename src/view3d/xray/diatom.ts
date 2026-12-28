import * as THREE from "three";
import { envelope, nucleus, reticulum, ribosomes, segments } from "./euk-parts.ts";
import type { Anatomy } from "./live.ts";
import { chloroplast, golgi, mitochondrion, peroxisome, type Spot } from "./organelles.ts";
import { place, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, outline, rimGeometry, shellGeometry, type Arc, type Body } from "./shape.ts";

const NUC = { x: 0, z: 0, r: 0.17 };
const GLASS = 0xd3efff;
/** Halves of the box: the larger one overlaps the smaller at both ends. */
const HALVES: readonly { arc: Arc; from: number; to: number }[] = [
  { arc: [-Math.PI - 0.12, 0.12], from: -0.098, to: -0.058 },
  { arc: [-0.1, Math.PI + 0.1], from: -0.05, to: -0.01 },
];

/** A photosynthetic cell without spores: a boat-like alga in a glass box of two halves. */
export function buildDiatom(shop: Workshop, plan: CellPlan): Anatomy {
  const { seg, small } = segments(plan);
  const s = plan.seed;
  // pointed ends, as a boat has
  const body: Body = { x: 0.94, y: 0.36, z: 0.4, rod: 0, uneven: 0, seed: 0, arms: [{ a: 0, wide: 0.2, grow: 0.08 }, { a: Math.PI, wide: 0.2, grow: 0.08 }] };
  envelope(shop, body, seg, null);

  shop.part = "frustule";
  shop.zone(outline(body, -0.05, 72), 0.045, { closed: true, outer: true });
  shop.zone([new THREE.Vector3(-0.5, -0.1, 0), new THREE.Vector3(0.5, -0.1, 0)], 0.4, { outer: true, rank: 0.96 });
  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (const { arc, from, to } of HALVES) {
    shop.mesh(shellGeometry(body, from, seg, 0, arc), { color: GLASS, opacity: 0.3, rim: 1, rough: 0.08 });
    shop.mesh(rimGeometry(body, from, to, 0.004, seg, arc), { color: GLASS, glow: 0.35, rough: 0.1 });
    // ribs across the glass, with pores between them
    const ribs: THREE.Matrix4[] = [];
    const pores: THREE.Matrix4[] = [];
    const n = Math.round(46 * (0.5 + plan.detail * 0.5));
    for (let i = 0; i <= n; i++) {
      const a = arc[0] + ((i + 0.5) / (n + 1)) * (arc[1] - arc[0]);
      bodyPoint(body, Math.cos(a), 0, Math.sin(a), (from + to) / 2, v);
      ribs.push(place(v.x, 0.005, v.z));
      for (const dy of [-0.25, -0.5, -0.75]) {
        const c = Math.sqrt(1 - dy * dy);
        bodyPoint(body, Math.cos(a) * c, dy, Math.sin(a) * c, from - 0.002, w);
        pores.push(place(w.x, w.y, w.z));
      }
    }
    shop.many(new THREE.SphereGeometry(0.0125, 7, 5), { color: 0x2f7b96, glow: 0.05 }, ribs);
    shop.many(new THREE.SphereGeometry(0.0155, 6, 5), { color: 0xeafaff, glow: 0.3 }, pores);
  }

  const core = nucleus(shop, NUC, s, small);
  const onSheet = reticulum(shop, NUC, plan, 2, [-0.8, 0.8]);
  golgi(shop, { x: -0.27, z: 0.02, turn: -1.5, size: 0.55 }, s, plan.detail);
  // two green plates on each side; in life they are golden brown
  const leaves: Spot[] = [
    { x: 0.42, z: -0.19, turn: -0.18, size: 0.95 },
    { x: 0.42, z: 0.19, turn: 0.18, size: 0.95 },
    { x: -0.46, z: -0.18, turn: 0.18, size: 0.95 },
    { x: -0.46, z: 0.18, turn: -0.18, size: 0.95 },
  ];
  if (plan.green) leaves.forEach((p, i) => chloroplast(shop, { ...p, y: 0.02 }, s + i, small));
  const power: Spot[] = [
    { x: 0.04, z: 0.27, turn: 0, size: 0.6 },
    { x: -0.04, z: -0.27, turn: 0, size: 0.6 },
    { x: 0.72, z: 0, turn: 0, size: 0.62 },
  ];
  power.forEach((p, i) => mitochondrion(shop, { ...p, y: 0.02 }, s + i, small));
  peroxisome(shop, { x: 0.36, y: 0.01, z: 0, size: 0.7 });
  const drops = [
    [-0.7, 0, 1],
    [-0.46, 0, 0.7],
    [0.54, 0, 0.55],
  ].map(([x, z, k]) => place(x!, 0, z!, k!));
  drops.forEach((m, k) => {
    shop.startPiece("oil", k);
    shop.zone([new THREE.Vector3().setFromMatrixPosition(m)], 0.075 * m.elements[0]!, { rank: 0.03 });
    shop.many(new THREE.SphereGeometry(0.075, 24, 18), { color: 0xffc845, rim: 0.7, rough: 0.12, glow: 0.12 }, [m]);
  });
  const all = ribosomes(shop, body, plan, [NUC], onSheet);
  shop.part = undefined;
  return { ...core, ribosomes: all, power: power.map((p) => new THREE.Vector3(p.x, 0.02, p.z)), rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.017, out) };
}
