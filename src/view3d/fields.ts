import * as THREE from "three";
import type { FieldVolume } from "../sim/world/views.ts";
import { ISO_STEPS, layerToW, normalizeField, sampleVolume, sliceColor } from "./volume.ts";
import { capRadiusAt, SCENE_PER_UM, type Cap } from "./units.ts";

const N = 96;

/**
 * Horizontal slice through the selected field: the chemistry grid (16×16×GRID_NZ) sampled trilinearly
 * at a chosen height. The slice is clipped to the drop's cross-section at that height.
 */
export class FieldSlice {
  readonly mesh: THREE.Mesh;
  private data = new Uint8Array(96 * 96 * 4);
  private texture: THREE.DataTexture;
  private t = new Float32Array(N * N);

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
    const a = Math.max(1, cap.a);
    const t = this.t;
    // Pass 1: field value on the fixed colour range (NaN outside the drop's cross-section at this height).
    for (let r = 0; r < N; r++) {
      const v = 1 - r / (N - 1);
      for (let c = 0; c < N; c++) {
        const u = c / (N - 1);
        const rad = Math.hypot((u - 0.5) * 2 * a, (v - 0.5) * 2 * a);
        t[r * N + c] = rad > radiusAtUm ? Number.NaN : normalizeField(volume.kind, sampleVolume(volume.values, volume.nx, volume.ny, volume.nz, u, v, w));
      }
    }
    // Pass 2: colour, plus isolines where the band index changes between neighbouring texels.
    const band = (x: number) => Math.floor(x * ISO_STEPS - 1e-9);
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const o = (r * N + c) * 4;
        const tv = t[r * N + c]!;
        if (Number.isNaN(tv)) {
          this.data[o + 3] = 0;
          continue;
        }
        const [R, G, B, A] = sliceColor(volume.kind, tv);
        void A;
        const rad = Math.hypot((c / (N - 1) - 0.5) * 2 * a, (1 - r / (N - 1) - 0.5) * 2 * a);
        const edge = Math.min(1, (radiusAtUm - rad) / (a * 0.03 + 1e-6));
        const right = c + 1 < N ? t[r * N + c + 1]! : Number.NaN;
        const down = r + 1 < N ? t[(r + 1) * N + c]! : Number.NaN;
        const iso = (!Number.isNaN(right) && band(right) !== band(tv)) || (!Number.isNaN(down) && band(down) !== band(tv));
        if (iso) {
          this.data[o] = 255;
          this.data[o + 1] = 255;
          this.data[o + 2] = 255;
          this.data[o + 3] = Math.round(190 * edge);
        } else {
          this.data[o] = R;
          this.data[o + 1] = G;
          this.data[o + 2] = B;
          this.data[o + 3] = Math.round(255 * Math.min(1, 0.5 + 0.4 * tv) * edge);
        }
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
