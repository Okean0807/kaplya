import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { envelope, nucleus, reticulum, ribosomes, segments } from "./euk-parts.ts";
import type { Anatomy } from "./live.ts";
import { COLOR, golgi, mitochondrion, peroxisome, type Spot } from "./organelles.ts";
import { place, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, rimGeometry, shellGeometry, type Arc, type Body } from "./shape.ts";

const NUC = { x: 0.2, z: -0.02, r: 0.2 };
/** The chloroplast is one deep cup, open to the front. */
const CUP: Arc = [0.75, Math.PI * 2 - 0.75];
const CUP_IN = 0.07;
const CUP_OUT = 0.33;

/** A round green alga that makes spores. */
export function buildAlga(shop: Workshop, plan: CellPlan): Anatomy {
  const { seg, small } = segments(plan);
  const s = plan.seed;
  const body: Body = { x: 0.88, y: 0.76, z: 0.86, rod: 0, uneven: 0.012, seed: s % 17 };
  envelope(shop, body, seg, plan.wall ? "wall" : null);

  shop.part = "chloroplast";
  const middle = (CUP_IN + CUP_OUT) / 2;
  const along = (inset: number, count: number) => Array.from({ length: count }, (_, i) => CUP[0] + (i / (count - 1)) * (CUP[1] - CUP[0])).map((a) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), inset));
  const line = along(middle, 40);
  shop.zone(line, 0.12);
  const leaf = (color: number, glow: number) => ({ color, glow, channel: "leaf" as const });
  shop.mesh(shellGeometry(body, CUP_IN, 72, 0, CUP), { ...leaf(COLOR.leaf, 0.06), rim: 0.45 });
  shop.mesh(shellGeometry(body, CUP_OUT, 72, 0, CUP), { ...leaf(COLOR.leaf, 0.06), rim: 0.2 });
  shop.mesh(rimGeometry(body, CUP_IN, CUP_OUT, -0.012, seg, CUP), { ...leaf(COLOR.leafIn, 0.12), rough: 0.8 });
  for (const inset of [CUP_IN, CUP_OUT - 0.018]) shop.mesh(rimGeometry(body, inset, inset + 0.018, 0.004, seg, CUP), leaf(COLOR.leafLight, 0.22));
  for (const k of [1, 2, 3, 4]) shop.mesh(rimGeometry(body, CUP_IN + k * 0.052, CUP_IN + k * 0.052 + 0.009, 0, seg, CUP), leaf(COLOR.grana, 0.15));
  // round lips of the cup
  const lips = [line[0]!, line.at(-1)!].map((p) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(p.z, p.x)), new THREE.Vector3((CUP_OUT - CUP_IN) / 2, 0.05, 0.05)));
  shop.many(new THREE.SphereGeometry(1, 20, 14), { ...leaf(COLOR.leaf, 0.08), rim: 0.4 }, lips);
  const discs: THREE.Matrix4[] = [];
  const stacks = 20;
  for (let i = 0; i < stacks; i++) {
    const a = CUP[0] + 0.1 + (i / (stacks - 1)) * (CUP[1] - CUP[0] - 0.2);
    const p = bodyPoint(body, Math.cos(a), 0, Math.sin(a), CUP_IN + (i % 2 ? 0.075 : 0.18));
    for (let k = 0; k < 4; k++) discs.push(place(p.x, -0.012 + k * 0.012, p.z));
  }
  shop.many(new THREE.CylinderGeometry(0.036, 0.036, 0.0082, 16), { color: COLOR.grana, glow: 0.14, channel: "leaf" }, discs);

  // starch in the bottom of the cup
  const stores = [
    [-0.4, 0.0, 1.35],
    [-0.31, 0.17, 1],
    [-0.31, -0.18, 1.1],
    [-0.14, 0.3, 0.8],
  ].map(([x, z, k]) => place(x!, 0, z!, k! * (0.9 + hash01(s + k!) * 0.2)));
  stores.forEach((m, k) => {
    shop.startPiece("granules", k);
    shop.zone([new THREE.Vector3().setFromMatrixPosition(m)], 0.06);
    shop.many(new THREE.SphereGeometry(0.05, 20, 14), { color: COLOR.granule, rim: 0.5, rough: 0.3 }, [m]);
  });

  const core = nucleus(shop, NUC, s, small);
  const onSheet = reticulum(shop, NUC, plan, 2, [2.2, 4]);
  golgi(shop, { x: 0.5, z: 0.14, turn: 1.3, size: 0.6 }, s, plan.detail);
  const power: Spot[] = [
    { x: 0.62, z: -0.16, turn: 1.3, size: 0.65 },
    { x: 0.2, z: 0.3, turn: 0.2, size: 0.65 },
    { x: 0.14, z: -0.34, turn: -0.2, size: 0.65 },
  ];
  power.forEach((p, i) => mitochondrion(shop, { ...p, y: 0.02 }, s + i, small));
  peroxisome(shop, { x: 0.68, y: 0.01, z: 0.12, size: 0.75 });
  const free = ribosomes(shop, { ...body, x: 0.5, z: 0.48 }, plan, [NUC], onSheet);
  shop.part = undefined;
  return { ...core, ribosomes: free, power: power.map((p) => new THREE.Vector3(p.x, 0.02, p.z)), rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.017, out) };
}
