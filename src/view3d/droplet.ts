import * as THREE from "three";
import { capOf, capProfile, SCENE_PER_UM, type Cap } from "./units.ts";
import type { DropletGeometry } from "../sim/physics/droplet.ts";

/**
 * Water drop: a spherical cap built from the model's geometry (radius of the sphere, height, footprint),
 * rebuilt when evaporation or a top-up changes them. Plus the glass slide it sits on.
 */
export class DropletMesh {
  readonly group = new THREE.Group();
  readonly shell: THREE.Mesh;
  readonly rim: THREE.LineLoop;
  readonly slide: THREE.Mesh;
  cap: Cap;
  private key = "";
  private segments = 64;

  constructor(geometry: DropletGeometry) {
    const water = new THREE.MeshPhysicalMaterial({
      color: 0x9fe3ff,
      roughness: 0.08,
      metalness: 0,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    });
    this.shell = new THREE.Mesh(new THREE.BufferGeometry(), water);
    this.shell.renderOrder = 5;
    this.rim = new THREE.LineLoop(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.55 }),
    );
    // Glass slide: 40 mm scale is irrelevant; it is just a large pale plate under the drop.
    this.slide = new THREE.Mesh(
      new THREE.BoxGeometry(26, 0.3, 26),
      new THREE.MeshStandardMaterial({ color: 0x1b3a4a, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.55 }),
    );
    this.slide.position.y = -0.15;
    this.slide.receiveShadow = true;
    this.group.add(this.slide, this.shell, this.rim);
    this.cap = capOf(geometry);
    this.update(geometry, true);
  }

  setSegments(n: number) {
    if (n !== this.segments) {
      this.segments = n;
      this.key = "";
    }
  }

  /** Rebuild the surface when the cap changed enough to see (0.1 µm). */
  update(geometry: DropletGeometry, force = false) {
    const cap = capOf(geometry);
    const key = `${Math.round(cap.R * 10)}|${Math.round(cap.h * 10)}|${Math.round(cap.a * 10)}|${this.segments}`;
    this.cap = cap;
    if (!force && key === this.key) return;
    this.key = key;
    const profile = capProfile(cap, this.segments);
    const pts = profile.map((p) => new THREE.Vector2(p.r * SCENE_PER_UM, p.y * SCENE_PER_UM));
    const lathe = new THREE.LatheGeometry(pts, this.segments * 2);
    this.shell.geometry.dispose();
    this.shell.geometry = lathe;
    const ring: number[] = [];
    const a = cap.a * SCENE_PER_UM;
    const n = this.segments * 2;
    for (let i = 0; i < n; i++) ring.push(Math.cos((i / n) * Math.PI * 2) * a, 0.002, Math.sin((i / n) * Math.PI * 2) * a);
    this.rim.geometry.dispose();
    this.rim.geometry = new THREE.BufferGeometry();
    this.rim.geometry.setAttribute("position", new THREE.Float32BufferAttribute(ring, 3));
  }

  dispose() {
    this.shell.geometry.dispose();
    (this.shell.material as THREE.Material).dispose();
    this.rim.geometry.dispose();
    (this.rim.material as THREE.Material).dispose();
    this.slide.geometry.dispose();
    (this.slide.material as THREE.Material).dispose();
  }
}
