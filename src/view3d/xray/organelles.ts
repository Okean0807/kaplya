import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { place, type Workshop } from "./paint.ts";
import type { Channel } from "./visual.ts";
import { discGeometry, foldedPath, rimGeometry, sheetGeometry, shellGeometry, type Body } from "./shape.ts";

export const COLOR = {
  membrane: 0x5fc6d6,
  membraneLight: 0xc6f4f2,
  membraneDark: 0x1d5f76,
  wall: 0x9db36a,
  film: 0xd9c48a,
  plasm: 0x2b8fa3,
  slime: 0xb9d7c0,
  nucleus: 0x7d6fd6,
  nucleusLight: 0xcfc6ff,
  chromatin: 0xb8a5ff,
  nucleolus: 0xe07bc4,
  er: 0x4d8fe0,
  erLight: 0xb5d8ff,
  ribosome: 0xf4d9a0,
  golgi: 0xf0a93c,
  golgiLight: 0xffdf9a,
  power: 0xd9583f,
  powerLight: 0xffb08a,
  powerIn: 0x8f2f2a,
  leaf: 0x3f9d45,
  leafLight: 0xb5ec84,
  leafIn: 0x1f5f2c,
  grana: 0x7fd650,
  peroxisome: 0x7fc7a0,
  vacuole: 0x9fd4ee,
  dna: 0x7fa2ff,
  plasmid: 0xff8fc0,
  granule: 0xf3ecd2,
  fibre: 0x9fd8d0,
};

export type Spot = { x: number; y?: number; z: number; turn?: number; size?: number };

function seat(shop: Workshop, s: Spot): THREE.Group {
  const g = new THREE.Group();
  g.position.set(s.x, s.y ?? 0, s.z);
  g.rotation.y = s.turn ?? 0;
  g.scale.setScalar(s.size ?? 1);
  shop.group.add(g);
  return g;
}

/** Ends of a long body that lies in a seat. */
const span = (s: Spot, half: number) => {
  const t = s.turn ?? 0;
  const h = half * (s.size ?? 1);
  return [1, -1].map((k) => new THREE.Vector3(s.x + k * h * Math.cos(t), s.y ?? 0, s.z - k * h * Math.sin(t)));
};

/** Outer shell, bright cut edge and filling of a small body cut in half. */
function cutBody(shop: Workshop, parent: THREE.Object3D, b: Body, c: { shell: number; edge: number; fill: number; channel: Channel }, seg: number) {
  shop.mesh(shellGeometry(b, 0, seg), { color: c.shell, rim: 0.45, channel: c.channel }, parent);
  shop.mesh(rimGeometry(b, 0, 0.016, 0.003, seg), { color: c.edge, glow: 0.2, channel: c.channel }, parent);
  shop.mesh(rimGeometry(b, 0.016, 0.026, 0.001, seg), { color: c.shell, glow: 0.02, channel: c.channel }, parent);
  shop.mesh(discGeometry(b, 0.024, -0.03, seg), { color: c.fill, glow: 0.12, rough: 0.8, channel: c.channel }, parent);
}

export function mitochondrion(shop: Workshop, s: Spot, seed: number, seg: number): THREE.Group {
  shop.startPiece("mitochondria");
  if (!shop.absent) shop.stations.push(new THREE.Vector3(s.x, 0.02, s.z));
  shop.zone(span(s, 0.1), 0.1 * (s.size ?? 1));
  const g = seat(shop, s);
  const b: Body = { x: 0.2, y: 0.095, z: 0.095, rod: 0.09, uneven: 0.05, seed };
  cutBody(shop, g, b, { shell: COLOR.power, edge: COLOR.powerLight, fill: COLOR.powerIn, channel: "power" }, seg);
  // cristae: one inner membrane that folds inwards from both sides
  const n = 9;
  const path = foldedPath(n, 4, (f, u) => {
    const x = -0.148 + (f / (n - 1)) * 0.296;
    const half = 0.06 * Math.sqrt(Math.max(0.12, 1 - Math.pow(Math.abs(x) / 0.172, 3)));
    return { x: x + 0.006 * Math.sin(u * 5 + seed + f), z: (u * 2 - 1) * half };
  });
  const sheet = sheetGeometry(path, 0.011, -0.05, 0.001);
  shop.mesh(sheet.sides, { color: COLOR.power, rim: 0.2, channel: "power" }, g);
  shop.mesh(sheet.edge, { color: COLOR.powerLight, glow: 0.25, channel: "power" }, g);
  return g;
}

