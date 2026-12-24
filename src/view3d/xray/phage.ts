import * as THREE from "three";
import { COLOR, tangle } from "./organelles.ts";
import type { Workshop } from "./paint.ts";
import { hueColor, type ThingParts, type ThingPlan } from "./thing-plan.ts";

/** The virus lies in the section plane: head at -z, tail and legs at +z. */
const HEAD = { z: -0.46, r: 0.36, long: 1.16 };
const TAIL = { from: -0.02, to: 0.44, rings: 17 };
const V = THREE.Vector3;

type Loop = { shell: THREE.BufferGeometry; cut: THREE.Vector3[] };

/** Lower part of an icosahedron below the plane y = 0, and the outline of the cut. */
export function halfIcosahedron(r: number, long: number): Loop {
  const g = new THREE.IcosahedronGeometry(r, 0).toNonIndexed();
  // a corner of the solid points along the tail
  const turn = new THREE.Quaternion().setFromUnitVectors(new V().fromBufferAttribute(g.attributes.position!, 0).normalize(), new V(0, 0, 1));
  const tri: THREE.Vector3[] = [];
  const cut: THREE.Vector3[] = [];
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i += 3) {
    const face = [0, 1, 2].map((k) => new V().fromBufferAttribute(p, i + k).applyQuaternion(turn));
    for (const f of face) f.z *= long;
    const out: THREE.Vector3[] = [];
    face.forEach((a, k) => {
      const b = face[(k + 1) % 3]!;
      if (a.y <= 0) out.push(a);
      if (a.y <= 0 !== b.y <= 0) {
        const x = a.clone().lerp(b, a.y / (a.y - b.y));
        out.push(x);
        cut.push(x);
      }
    });
    for (let k = 1; k + 1 < out.length; k++) tri.push(out[0]!, out[k]!, out[k + 1]!);
  }
  g.dispose();
  const shell = new THREE.BufferGeometry().setFromPoints(tri);
  shell.computeVertexNormals();
  cut.sort((a, b) => Math.atan2(a.z, a.x) - Math.atan2(b.z, b.x));
  return { shell, cut: cut.filter((c, i) => i === 0 || c.distanceTo(cut[i - 1]!) > 1e-4) };
}

/** Flat band between the outline scaled by `a` and by `b`. */
export function band(cut: readonly THREE.Vector3[], a: number, b: number, y: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  cut.forEach((c, i) => {
    const d = cut[(i + 1) % cut.length]!;
    const q = [c.clone().multiplyScalar(a), c.clone().multiplyScalar(b), d.clone().multiplyScalar(a), d.clone().multiplyScalar(b)].map((v) => v.setY(y)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
    pts.push(q[0], q[1], q[2], q[1], q[3], q[2]);
  });
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 1, 0]), 3));
  return g;
}

