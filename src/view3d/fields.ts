import * as THREE from "three";
import type { FieldVolume } from "../sim/world/views.ts";
import { layerToW, sampleVolume, sliceColor } from "./volume.ts";
import { capRadiusAt, SCENE_PER_UM, type Cap } from "./units.ts";

const N = 64;

/**
 * Horizontal slice through the selected field: the chemistry grid (16×16×4) sampled trilinearly
 * at a chosen height. The slice is clipped to the drop's cross-section at that height.
 */
export class FieldSlice {
  readonly mesh: THREE.Mesh;
  private data = new Uint8Array(N * N * 4);
  private texture: THREE.DataTexture;

  constructor() {
    this.texture = new THREE.DataTexture(this.data, N, N, THREE.RGBAFormat);
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.needsUpdate = true;
    const geom = new THREE.PlaneGeometry(1, 1);
    geom.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(
      geom,
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
  }

  hide() {
    this.mesh.visible = false;
  }

  /** `layer` is continuous in [1, nz]. */
  update(volume: FieldVolume | null, layer: number, cap: Cap) {
    if (!volume) {
      this.mesh.visible = false;
      return;
    }
    const w = layerToW(layer, volume.nz);
    const zUm = w * cap.h;
    const radiusAtUm = capRadiusAt(cap, zUm);
    const span = Math.max(1e-4, volume.max - volume.min);
    const a = Math.max(1, cap.a);
    for (let r = 0; r < N; r++) {
      // Texture row r runs from scene +z (world y max) to -z; see PlaneGeometry rotation.
      const v = 1 - r / (N - 1);
      for (let c = 0; c < N; c++) {
        const u = c / (N - 1);
        const dx = (u - 0.5) * 2 * a;
        const dz = (v - 0.5) * 2 * a;
        const rad = Math.hypot(dx, dz);
        const o = (r * N + c) * 4;
        if (rad > radiusAtUm) {
          this.data[o + 3] = 0;
          continue;
        }
        const t = Math.min(1, Math.max(0, (sampleVolume(volume.values, volume.nx, volume.ny, volume.nz, u, v, w) - volume.min) / span));
        const [R, G, B, A] = sliceColor(volume.kind, t);
        this.data[o] = R;
        this.data[o + 1] = G;
        this.data[o + 2] = B;
        const edge = Math.min(1, (radiusAtUm - rad) / (a * 0.03 + 1e-6));
        this.data[o + 3] = Math.round(255 * A * edge);
      }
    }
    this.texture.needsUpdate = true;
    const size = a * 2 * SCENE_PER_UM;
    this.mesh.scale.set(size, 1, size);
    this.mesh.position.y = zUm * SCENE_PER_UM;
    this.mesh.visible = true;
  }

  dispose() {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
