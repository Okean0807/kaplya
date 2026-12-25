import * as THREE from "three";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import { dropFx, MAX_EMOTES, MAX_SPRITES, type Ambience, type FxShape, type Rgb } from "../ui/drop-fx.ts";
import { FX_SHAPES, paintFx } from "../ui/fx-paint.ts";
import type { OrgFrame } from "./data.ts";
import { capHeightAt } from "./dose-preview.ts";
import type { DropletMesh } from "./droplet.ts";
import { SCENE_PER_UM, worldToScene } from "./units.ts";

const CELL_PX = 128;
const COLS = 4;
const CAPACITY = MAX_SPRITES + MAX_EMOTES;
const WORLD_TO_SCENE = UM_PER_WORLD * SCENE_PER_UM;
/** Lie on the water; the others turn to the camera. */
const FLAT: ReadonlySet<FxShape> = new Set(["ring", "swirl", "crystal"]);
const WHITE: Rgb = [255, 255, 255];

function atlasTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = CELL_PX * COLS;
  const g = c.getContext("2d")!;
  FX_SHAPES.forEach((shape, i) => {
    g.save();
    g.translate(((i % COLS) + 0.5) * CELL_PX, (Math.floor(i / COLS) + 0.5) * CELL_PX);
    g.scale(CELL_PX * 0.94, CELL_PX * 0.94);
    paintFx(g, shape, WHITE);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  return t;
}

/** Soft halo around the foot of the drop: amber in the heat, icy in the frost. `full`: a disc of tinted plasma under the cells. */
function haloTexture(full: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  // the edge of the drop stands at 1 / 1.4 of the half side
  const grad = g.createRadialGradient(128, 128, full ? 0 : 78, 128, 128, full ? 91 : 124);
  if (full) {
    grad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    grad.addColorStop(0.9, "rgba(255, 255, 255, 0.5)");
    grad.addColorStop(1, "rgba(255, 255, 255, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    const disc = new THREE.CanvasTexture(c);
    disc.colorSpace = THREE.SRGBColorSpace;
    return disc;
  }
  grad.addColorStop(0, "rgba(255, 255, 255, 0)");
  grad.addColorStop(0.28, "rgba(255, 255, 255, 0.95)");
  grad.addColorStop(0.4, "rgba(255, 255, 255, 0.35)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The sprites of `DropFx` in the 3D view: one instanced mesh, so one draw call, and one more for the halo.
 * Both are hidden while there is nothing to show, so a quiet drop costs nothing.
 */
export class DropFxLayer {
  readonly group = new THREE.Group();
  private atlas = atlasTexture();
  private edge = haloTexture(false);
  private plasma = haloTexture(true);
  private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private sprites: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private place = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private tone = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private look = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
  private count = 0;
  private p = { x: 0, y: 0, z: 0 };

  constructor() {
    const quad = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute("position", quad.getAttribute("position"));
    for (const a of [this.place, this.tone, this.look]) a.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("aPlace", this.place);
    geometry.setAttribute("aTone", this.tone);
    geometry.setAttribute("aLook", this.look);
    const material = new THREE.ShaderMaterial({
      uniforms: { uAtlas: { value: this.atlas } },
      vertexShader: /* glsl */ `
        attribute vec4 aPlace;
        attribute vec4 aTone;
        attribute vec3 aLook;
        varying vec2 vUv;
        varying vec4 vTone;
        void main() {
          float c = cos(aLook.y), s = sin(aLook.y);
          vec2 q = mat2(c, s, -s, c) * position.xy * aPlace.w;
          vec4 mv = aLook.z > 0.5
            ? modelViewMatrix * vec4(aPlace.x + q.x, aPlace.y, aPlace.z - q.y, 1.0)
            : modelViewMatrix * vec4(aPlace.xyz, 1.0) + vec4(q, 0.0, 0.0);
          gl_Position = projectionMatrix * mv;
          float col = mod(aLook.x, ${COLS}.0);
          float row = floor(aLook.x / ${COLS}.0);
          vUv = (vec2(col, row) + vec2(position.x + 0.5, 0.5 - position.y)) / ${COLS}.0;
          vTone = aTone;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uAtlas;
        varying vec2 vUv;
        varying vec4 vTone;
        void main() {
          vec4 t = texture2D(uAtlas, vUv);
          gl_FragColor = vec4(t.rgb * vTone.rgb, t.a * vTone.a);
          if (gl_FragColor.a < 0.004) discard;
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.sprites = new THREE.Mesh(geometry, material);
    this.sprites.frustumCulled = false;
    this.sprites.renderOrder = 9;
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.edge, transparent: true, depthWrite: false, toneMapped: false }));
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.012;
    this.halo.renderOrder = 6;
    this.group.add(this.halo, this.sprites);
    this.group.visible = false;
  }

  private put(shape: FxShape, x: number, y: number, z: number, size: number, tone: Rgb, alpha: number, turn: number) {
    if (this.count >= CAPACITY || alpha <= 0) return;
    const i = this.count++;
    this.place.setXYZW(i, x, y, z, size);
    // tones are screen colours; the shader works in linear light
    const lin = (v: number) => (v / 255) ** 2.2;
    this.tone.setXYZW(i, lin(tone[0]), lin(tone[1]), lin(tone[2]), alpha);
    this.look.setXYZ(i, FX_SHAPES.indexOf(shape), turn, FLAT.has(shape) ? 1 : 0);
  }

  /** `unitsPerPixel` at the middle of the drop keeps the signs readable at any distance. */
  update(orgs: OrgFrame, droplet: DropletMesh, amb: Ambience, now: number, unitsPerPixel: number) {
    this.count = 0;
    const radius = (droplet.cap.a * SCENE_PER_UM) / WORLD_TO_SCENE;
    for (const s of dropFx.sprites(amb, now, radius)) {
      const p = worldToScene(s.x, s.y, 0, this.p);
      const top = s.rim === null ? capHeightAt(droplet.cap, p.x / SCENE_PER_UM, p.z / SCENE_PER_UM) * SCENE_PER_UM : 0.02;
      this.put(s.shape, p.x, FLAT.has(s.shape) ? top : top * 0.75, p.z, s.size * WORLD_TO_SCENE, s.tone, s.alpha, s.turn);
    }
    const emotes = dropFx.shownEmotes(now);
    for (const e of emotes) {
      for (let i = 0; i < orgs.count; i++) {
        if (orgs.id[i] !== e.cell) continue;
        const r = orgs.radius[i]!;
        const size = Math.max(26 * unitsPerPixel, r * 1.4) * e.pop;
        this.put(e.kind, orgs.x[i]!, orgs.y[i]! + r + size * (0.45 + e.rise * 0.5), orgs.z[i]!, size, WHITE, e.alpha, 0);
        break;
      }
    }
    this.sprites.visible = this.count > 0;
    this.sprites.geometry.instanceCount = this.count;
    if (this.count > 0) this.place.needsUpdate = this.tone.needsUpdate = this.look.needsUpdate = true;
    const glow = amb.blood ? 0.9 : Math.max(amb.warm, amb.frost);
    this.halo.visible = glow > 0.02;
    if (this.halo.visible) {
      // the plasma lies under the cells, the glow of the weather over them
      this.halo.renderOrder = amb.blood ? -1 : 6;
      this.halo.material.map = amb.blood ? this.plasma : this.edge;
      this.halo.material.color.set(amb.blood ? 0x8a3346 : amb.warm >= amb.frost ? 0xff9a3c : 0x9fdcff);
      this.halo.material.opacity = glow * 0.85;
      this.halo.scale.setScalar(droplet.cap.a * SCENE_PER_UM * 2 * 1.4);
    }
    this.group.visible = this.sprites.visible || this.halo.visible;
  }

  dispose() {
    this.atlas.dispose();
    this.sprites.geometry.dispose();
    this.sprites.material.dispose();
    this.halo.geometry.dispose();
    this.edge.dispose();
    this.plasma.dispose();
    this.halo.material.dispose();
  }
}
