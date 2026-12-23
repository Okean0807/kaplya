import * as THREE from "three";
import type { DropletMesh } from "./droplet.ts";
import { SCENE_PER_UM, worldToScene } from "./units.ts";

/** Dosing zone under the cursor. `radiusUm` is the reach of a point dose. */
export type DosePreview3D = { mode: "spread" | "uniform" | "surface"; tone: string; radiusUm: number };

/** Height of the free surface above a point of the footprint, µm; 0 outside. */
export function capHeightAt(cap: { R: number; c: number; a: number }, dx: number, dz: number): number {
  const d2 = dx * dx + dz * dz;
  return d2 >= cap.a * cap.a ? 0 : Math.max(0, cap.c + Math.sqrt(Math.max(0, cap.R * cap.R - d2)));
}

/**
 * Translucent cloud in the colour of the reagent: a ball for a point dose, the whole cap for a uniform dose,
 * a film on the free surface for a surface dose. Draws only; reads the shape of the drop.
 */
export class DosePreviewLayer {
  readonly group = new THREE.Group();
  private ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private skin: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  private droplet: DropletMesh;

  constructor(droplet: DropletMesh) {
    this.droplet = droplet;
    const material = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.3, toneMapped: false });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), material());
    this.skin = new THREE.Mesh(droplet.shell.geometry, material());
    this.skin.material.side = THREE.DoubleSide;
    this.ball.renderOrder = 7;
    this.skin.renderOrder = 7;
    this.group.visible = false;
    this.group.add(this.ball, this.skin);
  }

  update(preview: DosePreview3D | null, at: { x: number; y: number } | null, seconds: number) {
    const p = preview && at ? worldToScene(at.x, at.y, 0) : null;
    const top = p ? capHeightAt(this.droplet.cap, p.x / SCENE_PER_UM, p.z / SCENE_PER_UM) : 0;
    this.group.visible = preview != null && p != null && top > 0;
    if (!this.group.visible || !preview || !p) return;
    const pulse = 0.5 + 0.5 * Math.sin(seconds * 3);
    const point = preview.mode === "spread";
    this.ball.visible = point;
    this.skin.visible = !point;
    if (point) {
      const r = preview.radiusUm * SCENE_PER_UM;
      this.ball.material.color.set(preview.tone);
      this.ball.material.opacity = 0.26 + 0.1 * pulse;
      this.ball.scale.set(r, Math.min(r, top * 0.5 * SCENE_PER_UM), r);
      this.ball.position.set(p.x, top * 0.8 * SCENE_PER_UM, p.z);
      return;
    }
    // the shell swaps its geometry when the drop changes shape
    this.skin.geometry = this.droplet.shell.geometry;
    this.skin.material.color.set(preview.tone);
    this.skin.material.wireframe = preview.mode === "surface";
    this.skin.material.opacity = (preview.mode === "surface" ? 0.3 : 0.16) + 0.08 * pulse;
  }

  dispose() {
    this.ball.geometry.dispose();
    this.ball.material.dispose();
    this.skin.material.dispose();
  }
}
