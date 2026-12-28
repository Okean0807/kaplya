import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { envelope, ribosomes, segments, waterPump } from "./euk-parts.ts";
import type { Anatomy } from "./live.ts";
import { chloroplast, COLOR, golgi, mitochondrion, peroxisome, tangle, vacuole, type Spot } from "./organelles.ts";
import { sectors, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, discGeometry, outline, rimGeometry, shellGeometry, type Body } from "./shape.ts";

/** Middle of the mouth groove, angle of the section. */
const MOUTH = 1.0;

/** A slipper-like filter feeder: hairs all over, a mouth groove, two nuclei of different size, water pumps at both ends. */
export function buildCiliate(shop: Workshop, plan: CellPlan): Anatomy {
  const { small } = segments(plan);
  const seg = plan.detail < 0.5 ? 90 : 160;
  const s = plan.seed;
  const body: Body = { x: 1, y: 0.42, z: 0.5, rod: 0, uneven: 0.015, seed: s % 17, arms: [{ a: MOUTH, wide: 0.3, grow: -0.32 }, { a: Math.PI, wide: 0.5, grow: 0.05 }] };
  envelope(shop, body, seg, plan.wall ? "film" : null);
  const v = new THREE.Vector3();
  const rim = (a: number, inset: number) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), inset);

  // hairs: a row along the cut and rows over the shell

  const hairs: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const put = (at: THREE.Vector3, out: THREE.Vector3, len: number) => hairs.push(new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromUnitVectors(up, out.normalize()), new THREE.Vector3(1, len, 1)));
  const around = Math.round(150 * (0.5 + plan.detail * 0.5));
  for (let i = 0; i < around; i++) {
    const a = (i / around) * Math.PI * 2;
    put(rim(a, 0), rim(a, -0.02).sub(rim(a, 0)), 0.15);
  }
  const rows = Math.round(520 * plan.detail);
  for (let i = 0; i < rows; i++) {
    const y = -0.08 - ((i + 0.5) / rows) * 0.9;
    const a = i * 2.39996;
    const c = Math.sqrt(1 - y * y);
    bodyPoint(body, Math.cos(a) * c, y, Math.sin(a) * c, 0, v);
    put(v.clone(), new THREE.Vector3(v.x / body.x ** 2, v.y / body.y ** 2, v.z / body.z ** 2), 0.12);
  }
  // in life the hairs are far thinner
  const hair = new THREE.CylinderGeometry(0.0022, 0.0048, 1, 5, 4).translate(0, 0.5, 0);
  sectors(hairs, (m) => new THREE.Vector3().setFromMatrixPosition(m), body.z / body.x).forEach((group, k) => {
    shop.startPiece("cilia", k);
    // the tap area follows the rim: the hairs of the cut are the first of the list
    shop.zone(group.filter((m) => m.elements[13]! > -0.02).map((m) => new THREE.Vector3(0, 0.5, 0).applyMatrix4(m)), 0.035, { outer: true });
    shop.many(hair.clone(), { color: 0xe4f7e6, rim: 0.4, glow: 0.12, beat: 0.045 }, group)!.castShadow = false;
  });
  hair.dispose();

  // mouth: a funnel from the groove to the place where food bubbles are made
  shop.part = "mouth";
  const door = rim(MOUTH, 0.0);
  const throat = [door.clone(), door.clone().lerp(new THREE.Vector3(0.12, 0, 0.12), 0.5), new THREE.Vector3(0.16, -0.02, 0.1)];
  shop.zone(throat, 0.06, { rank: 0.03 });
  const curve = new THREE.CatmullRomCurve3(throat);
  const rings = Array.from({ length: 9 }, (_, i) => {
    const u = i / 8;
    const dir = curve.getTangentAt(u);
    const r = 0.085 * (1 - u * 0.62);
    return new THREE.Matrix4().compose(curve.getPointAt(u), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir), new THREE.Vector3(r, r, r));
  });
  shop.many(new THREE.TorusGeometry(1, 0.17, 8, 16, Math.PI).rotateZ(Math.PI), { color: 0xf28f6b, glow: 0.14, rim: 0.5 }, rings);
  const crumbs = Array.from({ length: 7 }, (_, i) => new THREE.Matrix4().setPosition(curve.getPointAt(i / 7).add(new THREE.Vector3((hash01(i + s) - 0.5) * 0.04, 0.01, (hash01(i * 3 + s) - 0.5) * 0.03))));
  shop.many(new THREE.IcosahedronGeometry(0.014, 0), { color: 0xd8a85c, flat: true }, crumbs);

  // the large nucleus works, the small one keeps the genes
  const at = new THREE.Vector3(-0.16, 0.02, -0.08);
  const big: Body = { x: 0.32, y: 0.17, z: 0.19, rod: 0, uneven: 0.02, seed: 3, arms: [{ a: 1.3, wide: 0.4, grow: -0.3 }] };
  const seat = new THREE.Group();
  seat.position.copy(at);
  shop.group.add(seat);
  shop.part = "macronucleus";
  shop.zone(outline(big, 0.012).map((p) => p.add(at)), 0.024, { closed: true });
  shop.zone([at.clone().add(new THREE.Vector3(-0.12, 0, -0.02)), at.clone().add(new THREE.Vector3(0.12, 0, -0.02))], 0.13);
  shop.mesh(shellGeometry(big, 0, small * 2), { color: COLOR.nucleus, rim: 0.5 }, seat);
  shop.mesh(rimGeometry(big, 0, 0.02, 0.004, small * 2), { color: COLOR.nucleusLight, glow: 0.3 }, seat);
  shop.mesh(discGeometry(big, 0.02, -0.05, small * 2), { color: 0x44399c, glow: 0.12, rough: 0.8 }, seat);
  const dna: THREE.Vector3[] = [];
  for (let c = 0; c < 5; c++) {
    shop.startPiece("chromatin", c);
    const pts = tangle(s + c * 11, 15, 0.06, 0.02, 0.065).map((p) => p.add(new THREE.Vector3(-0.21 + c * 0.105, -0.005, -0.045 - (c % 2) * 0.02)));
    shop.tube(pts, 0.0075, { color: [COLOR.chromatin, 0x8fb4ff, 0xd79cff, 0x9f8cf5, 0xa9c9ff][c]!, glow: 0.2 }, seat, false, 8);
    dna.push(...pts.map((p) => p.clone().add(at)));
    shop.zone(dna.slice(-pts.length), 0.02);
  }
  shop.part = "micronucleus";
  const small2 = new THREE.Vector3(-0.1, 0.03, 0.12);
  shop.zone([small2], 0.05, { rank: 0.015 });
  shop.mesh(new THREE.SphereGeometry(0.05, 24, 18), { color: 0xe07bc4, rim: 0.6, rough: 0.5, glow: 0.12 }).position.copy(small2);

  golgi(shop, { x: 0.36, z: -0.2, turn: 2.6, size: 0.7 }, s, plan.detail);
  const power: Spot[] = [
    { x: 0.1, z: -0.36, turn: 0.05, size: 0.7 },
    { x: -0.32, z: -0.33, turn: -0.12, size: 0.7 },
    { x: 0.62, z: -0.18, turn: -0.4, size: 0.7 },
    { x: -0.32, z: 0.35, turn: 0.1, size: 0.7 },
    { x: 0.62, z: 0.14, turn: 0.3, size: 0.7 },
  ];
  power.forEach((p, i) => mitochondrion(shop, { ...p, y: 0.02 }, s + i, small));
  if (plan.green) chloroplast(shop, { x: -0.55, y: 0.02, z: 0.02, turn: 1.2, size: 0.7 }, s, small);
  // food bubbles go round the cell and shrink as they are digested
  for (const [x, z, size] of [
    [0.3, 0.02, 0.85],
    [0.4, 0.2, 0.7],
    [-0.52, 0.2, 0.62],
    [-0.58, -0.14, 0.5],
  ] as const) vacuole(shop, { x, y: 0.01, z, size }, s + Math.round(x * 40));
  for (const p of [{ x: 0.2, z: -0.22 }, { x: -0.86, z: 0.12 }]) peroxisome(shop, { ...p, y: 0.01, size: 0.75 });
  const pumps = [waterPump(shop, { x: 0.79, z: -0.02, r: 0.065 }, 0), waterPump(shop, { x: -0.76, z: 0.02, r: 0.07 }, 0.5)];
  const all = ribosomes(shop, body, plan, [{ x: at.x - 0.14, z: at.z, r: 0.16 }, { x: at.x + 0.14, z: at.z, r: 0.16 }], []);
  shop.part = undefined;
  return {
    dna,
    gates: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => bodyPoint(big, Math.cos(i * 0.785), 0, Math.sin(i * 0.785), 0).add(at)),
    ribosomes: all,
    power: power.map((p) => new THREE.Vector3(p.x, 0.02, p.z)),
    rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.017, out),
    pump: (phase) => pumps.forEach((p) => p(phase)),
  };
}
