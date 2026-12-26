import * as THREE from "three";
import type { SubstrateId } from "../sim/physics/surface.ts";
import { capOf, capProfile, SCENE_PER_UM, type Cap } from "./units.ts";
import type { DropletGeometry } from "../sim/physics/droplet.ts";
import type { MicroscopeMode } from "./microscope.ts";
import { Specks, tintWater, waterMaterial } from "./water.ts";
import { SLIDE_SPAN_3D, resolveSlideMaterial } from "./substrate-visuals.ts";

/** A disc of radius 1, rosy in the middle and dark ruby at the edge. */
function plasmaBed(): THREE.Mesh {
  const g = new THREE.RingGeometry(0, 1, 64, 6);
  g.rotateX(-Math.PI / 2);
  const at = g.getAttribute("position");
  const colors = new Float32Array(at.count * 3);
  const c = new THREE.Color();
  const edge = new THREE.Color("#7d1230");
  for (let i = 0; i < at.count; i++) c.set("#e0607c").lerp(edge, Math.hypot(at.getX(i), at.getZ(i)) ** 1.3).toArray(colors, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const bed = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  bed.position.y = 0.03;
  // over the ground of the lens (1), under the cells (1.5); lifted, or it flickers with the glass
  bed.renderOrder = 1.2;
  bed.visible = false;
  return bed;
}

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
  /** Ruby light under the cells of a plasma drop: the colour lies behind them and does not wash them out. */
  readonly bed: THREE.Mesh;
  private readonly water: THREE.ShaderMaterial;
  cap: Cap;
  private key = "";
  private substrateKey = "";
  private segments = 64;

  constructor(geometry: DropletGeometry) {
    this.water = waterMaterial();
    this.shell = new THREE.Mesh(new THREE.BufferGeometry(), this.water);
    this.shell.renderOrder = 5;
    this.rim = new THREE.LineLoop(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0xbff6ff, transparent: true, opacity: 0.55 }),
    );
    this.slide = new THREE.Mesh(
      new THREE.BoxGeometry(SLIDE_SPAN_3D, 0.3, SLIDE_SPAN_3D),
      new THREE.MeshStandardMaterial({ color: 0x1b3a4a, roughness: 0.25, metalness: 0, transparent: true, opacity: 0.55 }),
    );
    this.slide.position.y = -0.15;
    this.slide.receiveShadow = true;
    this.bed = plasmaBed();
    this.group.add(this.slide, this.bed, this.shell, this.rim, this.specks.points);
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
    tintWater(this.water, plasma);
    this.bed.visible = plasma;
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
    this.water.uniforms.uCy!.value = cap.c * SCENE_PER_UM;
    this.bed.scale.set(cap.a * SCENE_PER_UM, 1, cap.a * SCENE_PER_UM);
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
    this.water.dispose();
    this.bed.geometry.dispose();
    (this.bed.material as THREE.Material).dispose();
    this.specks.dispose();
    this.rim.geometry.dispose();
    (this.rim.material as THREE.Material).dispose();
    this.slide.geometry.dispose();
    (this.slide.material as THREE.Material).dispose();
  }
}
