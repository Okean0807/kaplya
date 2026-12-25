import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { COLOR, tangle } from "./organelles.ts";
import { place, type Workshop } from "./paint.ts";
import { band, halfIcosahedron } from "./phage.ts";
import { bodyPoint, discGeometry, outline, rimGeometry, shellGeometry, type Body } from "./shape.ts";
import type { ThingParts, ThingPlan } from "./thing-plan.ts";

const V = THREE.Vector3;
const UP = new V(0, 1, 0);

/** Points of the lower half of a ball, evenly spread, and a ring of them in the section plane. */
function lowerHalf(ring: number, rest: number): THREE.Vector3[] {
  const out = Array.from({ length: ring }, (_, i) => new V(Math.cos((i / ring) * Math.PI * 2), 0, Math.sin((i / ring) * Math.PI * 2)));
  for (let i = 0; i < rest; i++) {
    const y = -0.12 - ((i + 0.5) / rest) * 0.86;
    const a = i * 2.39996;
    out.push(new V(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y)));
  }
  return out;
}

/** A virus in an envelope: a piece of the cell membrane with spikes, a protein box and the genome in it. */
export function buildEnveloped(shop: Workshop, plan: ThingPlan): ThingParts {
  const seg = plan.detail < 0.5 ? 56 : 92;
  const b: Body = { x: 0.74, y: 0.7, z: 0.72, rod: 0, uneven: 0.022, seed: plan.seed % 11 };

  shop.part = "spikes";
  const heads: THREE.Matrix4[] = [];
  const stems: THREE.Matrix4[] = [];
  const knobs = lowerHalf(26, Math.round(70 * plan.detail));
  knobs.forEach((p, i) => {
    const out = p.clone().normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(UP, out);
    const root = bodyPoint(b, p.x, p.y, p.z, 0);
    stems.push(new THREE.Matrix4().compose(root.clone().addScaledVector(out, 0.075), turn, new V(1, 1, 1)));
    // three lobes on each stem
    for (let k = 0; k < 3; k++) {
      const lobe = new V(Math.cos((k / 3) * Math.PI * 2 + i) * 0.03, 0.17, Math.sin((k / 3) * Math.PI * 2 + i) * 0.03).applyQuaternion(turn);
      heads.push(new THREE.Matrix4().compose(root.clone().add(lobe), turn, new V(1, 1.25, 1)));
    }
    if (i < 26) shop.zone([root.clone().addScaledVector(out, 0.05), root.clone().addScaledVector(out, 0.18)], 0.045, { outer: true });
  });
  shop.many(new THREE.CylinderGeometry(0.013, 0.017, 0.15, 7), { color: 0xc9762f, rim: 0.3 }, stems);
  shop.many(new THREE.SphereGeometry(0.036, 8, 5), { color: 0xffae52, rim: 0.5, glow: 0.12 }, heads);

  let follow: ThingParts["follow"];
  if (plan.antibody) {
    shop.part = "antibodyMarks";
    const marks = new THREE.Group();
    shop.group.add(marks);
    const places = knobs.slice(0, 26).map((p, i) => {
      const out = p.clone().normalize();
      const turn = new THREE.Quaternion().setFromUnitVectors(UP, out).multiply(new THREE.Quaternion().setFromAxisAngle(UP, i));
      return new THREE.Matrix4().compose(bodyPoint(b, p.x, p.y, p.z, 0).addScaledVector(out, 0.26), turn, new V(1, 1, 1));
    });
    const arm = (side: number) => new THREE.CylinderGeometry(0.009, 0.009, 0.07, 6).rotateZ(side * -0.7).translate(side * 0.024, 0.025, 0);
    const made = [new THREE.CylinderGeometry(0.009, 0.009, 0.07, 6).translate(0, -0.035, 0), arm(1), arm(-1)].map((g) => shop.many(g, { color: 0xffe27a, glow: 0.35 }, places, marks)!);
    places.forEach((m) => shop.zone([new THREE.Vector3().setFromMatrixPosition(m)], 0.05, { outer: true }));
    follow = (v) => made.forEach((m) => (m.count = Math.round(places.length * Math.min(1, v.antibody ?? 0))));
  }

  shop.part = "viralEnvelope";
  shop.zone(outline(b, 0.04), 0.06, { closed: true });
  shop.zone([new V()], 0.74, { outer: true });
  shop.mesh(shellGeometry(b, 0, 56), { color: 0x4f93d6, rim: 0.6 });
  shop.mesh(shellGeometry(b, 0.08, 56), { color: 0x274f86, rim: 0.2 });
  shop.mesh(rimGeometry(b, 0, 0.026, 0.004, seg), { color: 0xbfe0ff, glow: 0.3 });
  shop.mesh(rimGeometry(b, 0.026, 0.054, 0, seg), { color: 0x1f3f70 });
  shop.mesh(rimGeometry(b, 0.054, 0.08, 0.004, seg), { color: 0xbfe0ff, glow: 0.3 });
  // inner lining that holds the envelope to the box
  shop.mesh(rimGeometry(b, 0.09, 0.115, 0.002, seg), { color: 0x7fd0c4, glow: 0.12 });
  shop.mesh(discGeometry(b, 0.08, -0.22, seg), { color: 0x173357, opacity: 0.55, rim: 0 });

  shop.part = "coreShell";
  const box = halfIcosahedron(0.45, 1.05);
  const inner = halfIcosahedron(0.405, 1.05);
  shop.zone(box.cut.map((p) => p.clone().multiplyScalar(0.95)), 0.035, { closed: true });
  shop.mesh(box.shell, { color: 0x8a63d2, flat: true, rim: 0.4, rough: 0.55 });
  shop.mesh(inner.shell, { color: 0x432c78, flat: true, rim: 0.15 });
  shop.mesh(band(box.cut, 1, 0.9, 0.004), { color: 0xdac8ff, glow: 0.35, rim: 0 });

  shop.part = "viralGenome";
  shop.zone([new V()], 0.3);
  const thread = tangle(plan.seed + 5, 44, 0.27, 0.12, 0.27).map((p) => p.setY(p.y - 0.07));
  shop.tube(thread, 0.0125, { color: 0xff7f7f, glow: 0.25, rim: 0.5 }, undefined, false, 5);
  // proteins sit on the thread like beads
  shop.many(new THREE.SphereGeometry(0.024, 10, 8), { color: 0xffc7b0, rim: 0.35 }, thread.filter((_, i) => i % 2 === 0).map((p) => place(p.x, p.y, p.z)));
  return follow ? { follow } : {};
}

