import * as THREE from "three";
import { PARTICLE_CAPACITY, PARTICLE_KINDS, type ParticleFrame, type ParticleKind } from "./data.ts";

const STYLE: Record<ParticleKind, { color: number; size: number; opacity: number }> = {
  mineral: { color: 0xc9b78f, size: 0.075, opacity: 0.85 },
  detritus: { color: 0x8a6a45, size: 0.09, opacity: 0.8 },
  plankton: { color: 0x8dffb0, size: 0.07, opacity: 0.8 },
  nectar: { color: 0xffc766, size: 0.1, opacity: 0.9 },
  spore: { color: 0xe3f58f, size: 0.11, opacity: 0.95 },
  dna: { color: 0x7fd3ff, size: 0.08, opacity: 0.95 },
  phage: { color: 0xff6fa0, size: 0.07, opacity: 0.95 },
  vesicle: { color: 0xc79bff, size: 0.09, opacity: 0.9 },
};

const TOXIN_CAPACITY = 64;

/** Round soft sprite texture so points are discs, not squares. */
function discTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(16, 16, 1, 16, 16, 15);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.85)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ParticleLayer {
  readonly group = new THREE.Group();
  private points = new Map<ParticleKind, THREE.Points>();
  private texture: THREE.Texture;
  private toxins: THREE.InstancedMesh;
  private matrix = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private pos = new THREE.Vector3();
  private scl = new THREE.Vector3();

  constructor() {
    this.texture = discTexture();
    for (const kind of PARTICLE_KINDS) {
      const style = STYLE[kind];
      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.BufferAttribute(new Float32Array(PARTICLE_CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geom.setDrawRange(0, 0);
      const mat = new THREE.PointsMaterial({
        color: style.color,
        size: style.size,
        sizeAttenuation: true,
        map: this.texture,
        transparent: true,
        opacity: style.opacity,
        depthWrite: false,
        alphaTest: 0.02,
      });
      const pts = new THREE.Points(geom, mat);
      pts.frustumCulled = false;
      pts.renderOrder = 3;
      this.points.set(kind, pts);
      this.group.add(pts);
    }
    this.toxins = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff4d4d).multiplyScalar(6), transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false }),
      TOXIN_CAPACITY,
    );
    this.toxins.count = 0;
    this.toxins.frustumCulled = false;
    this.toxins.renderOrder = 4;
    this.group.add(this.toxins);
  }

  update(frame: ParticleFrame, timeSec = 0) {
    // Spores glint: size and brightness breathe with time (a global, deterministic twinkle).
    const spore = this.points.get("spore")!.material as THREE.PointsMaterial;
    spore.size = STYLE.spore.size * (1 + 0.3 * Math.sin(timeSec * 6.5));
    spore.opacity = 0.75 + 0.25 * Math.sin(timeSec * 6.5 + 1.3);
    for (const kind of PARTICLE_KINDS) {
      const pts = this.points.get(kind)!;
      const attr = pts.geometry.getAttribute("position") as THREE.BufferAttribute;
      const n = frame.count[kind];
      (attr.array as Float32Array).set(frame.pos[kind].subarray(0, n * 3));
      attr.needsUpdate = true;
      pts.geometry.setDrawRange(0, n);
    }
    for (let i = 0; i < frame.toxinCount; i++) {
      this.pos.set(frame.toxin[i * 4]!, frame.toxin[i * 4 + 1]!, frame.toxin[i * 4 + 2]!);
      const r = frame.toxin[i * 4 + 3]!;
      this.scl.set(r, r * 0.7, r);
      this.matrix.compose(this.pos, this.quat, this.scl);
      this.toxins.setMatrixAt(i, this.matrix);
    }
    this.toxins.count = frame.toxinCount;
    this.toxins.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const pts of this.points.values()) {
      pts.geometry.dispose();
      (pts.material as THREE.Material).dispose();
    }
    this.texture.dispose();
    this.toxins.geometry.dispose();
    (this.toxins.material as THREE.Material).dispose();
    this.toxins.dispose();
  }
}
