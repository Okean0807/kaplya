import * as THREE from "three";
import { hash01 } from "../noise.ts";
import { COLOR, tangle } from "./organelles.ts";
import { place, type Workshop } from "./paint.ts";
import { bodyPoint, discGeometry, outline, rimGeometry, shellGeometry, type Body } from "./shape.ts";
import { hueColor, type ThingParts, type ThingPlan } from "./thing-plan.ts";

const C = { coat: 0xb5793a, coatLight: 0xf2c98a, coatDark: 0x5e3a1b, cortex: 0xe9dcc0, cortexDark: 0xa99a78, veil: 0xcfe0d8, core: 0x6b7a45, coreLight: 0xcfe08a };

/** A resting spore cut in half: layers of armour around a dry core. A complex cell keeps its nucleus, a bacterium has none. */
export function buildSpore(shop: Workshop, plan: ThingPlan): ThingParts {
  const seg = plan.detail < 0.5 ? 64 : 120;
  const s = plan.seed;
  const b: Body = plan.complex ? { x: 0.86, y: 0.8, z: 0.84, rod: 0, uneven: 0.015, seed: s % 9 } : { x: 0.95, y: 0.68, z: 0.7, rod: 0, uneven: 0.01, seed: s % 9 };
  const middle = [new THREE.Vector3(-0.1, 0, 0), new THREE.Vector3(0.1, 0, 0)];
  const v = new THREE.Vector3();

  shop.part = "sporeCoat";
  shop.zone(outline(b, 0.05), 0.085, { closed: true });
  shop.zone(middle, 0.9, { outer: true });
  const veil: Body = { ...b, x: b.x + 0.07, y: b.y + 0.07, z: b.z + 0.07, uneven: 0.05 };
  shop.mesh(shellGeometry(veil, 0, Math.min(seg, 72)), { color: C.veil, opacity: 0.22, rim: 0.7 });
  shop.mesh(rimGeometry(veil, 0, 0.008, 0, seg), { color: C.veil, glow: 0.2 });
  shop.mesh(shellGeometry(b, 0, Math.min(seg, 72)), { color: C.coat, rim: 0.35, rough: 0.7 });
  // thin leaves of protein, one on another
  const leaves = 6;
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * 0.12;
    shop.mesh(rimGeometry(b, a, a + 0.013, 0.003, seg), { color: C.coatLight, glow: 0.12 });
    shop.mesh(rimGeometry(b, a + 0.013, a + 0.12 / leaves, 0.0, seg), { color: C.coatDark });
  }
  if (plan.complex) {
    // warts on the shell of a resting alga
    const warts: THREE.Matrix4[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < Math.round(110 * plan.detail); i++) {
      const y = -((i + 0.5) / Math.round(110 * plan.detail));
      const a = i * 2.39996;
      const d = new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
      bodyPoint(b, d.x, d.y, d.z, -0.02, v);
      warts.push(new THREE.Matrix4().compose(v, new THREE.Quaternion().setFromUnitVectors(up, d), new THREE.Vector3(1, 1, 1)));
    }
    shop.many(new THREE.ConeGeometry(0.03, 0.07, 7), { color: C.coat, rough: 0.7 }, warts);
  }

  shop.part = "cortex";
  shop.zone(outline(b, 0.24), 0.1, { closed: true });
  shop.mesh(rimGeometry(b, 0.12, 0.345, -0.004, seg), { color: C.cortex, glow: 0.1, rough: 0.8 });
  for (let i = 0; i < 5; i++) shop.mesh(rimGeometry(b, 0.15 + i * 0.04, 0.156 + i * 0.04, 0, seg), { color: C.cortexDark });
  shop.mesh(shellGeometry(b, 0.345, Math.min(seg, 72)), { color: C.cortexDark, rim: 0.1 });

  shop.part = "sporeCore";
  shop.zone(middle, 0.46, { flat: true });
  shop.mesh(rimGeometry(b, 0.345, 0.36, 0.004, seg), { color: C.coreLight, glow: 0.35, channel: "life" });
  shop.mesh(discGeometry(b, 0.36, -0.05, seg), { color: C.core, glow: 0.15, rough: 0.9, channel: "life" });
  // packed proteins: a dry core is grainy
  const grains: THREE.Matrix4[] = [];
  for (let i = 0; i < Math.round(260 * plan.detail); i++) {
    const a = hash01(s * 3 + i) * Math.PI * 2;
    bodyPoint(b, Math.cos(a), 0, Math.sin(a), 0.4, v).multiplyScalar(Math.sqrt(hash01(s * 17 + i * 5)));
    grains.push(place(v.x, -0.05 + hash01(i) * 0.03, v.z, 0.7 + hash01(i * 7) * 0.6));
  }
  shop.many(new THREE.IcosahedronGeometry(0.012, 0), { color: 0xa9b878, flat: true, channel: "life" }, grains);

  const spots: THREE.Vector3[] = (plan.complex ? [[0.27, 0.22], [-0.3, 0.18], [0.28, -0.2], [-0.02, 0.34]] : [[0.44, 0.06], [-0.46, -0.04], [0.02, 0.24], [0.1, -0.25]]).map(([x, z]) => new THREE.Vector3(x!, 0, z!));
  shop.part = "sporeStore";
  for (const p of spots) shop.zone([p], 0.065);
  const stores = shop.many(new THREE.SphereGeometry(0.058, 20, 14), { color: plan.complex ? 0xffd45e : COLOR.granule, rim: 0.6, rough: 0.25 }, spots.map((p) => place(p.x, -0.01, p.z)))!;

  if (plan.complex) {
    const g = new THREE.Group();
    g.position.set(-0.04, 0, -0.04);
    shop.group.add(g);
    shop.part = "sporeNucleus";
    const nb: Body = { x: 0.2, y: 0.18, z: 0.19, rod: 0, uneven: 0.02, seed: 2 };
    shop.zone(outline(nb, 0.01).map((p) => p.add(g.position)), 0.026, { closed: true });
    shop.zone([g.position.clone()], 0.2);
    shop.mesh(shellGeometry(nb, 0, 40), { color: COLOR.nucleus, rim: 0.4 }, g);
    shop.mesh(rimGeometry(nb, 0, 0.018, 0.004, 40), { color: COLOR.nucleusLight, glow: 0.3 }, g);
    shop.mesh(discGeometry(nb, 0.018, -0.04, 40), { color: 0x3a2f86 }, g);
    shop.part = "sporeDna";
    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2 + 0.4;
      const pts = tangle(s + c * 9, 14, 0.055, 0.02, 0.055).map((p) => p.add(new THREE.Vector3(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08)));
      shop.zone([new THREE.Vector3(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08).add(g.position)], 0.06);
      shop.tube(pts, 0.014, { color: hueColor(plan.hue + c * 24, 0.6, 0.72), glow: 0.2 }, g, false, 6);
    }
  } else {
    // the chromosome of a bacterial spore is wound into a tight ring
    shop.part = "sporeDna";
    const ring = Array.from({ length: 150 }, (_, i) => {
      const a = (i / 150) * Math.PI * 2;
      const r = 0.16 + 0.042 * Math.cos(a * 25);
      return new THREE.Vector3(Math.cos(a) * r * 1.35, 0.01 + 0.042 * Math.sin(a * 25), Math.sin(a) * r * 0.8);
    });
    shop.zone(ring.filter((_, i) => i % 5 === 0), 0.05, { closed: true });
    shop.tube(ring, 0.0125, { color: COLOR.dna, glow: 0.28, rim: 0.5 }, undefined, true, 3);
  }
  return {
    follow: (x) => {
      shop.uniforms.levels.life.value = x.ripe;
      // an empty store stays as a small shrunken drop
      spots.forEach((p, i) => stores.setMatrixAt(i, place(p.x, -0.01, p.z, x.store > 0 ? 1 : 0.4)));
      stores.instanceMatrix.needsUpdate = true;
    },
  };
}