export function chloroplast(shop: Workshop, s: Spot, seed: number, seg: number): THREE.Group {
  shop.startPiece("chloroplast");
  shop.zone(span(s, 0.1), 0.135 * (s.size ?? 1));
  const g = seat(shop, s);
  const b: Body = { x: 0.23, y: 0.11, z: 0.135, rod: 0.04, uneven: 0.03, seed };
  cutBody(shop, g, b, { shell: COLOR.leaf, edge: COLOR.leafLight, fill: COLOR.leafIn, channel: "leaf" }, seg);
  const discs: THREE.Matrix4[] = [];
  const stacks: Spot[] = [];
  for (let i = 0; i < 9; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = -0.12 + row * 0.12 + (hash01(seed + i) - 0.5) * 0.025;
    const z = (-0.065 + col * 0.065) * (row === 1 ? 1.05 : 0.8);
    stacks.push({ x, z });
    for (let k = 0; k < 5; k++) discs.push(place(x, -0.032 + k * 0.0105, z));
  }
  shop.many(new THREE.CylinderGeometry(0.026, 0.026, 0.0072, 16), { color: COLOR.grana, glow: 0.14, channel: "leaf" }, discs, g);
  for (let i = 0; i + 3 < stacks.length; i++) {
    const a = stacks[i]!;
    const c = stacks[i + 3]!;
    shop.tube([new THREE.Vector3(a.x, -0.012, a.z), new THREE.Vector3((a.x + c.x) / 2, -0.012, (a.z + c.z) / 2 + 0.008), new THREE.Vector3(c.x, -0.012, c.z)], 0.004, { color: COLOR.grana, channel: "leaf" }, g);
  }
  return g;
}

export function peroxisome(shop: Workshop, s: Spot): void {
  shop.startPiece("peroxisome");
  shop.zone(span(s, 0), 0.055);
  const g = seat(shop, s);
  shop.mesh(new THREE.SphereGeometry(0.052, 20, 14), { color: COLOR.peroxisome, opacity: 0.5, rim: 0.7, channel: "peroxisome" }, g);
  const core = shop.mesh(new THREE.OctahedronGeometry(0.024, 0), { color: 0xe6fff0, flat: true, glow: 0.2, channel: "peroxisome" }, g);
  core.rotation.set(0.5, 0.4, 0.2);
}

export function golgi(shop: Workshop, s: Spot, seed: number, detail: number): THREE.Group {
  shop.part = "golgi";
  shop.zone(span(s, 0.1), 0.13 * (s.size ?? 1));
  const g = seat(shop, s);
  for (let k = 0; k < 5; k++) {
    const span = 0.62 - Math.abs(k - 1.6) * 0.09;
    const r = 0.17 + k * 0.034;
    const pts = Array.from({ length: 13 }, (_, i) => {
      const a = -span + (i / 12) * span * 2;
      return { x: Math.sin(a) * r * 1.25, z: Math.cos(a) * r - 0.22 };
    });
    const sheet = sheetGeometry(pts, 0.017, -0.07, 0.03);
    shop.mesh(sheet.sides, { color: COLOR.golgi, rim: 0.3 }, g);
    shop.mesh(sheet.edge, { color: COLOR.golgiLight, glow: 0.2 }, g);
    // swollen ends
    const ends = [pts[0]!, pts[12]!].map((p) => new THREE.Matrix4().makeScale(1, 2.6, 1).setPosition(p.x, -0.02, p.z));
    shop.many(new THREE.SphereGeometry(0.0175, 12, 10), { color: COLOR.golgi, glow: 0.12 }, ends, g);
  }
  const drops: THREE.Matrix4[] = [];
  for (let i = 0; i < Math.round(16 * detail); i++) {
    const a = hash01(seed * 31 + i) * Math.PI * 2;
    const r = 0.16 + hash01(seed * 17 + i) * 0.09;
    drops.push(place(Math.cos(a) * r, -0.02 + hash01(i + seed) * 0.05, Math.sin(a) * r * 0.75, 0.6 + hash01(i * 3 + seed) * 0.7));
  }
  shop.many(new THREE.SphereGeometry(0.018, 12, 10), { color: COLOR.golgiLight, rim: 0.5 }, drops, g);
  return g;
}

export function vacuole(shop: Workshop, s: Spot, seed: number): void {
  shop.startPiece("foodVacuole");
  shop.zone(span(s, 0), 0.105 * (s.size ?? 1));
  const g = seat(shop, s);
  shop.mesh(new THREE.SphereGeometry(0.105, 28, 20), { color: COLOR.vacuole, opacity: 0.32, rim: 0.9, rough: 0.15 }, g);
  const bits = Array.from({ length: 6 }, (_, i) => place((hash01(seed + i) - 0.5) * 0.1, (hash01(seed + i * 5) - 0.5) * 0.08, (hash01(seed + i * 9) - 0.5) * 0.1, 0.6 + hash01(i) * 0.7));
  shop.many(new THREE.IcosahedronGeometry(0.016, 0), { color: 0xb98a4a, flat: true }, bits, g);
}

/** Curly line that stays in an ellipsoid; the same seed gives the same line. */
export function tangle(seed: number, count: number, rx: number, ry: number, rz: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  let a = hash01(seed) * 6;
  let back = 1;
  for (let i = 0; i < count; i++) {
    if (hash01(seed * 41 + i) > 0.68) back = -back; // turns both ways: loops, not a whirl
    a += back * (0.9 + hash01(seed * 7 + i) * 1.7);
    const r = 0.08 + 0.92 * Math.sqrt(hash01(seed * 13 + i * 3));
    out.push(new THREE.Vector3(Math.cos(a) * r * rx, (hash01(seed * 19 + i) * 2 - 1) * ry, Math.sin(a) * r * rz));
  }
  return out;
}