/** A tailed phage, or the same shell with a piece of a cell's DNA inside. */
export function buildPhage(shop: Workshop, plan: ThingPlan): ThingParts {
  const donor = plan.thing === "carrier";
  const round = plan.detail < 0.5 ? 14 : 24;
  const head = new THREE.Group();
  head.position.z = HEAD.z;
  shop.group.add(head);

  shop.part = "capsid";
  const outer = halfIcosahedron(HEAD.r, HEAD.long);
  const inner = halfIcosahedron(HEAD.r * 0.9, HEAD.long);
  shop.zone(outer.cut.map((c) => c.clone().multiplyScalar(0.95).setZ(c.z * 0.95 + HEAD.z)), 0.03, { closed: true });
  shop.zone([new V(0, 0, HEAD.z)], HEAD.r * 1.05, { outer: true });
  shop.mesh(outer.shell, { color: 0xd8578c, flat: true, rim: 0.4, rough: 0.55 }, head);
  shop.mesh(inner.shell, { color: 0x7d2f57, flat: true, rim: 0.15 }, head);
  shop.mesh(band(outer.cut, 1, 0.9, 0), { color: 0xffb3d1, glow: 0.35, rim: 0 }, head);
  // protein tiles along the cut
  const tiles: THREE.Matrix4[] = [];
  outer.cut.forEach((a, i) => {
    const b = outer.cut[(i + 1) % outer.cut.length]!;
    const n = Math.max(1, Math.round(a.distanceTo(b) / 0.045));
    for (let k = 0; k < n; k++) {
      const p = a.clone().lerp(b, (k + 0.5) / n).multiplyScalar(0.95);
      tiles.push(new THREE.Matrix4().makeTranslation(p.x, 0.002, p.z));
    }
  });
  shop.many(new THREE.SphereGeometry(0.019, 12, 8), { color: 0xff8fc0, glow: 0.2 }, tiles, head);

  // DNA: a spool around the axis of the tail
  shop.part = donor ? "donorDna" : "phageDna";
  shop.zone([new V(0, 0, HEAD.z - 0.08), new V(0, 0, HEAD.z + 0.08)], 0.24);
  const spool: THREE.Vector3[] = [];
  if (donor) spool.push(...tangle(plan.seed + 3, 34, 0.2, 0.16, 0.22));
  else {
    for (let layer = 0; layer < 3; layer++) {
      const r = 0.225 - layer * 0.07;
      const turns = 7 - layer;
      const half = 0.25 - layer * 0.035;
      for (let i = 0; i <= turns * 12; i++) {
        const u = i / (turns * 12);
        const a = u * turns * Math.PI * 2;
        const x = (layer % 2 ? 1 - u : u) * 2 - 1;
        const rr = r * Math.sqrt(Math.max(0.25, 1 - x * x * 0.55));
        spool.push(new V(Math.cos(a) * rr, Math.sin(a) * rr, x * half));
      }
    }
  }
  const dna = shop.tube(spool, 0.0135, { color: donor ? hueColor(plan.hue) : COLOR.dna, glow: 0.25, rim: 0.5 }, head, false, donor ? 6 : 2);

  // tail: the sheath is cut open, the tube inside is seen
  shop.part = "sheath";
  shop.zone([new V(0, 0, TAIL.from), new V(0, 0, TAIL.to - 0.03)], 0.1, { outer: true });
  const axis = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2);
  shop.mesh(axis(new THREE.CylinderGeometry(0.1, 0.075, 0.035, round)), { color: 0xffd0e2, glow: 0.1 }, head).position.z = TAIL.from - HEAD.z - 0.045;
  const tube = shop.mesh(axis(new THREE.CylinderGeometry(0.03, 0.03, TAIL.to - TAIL.from + 0.06, round)), { color: 0xffe3a8, glow: 0.18, rim: 0.4 }, head);
  tube.position.z = (TAIL.to + TAIL.from) / 2 - HEAD.z;
  const ring = new THREE.TorusGeometry(0.072, 0.017, 8, round, Math.PI);
  ring.rotateZ(Math.PI);
  const rings = shop.many(ring, { color: 0xb45ad0, rim: 0.45 }, Array.from({ length: TAIL.rings }, () => new THREE.Matrix4()))!;
  rings.frustumCulled = false;
  const m = new THREE.Matrix4();
  const squeeze = (k: number) => {
    const len = (TAIL.to - TAIL.from - 0.06) * (1 - 0.55 * k);
    for (let i = 0; i < TAIL.rings; i++) {
      const wide = 1 + 0.45 * k;
      rings.setMatrixAt(i, m.makeRotationZ(i * 0.12).scale(new V(wide, wide, 1)).setPosition(0, 0, TAIL.to - 0.03 - len * (i / (TAIL.rings - 1))));
    }
    rings.instanceMatrix.needsUpdate = true;
    head.position.z = HEAD.z + (TAIL.to - TAIL.from - 0.06) * 0.55 * k;
  };
  squeeze(0);

  shop.part = "baseplate";
  shop.zone([new V(0, 0, TAIL.to + 0.02)], 0.13, { outer: true });
  const plate = axis(new THREE.CylinderGeometry(0.15, 0.17, 0.05, 6));
  shop.mesh(plate, { color: 0xf0a93c, flat: true, rim: 0.3 }).position.z = TAIL.to + 0.02;
  const spikes = Array.from({ length: 6 }, (_, k) => {
    const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
    return new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(Math.cos(a) * 0.12, Math.sin(a) * 0.12, TAIL.to + 0.085);
  });
  shop.many(new THREE.ConeGeometry(0.022, 0.09, 8), { color: 0xffdf9a, glow: 0.1 }, spikes);

  shop.part = "fibres";
  const joints: THREE.Matrix4[] = [];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const at = (r: number, z: number) => new V(Math.cos(a) * r, Math.sin(a) * r * 0.8, z);
    const leg = [at(0.15, TAIL.to), at(0.55, TAIL.to - 0.24), at(0.78, TAIL.to + 0.38)];
    shop.zone(leg, 0.045, { outer: true });
    for (const [from, to] of [
      [leg[0]!, leg[1]!],
      [leg[1]!, leg[2]!],
    ] as const) shop.tube([from, from.clone().lerp(to, 0.5), to], 0.0135, { color: 0xffa7c9, rim: 0.5, glow: 0.12 }, undefined, false, 3);
    joints.push(new THREE.Matrix4().setPosition(leg[1]!), new THREE.Matrix4().setPosition(leg[2]!));
  }
  shop.many(new THREE.SphereGeometry(0.026, 12, 8), { color: 0xffd3e6, glow: 0.12 }, joints);
  if (donor) return { follow: (v) => (shop.uniforms.levels.life.value = v.left) };

  // the drawn sting: a piece of a cell comes up, the sheath shrinks, the DNA goes through
  shop.part = undefined;
  const wall = new THREE.Group();
  wall.visible = false;
  shop.group.add(wall);
  for (const [z, color, glow] of [
    [0, COLOR.wall, 0.1],
    [0.045, COLOR.membrane, 0.2],
    [0.08, COLOR.membraneDark, 0.05],
  ] as const) {
    const sheet = new THREE.CylinderGeometry(3, 3, 0.62, round * 2, 1, true, -0.32, 0.64);
    shop.mesh(sheet, { color, glow, rim: 0.3 }, wall).position.set(0, -0.12, z + 3);
    sheet.rotateY(Math.PI);
  }
  const inside = tangle(plan.seed + 8, 30, 0.42, 0.05, 0.16).map((p) => p.setZ(p.z + 1.22));
  const sent = shop.tube([new V(0, 0, TAIL.to), new V(0, 0, 0.95), ...inside], 0.0135, { color: COLOR.dna, glow: 0.3, rim: 0.5 }, undefined, false, 6);
  sent.visible = false;
  sent.frustumCulled = false;
  const total = (x: THREE.Mesh) => x.geometry.index!.count;
  const step = (p: number, from: number, to: number) => {
    const u = Math.min(1, Math.max(0, (p - from) / (to - from)));
    return u * u * (3 - 2 * u);
  };
  const part = (x: THREE.Mesh, share: number) => {
    const n = Math.floor((total(x) * share) / 42) * 42;
    x.geometry.setDrawRange(0, n);
    x.visible = n > 0;
  };
  return {
    inject: (p) => {
      wall.visible = p > 0;
      wall.position.z = 0.83 + (1 - step(p, 0, 0.22)) * 0.7;
      squeeze(step(p, 0.25, 0.42));
      const flow = step(p, 0.42, 1);
      part(dna, 1 - flow);
      part(sent, flow);
    },
  };
}
