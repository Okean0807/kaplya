import * as THREE from "three";
import {
  DEAD_BUCKET,
  FLAG_ATTACHED,
  FLAG_DORMANT,
  FLAG_FAVORED,
  FLAG_LINEAGE,
  FLAG_MATE,
  FLAG_SELECTED,
  ORG_BUCKETS,
  type OrgFrame,
} from "./data.ts";
import { shimmer } from "./noise.ts";

/** One simple silhouette per leading role. All point along local +x, scaled by the cell radius. */
function shapeFor(bucket: string, segments: number): THREE.BufferGeometry {
  const seg = Math.max(8, Math.round(segments / 6));
  switch (bucket) {
    case "photo":
      return new THREE.SphereGeometry(1, seg, Math.max(6, seg - 2));
    case "graze": {
      const g = new THREE.CapsuleGeometry(0.62, 1.1, 4, seg);
      g.rotateZ(Math.PI / 2);
      return g;
    }
    case "hunt": {
      const g = new THREE.ConeGeometry(0.8, 2.4, Math.max(6, seg - 2));
      g.rotateZ(-Math.PI / 2);
      return g;
    }
    case "scavenge":
      return new THREE.DodecahedronGeometry(1.05, 0);
    case "filter": {
      const g = new THREE.CylinderGeometry(1.35, 1.35, 0.45, seg);
      return g;
    }
    case "sip": {
      const g = new THREE.TorusGeometry(0.85, 0.34, 8, seg);
      g.rotateX(Math.PI / 2);
      return g;
    }
    case "latch":
      return new THREE.BoxGeometry(1.7, 1.1, 1.1);
    case "venom": {
      const g = new THREE.TetrahedronGeometry(1.4, 0);
      g.rotateZ(Math.PI / 4);
      return g;
    }
    default:
      return new THREE.SphereGeometry(0.8, seg, Math.max(6, seg - 2));
  }
}

const HALO_CAPACITY = 256;

export class OrganismLayer {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  private halo: THREE.InstancedMesh;
  private geoms: THREE.BufferGeometry[] = [];
  private matrix = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private pos = new THREE.Vector3();
  private scl = new THREE.Vector3();
  private color = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);
  private segments: number;

  constructor(capacity: number, segments: number, shadows: boolean) {
    this.segments = segments;
    for (const bucket of ORG_BUCKETS) {
      const geom = shapeFor(bucket, segments);
      const dead = bucket === "dead";
      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: dead ? 0.9 : 0.42,
        metalness: 0.0,
        transparent: dead,
        opacity: dead ? 0.55 : 1,
      });
      const mesh = new THREE.InstancedMesh(geom, mat, capacity);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = shadows && !dead;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.meshes.push(mesh);
      this.geoms.push(geom);
      this.group.add(mesh);
    }
    const ringGeom = new THREE.TorusGeometry(1, 0.06, 6, 28);
    ringGeom.rotateX(Math.PI / 2);
    this.halo = new THREE.InstancedMesh(
      ringGeom,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }),
      HALO_CAPACITY,
    );
    this.halo.count = 0;
    this.halo.frustumCulled = false;
    this.halo.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(HALO_CAPACITY * 3), 3);
    this.group.add(this.halo);
  }

  setShadows(on: boolean) {
    this.meshes.forEach((m, i) => (m.castShadow = on && i !== DEAD_BUCKET));
  }

  update(frame: OrgFrame, timeSec: number) {
    const counts = new Array<number>(this.meshes.length).fill(0);
    let halos = 0;
    for (let i = 0; i < frame.count; i++) {
      const b = frame.bucket[i]!;
      const mesh = this.meshes[b]!;
      const slot = counts[b]!++;
      const f = frame.flags[i]!;
      const dormant = (f & FLAG_DORMANT) !== 0;
      const dead = b === DEAD_BUCKET;
      const pulse = 1 + shimmer(frame.id[i]!, timeSec, 2) * (dormant ? 0.01 : dead ? 0 : 0.035);
      const r = frame.radius[i]! * pulse * (dead ? 0.8 : dormant ? 0.85 : 1);
      this.pos.set(frame.x[i]!, frame.y[i]!, frame.z[i]!);
      this.quat.setFromAxisAngle(this.up, frame.yaw[i]!);
      this.scl.set(r, r, r);
      this.matrix.compose(this.pos, this.quat, this.scl);
      mesh.setMatrixAt(slot, this.matrix);
      const vigor = frame.vigor[i]!;
      if (dead) this.color.setHSL(0, 0, 0.32);
      else if (dormant) this.color.setHSL(frame.hue[i]! / 360, 0.22, 0.3);
      else this.color.setHSL(frame.hue[i]! / 360, 0.72, 0.42 + vigor * 0.16 + ((f & FLAG_ATTACHED) !== 0 ? 0.06 : 0));
      mesh.setColorAt(slot, this.color);

      const flagged = f & (FLAG_SELECTED | FLAG_FAVORED | FLAG_MATE | FLAG_LINEAGE);
      if (flagged && halos < HALO_CAPACITY) {
        const hr = frame.radius[i]! * ((f & FLAG_SELECTED) !== 0 ? 2.1 : 1.7);
        this.scl.set(hr, hr, hr);
        this.quat.identity();
        this.matrix.compose(this.pos, this.quat, this.scl);
        this.halo.setMatrixAt(halos, this.matrix);
        if (f & FLAG_SELECTED) this.color.set(0xffffff);
        else if (f & FLAG_MATE) this.color.set(0xff7ab8);
        else if (f & FLAG_FAVORED) this.color.set(0xffd25a);
        else this.color.set(0x7affd9);
        this.halo.setColorAt(halos, this.color);
        halos++;
      }
    }
    this.meshes.forEach((m, i) => {
      m.count = counts[i]!;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
    this.halo.count = halos;
    this.halo.instanceMatrix.needsUpdate = true;
    if (this.halo.instanceColor) this.halo.instanceColor.needsUpdate = true;
  }

  /** Number of draw calls this layer adds at most (one per shape plus the halo). */
  get drawCalls() {
    return this.meshes.filter((m) => m.count > 0).length + (this.halo.count > 0 ? 1 : 0);
  }

  dispose() {
    for (const m of this.meshes) (m.material as THREE.Material).dispose();
    for (const g of this.geoms) g.dispose();
    this.halo.geometry.dispose();
    (this.halo.material as THREE.Material).dispose();
    this.meshes.forEach((m) => m.dispose());
    this.halo.dispose();
    void this.segments;
  }
}
