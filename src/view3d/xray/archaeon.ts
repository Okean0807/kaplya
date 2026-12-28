import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { ribosomeGroups } from "./euk-parts.ts";
import { COLOR, tangle } from "./organelles.ts";
import type { Anatomy } from "./live.ts";
import { place, sectors, type Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { bodyPoint, discGeometry, outline, rimGeometry, shellGeometry, type Body } from "./shape.ts";

const C = { tile: 0xd9a05b, tileLight: 0xffdca0, stalk: 0x9c6a35, lipid: 0xe58fb0, lipidLight: 0xffd3e2, bridge: 0xfff0b8, tail: 0xf0c987 };
const spotOf = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(m);

/** An archaeon: a coat of protein tiles instead of a wall, a membrane of one layer of bridged lipids, a ring of DNA, no nucleus. */
export function buildArchaeon(shop: Workshop, plan: CellPlan): Anatomy {
  const seg = plan.detail < 0.5 ? 72 : 130;
  const s = plan.seed;
  const body: Body = { x: 0.88, y: 0.6, z: 0.7, rod: 0, uneven: 0.045, seed: s % 13 };
  const middle = [new THREE.Vector3(-0.15, 0, 0), new THREE.Vector3(0.15, 0, 0)];
  const up = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();
  const d = new THREE.Vector3();

  shop.part = "slime";
  shop.zone(outline(body, -0.12), 0.05, { closed: true, outer: true });
  shop.mesh(shellGeometry(body, -0.17, seg), { color: COLOR.slime, opacity: 0.3, rim: 0.5, channel: "slime" });
  shop.mesh(rimGeometry(body, -0.17, -0.07, -0.01, seg), { color: COLOR.slime, opacity: 0.4, rim: 0, channel: "slime" });

  // S-layer: equal tiles on short stalks
  shop.part = "sLayer";
  shop.zone(outline(body, -0.035), 0.032, { closed: true, outer: true });
  shop.zone(middle, 0.85, { outer: true });
  const tiles: THREE.Matrix4[] = [];
  const stalks: THREE.Matrix4[] = [];
  const around = Math.round(92 * (0.5 + plan.detail * 0.5));
  const put = (x: number, y: number, z: number) => {
    const out = bodyPoint(body, x, y, z, -0.05).sub(bodyPoint(body, x, y, z, 0)).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(up, out);
    tiles.push(new THREE.Matrix4().compose(bodyPoint(body, x, y, z, -0.052), turn, d.set(1, 1, 1)));
    stalks.push(new THREE.Matrix4().compose(bodyPoint(body, x, y, z, -0.022), turn, d.set(1, 1, 1)));
  };
  for (let i = 0; i < around; i++) put(Math.cos((i / around) * Math.PI * 2), 0, Math.sin((i / around) * Math.PI * 2));
  const below = Math.round(620 * plan.detail);
  for (let i = 0; i < below; i++) {
    const y = -0.04 - ((i + 0.5) / below) * 0.95;
    const a = i * 2.39996;
    put(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
  }
  shop.many(new THREE.CylinderGeometry(0.0255, 0.0225, 0.02, 6), { color: C.tile, flat: true, rim: 0.4, glow: 0.12 }, tiles);
  shop.many(new THREE.CylinderGeometry(0.006, 0.006, 0.05, 5), { color: C.stalk }, stalks);

  // one layer: heads on both sides, held by lipids that go right through
  shop.part = "etherMembrane";
  shop.zone(outline(body, 0.02), 0.024, { closed: true });
  shop.mesh(shellGeometry(body, 0, seg), { color: C.lipid, rim: 0.5 });
  shop.mesh(shellGeometry(body, 0.04, seg), { color: 0x7a3d57, rim: 0.15 });
  shop.mesh(rimGeometry(body, 0, 0.011, 0.004, seg), { color: C.lipidLight, glow: 0.3 });
  shop.mesh(rimGeometry(body, 0.011, 0.029, 0.0, seg), { color: 0x8f4a68 });
  shop.mesh(rimGeometry(body, 0.029, 0.04, 0.004, seg), { color: C.lipidLight, glow: 0.3 });
  const bridges: THREE.Matrix4[] = [];
  const rods = Math.round(260 * (0.4 + plan.detail * 0.6));
  for (let i = 0; i < rods; i++) {
    const a = (i / rods) * Math.PI * 2;
    const from = bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.009);
    const to = bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.031, v);
    const dir = d.copy(to).sub(from).normalize();
    bridges.push(new THREE.Matrix4().compose(from.add(to).multiplyScalar(0.5).setY(0.004), new THREE.Quaternion().setFromUnitVectors(up, dir), new THREE.Vector3(1, 1, 1)));
  }
  shop.many(new THREE.CylinderGeometry(0.0026, 0.0026, 0.022, 5), { color: C.bridge, glow: 0.25 }, bridges);
  shop.part = "plasm";
  shop.zone(middle, 0.6, { flat: true });
  shop.mesh(discGeometry(body, 0.04, -0.09, seg), { color: 0x8a4a6e, opacity: 0.4, rim: 0, glow: 0.1 });

  const knobs: THREE.Matrix4[] = [];
  const n = Math.round(56 * plan.detail);
  for (let i = 0; i < n; i++) {
    const a = ((i + hash01(s + i) * 0.5) / n) * Math.PI * 2;
    bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.03, v);
    knobs.push(place(v.x, 0.004, v.z, 0.9 + hash01(i * 3) * 0.4));
  }
  sectors(knobs, spotOf, body.z / body.x).forEach((group, k) => {
    shop.startPiece("pumps", k);
    for (const m of group) shop.zone([spotOf(m)], 0.016, { exact: true });
    shop.many(new THREE.SphereGeometry(0.0165, 10, 8), { color: COLOR.power, glow: 0.18, channel: "power" }, group);
  });

  shop.part = "nucleoid";
  const loop = tangle(s, 84, 0.4, 0.06, 0.3);
  shop.tube(loop, 0.0095, { color: COLOR.dna, glow: 0.22, rim: 0.5 }, undefined, true, 8).position.set(0, -0.015, 0);
  shop.zone(loop, 0.022, { closed: true });
  // histones: beads that hold the thread, as in a nucleus
  const beads = loop.filter((_, i) => i % 2 === 0).map((p) => place(p.x, p.y - 0.015, p.z));
  shop.many(new THREE.SphereGeometry(0.0175, 12, 9), { color: 0xa9c0ff, rim: 0.4 }, beads);

  for (let k = 0; k < plan.plasmids; k++) {
    const spot = new THREE.Vector3([0.6, -0.6, 0.05][k]!, 0, [0.12, -0.16, 0.47][k]!);
    const ring = Array.from({ length: 30 }, (_, i) => new THREE.Vector3(Math.cos((i / 30) * Math.PI * 2) * 0.05, 0.008 * Math.sin(i), Math.sin((i / 30) * Math.PI * 2) * 0.05));
    shop.startPiece("plasmid", k);
    shop.zone([spot], 0.065);
    shop.tube(ring, 0.005, { color: COLOR.plasmid, glow: 0.3 }, undefined, true, 3).position.copy(spot);
  }

  const free: THREE.Matrix4[] = [];
  for (let i = 0; free.length < 420 * plan.detail && i < 2400; i++) {
    const a = hash01(s * 3 + i) * Math.PI * 2;
    bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.075, v).multiplyScalar(Math.sqrt(hash01(s * 29 + i * 7)));
    if (Math.hypot(v.x / 0.4, v.z / 0.3) < 0.9 && hash01(i * 13) > 0.1) continue;
    free.push(place(v.x, -0.08 + hash01(i * 11) * 0.075, v.z, 0.8 + hash01(i) * 0.4));
  }
  const makers = ribosomeGroups(shop, [{ places: free, size: 0.0115, glow: 0.12 }], body.z / body.x);

  // archaella: thinner than the flagella of bacteria, a tuft at one end
  if (plan.tail) {
    for (let k = 0; k < 4; k++) {
      shop.startPiece("archaellum", k);
      const z = (k - 1.5) * 0.1;
      const pts = Array.from({ length: 34 }, (_, i) => {
        const u = i / 33;
        const grow = Math.min(1, u * 5) * 0.03;
        return new THREE.Vector3(-(body.x - 0.04 + u * 0.85), -0.05 + Math.sin(u * 30 + k) * grow, z * (1 + u * 1.6) + Math.cos(u * 30 + k) * grow);
      });
      shop.zone(pts, 0.05, { outer: true });
      shop.tube(pts, 0.0055, { color: C.tail, wave: 0.04, rim: 0.4 }, undefined, false, 4);
    }
  }
  shop.part = undefined;
  return {
    dna: loop.map((p) => p.clone().setY(Math.max(p.y, 0))),
    gates: [],
    ribosomes: makers,
    power: knobs.map(spotOf),
    rim: (a, out) => bodyPoint(body, Math.cos(a), 0, Math.sin(a), 0.02, out),
  };
}
