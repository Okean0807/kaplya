import * as THREE from "three";
import { XRAY_COLOR } from "../../ui/xray-state.ts";
import { hash01 } from "../noise.ts";
import { COLOR } from "./organelles.ts";
import { place, type Workshop } from "./paint.ts";
import { buildEnveloped, buildGiant } from "./euk-virus.ts";
import { buildPhage } from "./phage.ts";
import { discGeometry, outline, rimGeometry, shellGeometry, bodyPoint, type Body } from "./shape.ts";
import { buildSpore } from "./spore.ts";
import { hueColor, type ThingParts, type ThingPlan } from "./thing-plan.ts";

export function buildThing(shop: Workshop, plan: ThingPlan): ThingParts {
  const parts = plan.thing === "enveloped" || plan.thing === "particle" ? buildEnveloped(shop, plan.thing === "particle" ? { ...plan, antibody: plan.antibody ?? true } : plan) : plan.thing === "giant" ? buildGiant(shop, plan) : plan.thing === "phage" || plan.thing === "carrier" ? buildPhage(shop, plan) : plan.thing === "spore" ? buildSpore(shop, plan) : plan.thing === "dna" ? freeDna(shop, plan) : buildVesicle(shop, plan);
  shop.part = undefined;
  return parts;
}

type Helix = { half: number; radius: number; turns: number; strand: number; part: "helix" | "cargo"; gene: "gene" | "cargo"; hue: number };

/** Double helix along x with one marked stretch. Base pairs are lost from the ends as the piece decays. */
function helix(shop: Workshop, parent: THREE.Object3D, h: Helix, detail: number): (left: number) => void {
  const at = (u: number, side: number, out = new THREE.Vector3()) => {
    const a = u * h.turns * Math.PI * 2 + side * 2.5;
    // frayed ends: the strands part
    const fray = Math.max(0, Math.abs(u - 0.5) * 2 - 0.86) / 0.14;
    const r = h.radius * (1 + fray * 0.9);
    return out.set((u - 0.5) * 2 * h.half, Math.sin(a) * r, Math.cos(a) * r);
  };
  const run = (from: number, to: number, side: number) => Array.from({ length: Math.round((to - from) * h.turns * 14) + 2 }, (_, i, all = Math.round((to - from) * h.turns * 14) + 1) => at(from + ((to - from) * i) / all, side));
  const geneColor = hueColor(h.hue);
  const spans: [number, number, "helix" | "cargo" | "gene", number, number][] = [
    [0, 0.34, h.part, COLOR.dna, 0.2],
    [0.34, 0.66, h.gene, geneColor, 0.45],
    [0.66, 1, h.part, COLOR.dna, 0.2],
  ];
  for (const [from, to, part, color, glow] of spans) {
    shop.part = part;
    shop.zone([at(from, 0).setY(0).setZ(0), at(to, 0).setY(0).setZ(0)], h.radius * 1.25, { outer: true });
    for (const side of [0, 1]) shop.tube(run(from, to, side), h.strand, { color, glow, rim: 0.5 }, parent, false, 3);
  }
  const pairs = Math.round(h.turns * 10 * (0.5 + detail * 0.5));
  const order = Array.from({ length: pairs }, (_, i) => (i + 0.5) / pairs).sort((a, b) => Math.abs(a - 0.5) - Math.abs(b - 0.5));
  const bars: THREE.InstancedMesh[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const half of [0, 1]) {
    const places = order.map((u) => {
      const a = at(u, half);
      const mid = at(u, 1 - half).add(a).multiplyScalar(0.5);
      const dir = mid.clone().sub(a);
      const len = dir.length();
      return new THREE.Matrix4().compose(a.add(mid).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()), new THREE.Vector3(1, len, 1));
    });
    shop.part = h.part;
    bars.push(shop.many(new THREE.CylinderGeometry(h.strand * 0.55, h.strand * 0.55, 1, 7), { color: half ? 0xffd37a : 0x7fe0c0, glow: 0.18 }, places, parent)!);
  }
  return (left) => {
    for (const b of bars) b.count = Math.max(0, Math.round(pairs * left));
  };
}