/** A giant virus: a large box under a coat of fibres, an inner membrane, a dense core and the star-shaped gate. */
export function buildGiant(shop: Workshop, plan: ThingPlan): ThingParts {
  const R = 0.72;
  const seg = plan.detail < 0.5 ? 56 : 92;
  const box = halfIcosahedron(R, 1);
  const at = (x: THREE.Vector3, k: number) => x.clone().multiplyScalar(k);

  shop.part = "fibrils";
  shop.zone(box.cut.map((p) => at(p, 1.13)), 0.07, { closed: true, outer: true });
  const p = box.shell.attributes.position!;
  const hairs: THREE.Matrix4[] = [];
  const faces = p.count / 3;
  const area = Array.from({ length: faces }, (_, i) => {
    const [a, b, c] = [0, 1, 2].map((k) => new V().fromBufferAttribute(p, i * 3 + k)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    return { a, b, c, size: b.clone().sub(a).cross(c.clone().sub(a)).length() / 2 };
  });
  for (const [f, t] of area.entries()) {
    const n = Math.round(t.size * 420 * plan.detail);
    const out = t.b.clone().sub(t.a).cross(t.c.clone().sub(t.a)).normalize();
    if (out.dot(t.a) < 0) out.negate();
    for (let i = 0; i < n; i++) {
      let u = hash01(f * 97 + i * 3 + plan.seed);
      let w = hash01(f * 53 + i * 7 + 11);
      if (u + w > 1) [u, w] = [1 - u, 1 - w];
      const root = t.a.clone().addScaledVector(t.b.clone().sub(t.a), u).addScaledVector(t.c.clone().sub(t.a), w);
      if (root.z > R * 0.8) continue;
      const lean = out.clone().add(new V(hash01(i + f) - 0.5, (hash01(i * 5 + f) - 0.5) * 0.4, hash01(i * 9 + f) - 0.5).multiplyScalar(0.45)).normalize();
      hairs.push(new THREE.Matrix4().compose(root.addScaledVector(lean, 0.075), new THREE.Quaternion().setFromUnitVectors(UP, lean), new V(1, 0.8 + hash01(i * 11) * 0.5, 1)));
    }
  }
  // a fringe in the section plane, where the hairs are seen from the side
  box.cut.forEach((a, i) => {
    const b = box.cut[(i + 1) % box.cut.length]!;
    const n = Math.round(a.distanceTo(b) / 0.02);
    const out = new V(b.z - a.z, 0, a.x - b.x).normalize();
    if (out.dot(a) < 0) out.negate();
    for (let k = 0; k < n; k++) {
      const root = a.clone().lerp(b, (k + 0.5) / n);
      if (root.z > R * 0.8) continue;
      const lean = out.clone().add(new V((hash01(k * 3 + i) - 0.5) * 0.5, -0.1, (hash01(k * 7 + i) - 0.5) * 0.5)).normalize();
      hairs.push(new THREE.Matrix4().compose(root.addScaledVector(lean, 0.075), new THREE.Quaternion().setFromUnitVectors(UP, lean), new V(1, 0.8 + hash01(k + i) * 0.5, 1)));
    }
  });
  shop.many(new THREE.CylinderGeometry(0.003, 0.0055, 0.15, 4), { color: 0xbfe6c4, rim: 0.3, glow: 0.08 }, hairs);

  shop.part = "giantShell";
  shop.zone(box.cut.map((x) => at(x, 0.955)), 0.036, { closed: true });
  shop.zone([new V()], R * 0.98, { outer: true });
  shop.mesh(box.shell, { color: 0x3f9d78, flat: true, rim: 0.4, rough: 0.55 });
  shop.mesh(halfIcosahedron(R * 0.91, 1).shell, { color: 0x1c5945, flat: true, rim: 0.15 });
  shop.mesh(band(box.cut, 1, 0.965, 0.004), { color: 0xc4ffe0, glow: 0.35, rim: 0 });
  shop.mesh(band(box.cut, 0.965, 0.945, 0), { color: 0x1d5f49 });
  shop.mesh(band(box.cut, 0.945, 0.91, 0.004), { color: 0x8fe0ba, glow: 0.2, rim: 0 });

  shop.part = "innerMembrane";
  const b: Body = { x: 0.51, y: 0.48, z: 0.5, rod: 0, uneven: 0.03, seed: plan.seed % 7 };
  shop.zone(outline(b, 0.02), 0.035, { closed: true });
  shop.mesh(shellGeometry(b, 0, 56), { color: 0xd58ad0, rim: 0.5 });
  shop.mesh(shellGeometry(b, 0.04, 56), { color: 0x6a3568, rim: 0.15 });
  shop.mesh(rimGeometry(b, 0, 0.014, 0.004, seg), { color: 0xffdcfb, glow: 0.3 });
  shop.mesh(rimGeometry(b, 0.014, 0.026, 0, seg), { color: 0x5b2c59 });
  shop.mesh(rimGeometry(b, 0.026, 0.04, 0.004, seg), { color: 0xffdcfb, glow: 0.3 });

  shop.part = "giantGenome";
  shop.zone([new V()], 0.42);
  shop.mesh(discGeometry(b, 0.04, -0.12, seg), { color: 0x33224f, glow: 0.1, rough: 0.8 });
  for (let k = 0; k < 2; k++) shop.tube(tangle(plan.seed + k * 9, 62, 0.38, 0.05, 0.37).map((q) => q.setY(q.y - 0.05)), 0.0115, { color: k ? 0xa894ff : COLOR.dna, glow: 0.24, rim: 0.5 }, undefined, false, 4);
  // ready proteins that it brings along
  shop.many(new THREE.SphereGeometry(0.022, 10, 8), { color: 0xffd27a, rim: 0.35 }, Array.from({ length: 14 }, (_, i) => place(Math.cos(i * 2.4) * 0.36 * Math.sqrt((i + 1) / 14), -0.02, Math.sin(i * 2.4) * 0.36 * Math.sqrt((i + 1) / 14))));

  // the corner that opens: arms run from it along the edges of the box
  shop.part = "stargate";
  const tip = new V(0, 0, R);
  const ends: THREE.Vector3[] = [];
  for (let i = 0; i < p.count; i++) {
    const q = new V().fromBufferAttribute(p, i);
    if (Math.abs(q.length() - R) < 1e-3 && q.distanceTo(tip) > 0.1 && q.distanceTo(tip) < R * 1.1 && !ends.some((e) => e.distanceTo(q) < 1e-3)) ends.push(q);
  }
  // the two arms cut by the section plane
  for (const x of [-1, 1]) {
    const along = box.cut.filter((c) => c.x * x > 0.05).sort((m, n) => n.z - m.z)[0];
    if (along && !ends.some((e) => e.distanceTo(along) < 0.05)) ends.push(along);
  }
  for (const e of ends) {
    const to = tip.clone().lerp(e, 0.62);
    const lift = (q: THREE.Vector3) => q.clone().multiplyScalar(1.03);
    shop.tube([lift(tip), lift(tip.clone().lerp(e, 0.3)), lift(to)], 0.042, { color: 0xffc44d, rim: 0.5, glow: 0.15 }, undefined, false, 5);
    if (Math.abs(e.y) < 0.35) shop.zone([lift(tip), lift(to)], 0.06, { outer: true, rank: 0.02 });
  }
  shop.mesh(new THREE.SphereGeometry(0.075, 20, 14), { color: 0xffe3a0, rim: 0.4, glow: 0.18 }).position.copy(tip).multiplyScalar(1.03);
  return {};
}
