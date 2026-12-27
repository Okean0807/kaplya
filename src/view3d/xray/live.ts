import * as THREE from "three";
import type { BloodLook } from "../../ui/blood-look.ts";
import { XRAY_COLOR, type MrnaPool } from "../../ui/xray-state.ts";
import { hash01 } from "../noise.ts";
import type { Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { SYMPTOMS } from "./symptoms.ts";
import { CAPACITY, CHANNELS, type Visual } from "./visual.ts";

/** Places that the moving parts use; each builder returns its own. */
export type Anatomy = {
  /** Points along the DNA. */
  dna: THREE.Vector3[];
  /** Pores of the nucleus; empty in a bacterium. */
  gates: THREE.Vector3[];
  ribosomes: THREE.Vector3[];
  /** Mitochondria, or the respiratory chain in the membrane. */
  power: THREE.Vector3[];
  /** Point of the membrane at angle `a`. */
  rim: (a: number, out: THREE.Vector3) => THREE.Vector3;
  /** Water pump of the cell; `phase` counts its strokes. */
  pump?: (phase: number) => void;
  /** Plasma cells: moves the parts that follow their own state (stage, marker, acid). */
  blood?: (look: BloodLook) => void;
  /** Shows this many neighbours in the common slime. */
  mates?: (count: number) => void;
};

/** The moving parts are drawn larger than the organelles suggest: they must be seen on a phone. */
const SIZE = 1.7;

type Part = { get: (v: Visual) => number; mesh: THREE.InstancedMesh; shown: number; put: (i: number, out: THREE.Object3D) => void };

const POOL_COLOR: Record<MrnaPool, number> = { growth: XRAY_COLOR.growth, stress: XRAY_COLOR.stress, repair: XRAY_COLOR.mend, eps: XRAY_COLOR.eps, phage: XRAY_COLOR.phage };

/** Parts that follow the model: their number is the state, their movement only shows that a process goes on. */
export class LiveParts {
  private readonly parts: Part[] = [];
  private readonly dummy = new THREE.Object3D();
  /** Clocks: each process stops with its own field. */
  private flow = 0;
  private build = 0;
  private burn = 0;
  private readonly shop: Workshop;
  private readonly at: Anatomy;
  private started = false;
  /** Place of each virus particle: the one that is taken out gives its turn to the last. */
  private readonly order = Array.from({ length: CAPACITY.phages }, (_, i) => i);
  private crowd = 0;

  constructor(shop: Workshop, at: Anatomy, seed: number, viruses?: CellPlan["viruses"]) {
    this.shop = shop;
    this.at = at;
    const h = (i: number, k: number) => hash01(seed * 7 + i * 13 + k * 101);
    const pick = (list: THREE.Vector3[], v: number) => list[Math.min(list.length - 1, Math.floor(v * list.length))]!;
    const v = new THREE.Vector3();
    // nothing comes out of the pieces that were taken away
    const makers = shop.makers.length ? shop.makers : at.ribosomes;
    const power = shop.stations.length ? shop.stations : at.power;

    const ring = new THREE.TorusGeometry(0.026, 0.0045, 6, 18);
    ring.rotateX(Math.PI / 2);
    const site = (i: number) => pick(at.dna, h(i, 1));
    this.add((x) => x.breaks, CAPACITY.breaks, new THREE.OctahedronGeometry(0.014, 0), XRAY_COLOR.breaks, (i, o) => {
      o.position.copy(site(i));
      o.position.y += 0.012;
      o.rotation.set(0.6, i, 0.4);
      o.scale.set(1.5, 0.7, 0.7);
    });
    this.add((x) => x.repairs, CAPACITY.repairs, ring, XRAY_COLOR.repair, (i, o) => {
      o.position.copy(site(i));
      o.position.y += 0.014;
      o.scale.setScalar(1 + 0.16 * Math.sin(this.flow * 5 + i));
    });

    const strand = new THREE.CatmullRomCurve3([-2, -1, 0, 1, 2].map((k) => new THREE.Vector3(k * 0.016, 0, k % 2 === 0 ? 0.008 : -0.008)));
    (Object.keys(POOL_COLOR) as MrnaPool[]).forEach((pool, p) => {
      this.add((x) => x.mrna[pool], CAPACITY.mrna, new THREE.TubeGeometry(strand, 14, 0.0048, 5), POOL_COLOR[pool], (i, o) => {
        const k = i + p * 50;
        const from = pick(at.dna, h(k, 2));
        const to = pick(makers, h(k, 3));
        const u = (h(k, 4) + this.flow * (0.05 + 0.03 * h(k, 5))) % 1;
        // out of the nucleus through the nearest pore, then to a ribosome, where the mRNA is read
        const gate = nearest(at.gates, to);
        if (gate) {
          if (u < 0.35) o.position.lerpVectors(from, gate, u / 0.35);
          else o.position.lerpVectors(gate, to, Math.min(1, (u - 0.35) / 0.4));
        } else o.position.lerpVectors(from, to, Math.min(1, u / 0.6));
        o.position.y = Math.max(o.position.y, 0) + 0.02;
        o.rotation.y = h(k, 6) * 6.28 + this.flow * 0.3;
        o.scale.setScalar(Math.min(1, u * 9, (1 - u) * 9));
      });
    });

    this.add((x) => x.proteins, CAPACITY.proteins, new THREE.CapsuleGeometry(0.0065, 0.022, 3, 7), XRAY_COLOR.protein, (i, o) => {
      const u = (h(i, 7) + this.build * 0.16) % 1;
      o.position.copy(pick(makers, h(i, 8)));
      o.position.x += u * 0.03;
      o.position.y += 0.012 + u * 0.035;
      o.rotation.set(0.5, h(i, 9) * 6.28, 1.2);
      o.scale.set(1, 0.25 + u, 1).multiplyScalar(Math.min(1, (1 - u) * 6));
    });
    this.add((x) => x.atp, CAPACITY.atp, new THREE.OctahedronGeometry(0.0095, 0), XRAY_COLOR.energy, (i, o) => {
      const u = (h(i, 10) + this.burn * 0.09) % 1;
      const a = h(i, 11) * 6.28;
      o.position.copy(pick(power, h(i, 12)));
      // away from the membrane, towards the middle of the cell
      v.set(-o.position.x * 0.35 + Math.cos(a) * 0.12, 0, -o.position.z * 0.35 + Math.sin(a) * 0.12);
      o.position.addScaledVector(v, u);
      o.position.y = 0.035;
      o.scale.setScalar(Math.min(1, u * 8, (1 - u) * 5));
    });
    this.add((x) => x.ros, CAPACITY.ros, new THREE.TetrahedronGeometry(0.014, 0), XRAY_COLOR.ros, (i, o) => {
      o.position.copy(pick(at.ribosomes, h(i, 13)));
      const w = this.flow * 4 + i * 2.1;
      o.position.x += Math.sin(w) * 0.022;
      o.position.z += Math.cos(w * 1.3) * 0.022;
      o.position.y = 0.03;
      o.rotation.set(w, w * 0.7, 0);
    });
    this.add((x) => x.wounds, CAPACITY.wounds, new THREE.SphereGeometry(0.03, 12, 8), XRAY_COLOR.damage, (i, o) => {
      at.rim(((i * 0.618) % 1) * 6.283, o.position);
      o.position.y = 0.006;
      o.scale.set(0.8 + h(i, 14) * 0.6, 0.35, 0.8 + h(i, 15) * 0.6);
    });
    this.add((x) => (at.gates.length ? 0 : x.shield), CAPACITY.shield, new THREE.CylinderGeometry(0.013, 0.013, 0.014, 6), XRAY_COLOR.catalase, (i, o) => {
      o.position.copy(pick(at.ribosomes, h(i, 16)));
      o.position.y = 0.012;
    });
    // the first particles are enough for a finger, wherever the model has got to with the assembly
    const sleeper = (i: number) => at.dna[Math.min(at.dna.length - 1, Math.floor(at.dna.length * 0.3) + i)]!;
    const nest = (i: number) => pick(at.ribosomes, (h(i, 17) + i * 0.618) % 1);
    shop.part = "viruses";
    if (viruses === "sleeping") for (let i = 0; i < CAPACITY.prophage; i++) shop.zone([sleeper(i)], 0.05, { rank: 0.015 });
    if (viruses === "active")
      for (let i = 0; i < CAPACITY.phages; i++) {
        shop.startPiece("viruses", i);
        shop.zone([nest(i)], 0.05, { rank: 0.015, shown: () => this.order.indexOf(i) < Math.max(1, this.crowd) });
      }
    shop.part = "viruses";
    this.add((x) => x.prophage, CAPACITY.prophage, new THREE.SphereGeometry(0.0125, 10, 8), XRAY_COLOR.phage, (i, o) => {
      o.position.copy(sleeper(i));
    });

    const head = new THREE.IcosahedronGeometry(0.02, 0);
    head.translate(0, 0.022, 0);
    const tail = new THREE.CylinderGeometry(0.0035, 0.006, 0.034, 6);
    tail.translate(0, -0.008, 0);
    const lay = (slot: number, o: THREE.Object3D) => {
      const i = this.order[slot]!;
      const { part, piece } = this.shop.chosen;
      const one = part === "viruses" && piece !== null && this.order.indexOf(piece) < this.crowd;
      o.position.copy(nest(i));
      o.position.y = 0.03;
      o.rotation.set(1.1, h(i, 18) * 6.28, 0);
      o.scale.setScalar((1.15 + 0.45 * this.shop.uniforms.signs.strain.value) * (!one ? 1 : i === piece ? 1.9 : 0.7));
    };
    this.add((x) => x.phages, CAPACITY.phages, head, XRAY_COLOR.phage, lay, true);
    this.add((x) => x.phages, CAPACITY.phages, tail, 0xffd3e6, lay);
    shop.part = undefined;
  }

  /** Number of copies on the screen now, in the order the parts were added; tests read it. */
  counts(): number[] {
    return this.parts.map((p) => Math.round(p.shown));
  }

  private add(get: Part["get"], capacity: number, g: THREE.BufferGeometry, color: number, put: Part["put"], flat = false) {
    if (color !== XRAY_COLOR.damage) g.scale(SIZE, SIZE, SIZE);
    const mesh = this.shop.many(g, { color, glow: 0.8, rim: 0.3, rough: 0.5, flat }, Array.from({ length: capacity }, () => new THREE.Matrix4()))!;
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.parts.push({ get, mesh, shown: 0, put });
  }

  /** Fewer viruses than a moment ago: the person took one out, and it is the chosen one that must go. */
  private follow(count: number) {
    const { chosen } = this.shop;
    if (count < this.crowd && chosen.last !== null && chosen.part === "viruses") {
      const slot = this.order.indexOf(chosen.last);
      if (slot < this.crowd) this.order.splice(this.crowd - 1, 0, ...this.order.splice(slot, 1));
      chosen.last = null;
    }
    this.crowd = count;
  }

  /** `dt` is 0 while the drop is paused; `still` shows the numbers without any movement. */
  update(v: Visual, dt: number, real: number, still: boolean) {
    this.follow(v.phages);
    const k = still || !this.started ? 1 : 1 - Math.exp(-real * 4);
    this.started = true;
    const levels = this.shop.uniforms.levels;
    for (const c of CHANNELS) levels[c].value += (v.levels[c] - levels[c].value) * k;
    const signs = this.shop.uniforms.signs;
    for (const s of SYMPTOMS) signs[s].value += (v.signs[s] - signs[s].value) * k;
    if (!still) {
      this.flow += dt * v.pace;
      this.build += dt * levels.ribosome.value;
      this.burn += dt * v.pace * (0.25 + 0.75 * levels.power.value);
      this.shop.uniforms.uTime.value += dt * v.pace;
    }
    for (const part of this.parts) {
      const want = part.get(v);
      part.shown += (want - part.shown) * k;
      if (Math.abs(want - part.shown) < 0.02) part.shown = want;
      const n = Math.min(part.mesh.instanceMatrix.count, Math.ceil(part.shown));
      for (let i = 0; i < n; i++) {
        const o = this.dummy;
        o.rotation.set(0, 0, 0);
        o.scale.setScalar(1);
        part.put(i, o);
        o.scale.multiplyScalar(Math.max(0.001, Math.min(1, part.shown - i)));
        o.updateMatrix();
        part.mesh.setMatrixAt(i, o.matrix);
      }
      part.mesh.count = n;
      part.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

function nearest(list: THREE.Vector3[], to: THREE.Vector3): THREE.Vector3 | null {
  let best: THREE.Vector3 | null = null;
  let d = Infinity;
  for (const p of list) {
    const x = p.distanceToSquared(to);
    if (x < d) {
      d = x;
      best = p;
    }
  }
  return best;
}