function freeDna(shop: Workshop, plan: ThingPlan): ThingParts {
  const g = new THREE.Group();
  shop.group.add(g);
  const pairs = helix(shop, g, { half: 1, radius: 0.17, turns: 4.5, strand: 0.026, part: "helix", gene: "gene", hue: plan.hue }, plan.detail);
  return { follow: (v) => pairs(v.left), turn: (t) => (g.rotation.x = t * 0.35) };
}

/** A bubble of the cell membrane cut in half: two rows of lipids, a few proteins and a piece of DNA inside. */
function buildVesicle(shop: Workshop, plan: ThingPlan): ThingParts {
  const seg = plan.detail < 0.5 ? 56 : 96;
  const b: Body = { x: 0.74, y: 0.7, z: 0.72, rod: 0, uneven: 0.02, seed: plan.seed % 11 };
  shop.part = "bubble";
  shop.zone(outline(b, 0.05), 0.075, { closed: true });
  shop.zone([new THREE.Vector3()], 0.78, { outer: true });
  shop.mesh(shellGeometry(b, 0, 64), { color: 0x9b7bd6, rim: 0.7, channel: "life" });
  shop.mesh(shellGeometry(b, 0.1, 64), { color: 0x6a4fae, rim: 0.2, channel: "life" });
  shop.mesh(rimGeometry(b, 0.004, 0.096, -0.02, seg), { color: 0x4a3a86, glow: 0.05 });
  const heads: THREE.Matrix4[] = [];
  const tails: THREE.Matrix4[] = [];
  const v = new THREE.Vector3();
  const n = Math.round(96 * (0.5 + plan.detail * 0.5));
  for (const [inset, dir] of [
    [0.012, 1],
    [0.088, -1],
  ] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      bodyPoint(b, Math.cos(a), 0, Math.sin(a), inset, v);
      heads.push(place(v.x, 0.004, v.z));
      bodyPoint(b, Math.cos(a), 0, Math.sin(a), inset + dir * 0.02, v);
      for (const s of [-0.005, 0.005]) {
        const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, Math.PI / 2 - a, "XYZ"));
        tails.push(new THREE.Matrix4().compose(new THREE.Vector3(v.x - Math.sin(a) * s, 0, v.z + Math.cos(a) * s), q, new THREE.Vector3(1, 1, 1)));
      }
    }
  }
  shop.many(new THREE.SphereGeometry(0.0145, 8, 6), { color: 0xd9c6ff, glow: 0.2, channel: "life" }, heads);
  shop.many(new THREE.CylinderGeometry(0.0028, 0.0028, 0.032, 5), { color: 0xf2dca0, glow: 0.15 }, tails);
  const proteins = [0.4, 1.7, 2.9, 4.1, 5.3].map((a, i) => {
    bodyPoint(b, Math.cos(a + hash01(plan.seed + i) * 0.3), 0, Math.sin(a + hash01(plan.seed + i) * 0.3), 0.05, v);
    return new THREE.Matrix4().makeScale(1, 1.1, 1).setPosition(v.x, 0, v.z);
  });
  shop.many(new THREE.SphereGeometry(0.052, 18, 14), { color: XRAY_COLOR.phage, rim: 0.4 }, proteins);
  shop.mesh(discGeometry(b, 0.1, -0.2, seg), { color: 0x3b2c78, opacity: 0.4, rim: 0 });
  const g = new THREE.Group();
  g.rotation.y = 0.5;
  shop.group.add(g);
  const zones = shop.zones.length;
  helix(shop, g, { half: 0.42, radius: 0.1, turns: 2.4, strand: 0.018, part: "cargo", gene: "cargo", hue: plan.hue }, plan.detail);
  for (const z of shop.zones.slice(zones)) for (const p of z.points) p.applyEuler(g.rotation);
  return { turn: (t) => (g.rotation.x = t * 0.3) };
}
