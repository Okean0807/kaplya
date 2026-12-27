import * as THREE from "three";
import type { SubstrateId } from "../sim/physics/surface.ts";
import { capOf, capProfile, SCENE_PER_UM, type Cap } from "./units.ts";
import type { DropletGeometry } from "../sim/physics/droplet.ts";
import type { MicroscopeMode } from "./microscope.ts";
import { bodyMaterial, createWaterUniforms, shellMaterial, Specks } from "./water.ts";
import { SLIDE_SPAN_3D, resolveSlideMaterial } from "./substrate-visuals.ts";

/**
 * Water drop: a spherical cap built from the model's geometry (radius of the sphere, height, footprint),
 * rebuilt when evaporation or a top-up changes them. Plus the slide/substrate plate it sits on.
 */
export class DropletMesh {
  readonly group = new THREE.Group();
  readonly shell: THREE.Mesh;
  readonly rim: THREE.LineLoop;
  readonly slide: THREE.Mesh;
  readonly specks = new Specks();
  /** The colour and the depth of the water lie behind the cells and do not wash them out. */
  readonly body: THREE.Mesh;
  /** Light, weather and shape of the water, shared by the body, the shell and the ground around the drop. */
  readonly water = createWaterUniforms();
  cap: Cap;
  private key = "";
  private substrateKey = "";
  private segments = 64;

  constructor(geometry: DropletGeometry) {
    this.shell = new THREE.Mesh(new THREE.BufferGeometry(), shellMaterial(this.water));
    this.shell.renderOrder = 5;
    this.body = new THREE.Mesh(this.shell.geometry, bodyMaterial(this.water));
    // over the ground (1), under the shadows (1.3) and the cells (1.5)
    this.body.renderOrder = 1.2;
    this.rim = new THREE.LineLoop(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.55 }),
    );
    this.slide = new THREE.Mesh(
      new THREE.BoxGeometry(SLIDE_SPAN_3D, 0.3, SLIDE_SPAN_3D),
      // clear glass writes no depth: the layers that lie right on it would lose half of their triangles to rounding
      new THREE.MeshStandardMaterial({ color: 0x1b3a4a, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.slide.position.y = -0.15;
    this.group.add(this.slide, this.body, this.shell, this.rim, this.specks.points);
    this.cap = capOf(geometry);
    this.setSubstrate("glass", "sky");
    this.update(geometry, true);
  }

  setSubstrate(id: SubstrateId, mode: MicroscopeMode = "sky") {
    const nextKey = `${id}|${mode}`;
    if (nextKey === this.substrateKey) return;
    this.substrateKey = nextKey;
    const spec = resolveSlideMaterial(id, mode);
    const slideMat = this.slide.material as THREE.MeshStandardMaterial;
    slideMat.color.setHex(spec.color);
    slideMat.roughness = spec.roughness;
    slideMat.metalness = spec.metalness;
    slideMat.opacity = spec.opacity;
    const rimMat = this.rim.material as THREE.LineBasicMaterial;
    rimMat.color.setHex(spec.rimColor);
    rimMat.opacity = spec.rimOpacity;
  }

  setPlasma(plasma: boolean) {
    this.water.uPlasma.value = this.specks.uniforms.uPlasma.value = plasma ? 1 : 0;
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
    // the shaders know the true sphere, so only the outline needs many sides
    const profile = capProfile(cap, Math.round(this.segments / 3));
    const pts = profile.map((p) => new THREE.Vector2(p.r * SCENE_PER_UM, p.y * SCENE_PER_UM));
    const lathe = new THREE.LatheGeometry(pts, this.segments * 2);
    this.shell.geometry.dispose();
    this.shell.geometry = this.body.geometry = lathe;
    this.water.uCy.value = cap.c * SCENE_PER_UM;
    this.water.uH.value = cap.h * SCENE_PER_UM;
    this.water.uA.value = cap.a * SCENE_PER_UM;
    this.specks.fill(cap.R * SCENE_PER_UM, cap.h * SCENE_PER_UM, cap.a * SCENE_PER_UM);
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
    (this.body.material as THREE.Material).dispose();
    this.water.uHaze.value.dispose();
    this.specks.dispose();
    this.rim.geometry.dispose();
    (this.rim.material as THREE.Material).dispose();
    this.slide.geometry.dispose();
    (this.slide.material as THREE.Material).dispose();
  }
}
