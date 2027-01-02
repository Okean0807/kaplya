import { MAX_CRYSTALS, MAX_OIL } from "../sim/world/lake.ts";
import { OIL_TONE } from "../ui/water-colors.ts";
import * as THREE from "three";
import { UM_PER_WORLD } from "../sim/physics/units.ts";
import type { World } from "../sim/world.ts";
import { MAX_BUBBLES } from "../sim/world/toys.ts";
import { dropFx, KIN_TONE, MARK_SPRITES, MARK_TONE, MAX_EMOTES, MAX_KIN, MAX_MARKS, MAX_SPRITES, type Ambience, type FxShape, type Rgb } from "../ui/drop-fx.ts";
import { FX_SHAPES, paintFx } from "../ui/fx-paint.ts";
import { lifeFlows, MAX_FLOW_SPRITES, type PutFlow } from "../ui/life-flows.ts";
import { placeParticle, type OrgFrame } from "./data.ts";
import { capHeightAt } from "./dose-preview.ts";
import type { DropletMesh } from "./droplet.ts";
import { SCENE_PER_UM, worldToScene } from "./units.ts";

const CELL_PX = 128;
const COLS = 4;
const ROWS = Math.ceil(FX_SHAPES.length / COLS);
/** Soft discs that stand one over another as a shaft of light. */
const SHAFT = 12;
const CAPACITY = MAX_SPRITES + MAX_EMOTES + MAX_BUBBLES + MAX_OIL * 2 + SHAFT + MAX_FLOW_SPRITES + MAX_MARKS * MARK_SPRITES + MAX_KIN;
const WORLD_TO_SCENE = UM_PER_WORLD * SCENE_PER_UM;
/** Lie on the water; the others turn to the camera. */
const FLAT: ReadonlySet<FxShape> = new Set(["ring", "swirl", "crystal", "bolt", "fibrin", "hypha"]);
/** Lie between two cells, so their direction counts. */
const JOINED: ReadonlySet<FxShape> = new Set(["fibrin", "hypha"]);
const WHITE: Rgb = [255, 255, 255];

function atlasTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = CELL_PX * COLS;
  c.height = CELL_PX * ROWS;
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

/** Soft halo around the foot of the drop: amber in the heat, icy in the frost. */
function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  // the edge of the drop stands at 1 / 1.4 of the half side
  const grad = g.createRadialGradient(128, 128, 78, 128, 128, 124);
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

const CUBE = new THREE.Object3D();

/** Cubes whose faces have tones of their own, so that they read as crystals without a lamp. */
function saltCubes(): THREE.InstancedMesh {
  const g = new THREE.BoxGeometry(1, 1, 1);
  // the faces of a box in order: +x, -x, +y, -y, +z, -z
  const shade = [0.72, 0.55, 1, 0.4, 0.86, 0.64];
  const colors = new Float32Array(24 * 3);
  for (let v = 0; v < 24; v++) colors.set([shade[v >> 2]! * 0.86, shade[v >> 2]! * 0.95, shade[v >> 2]!], v * 3);
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.94, toneMapped: false }), MAX_CRYSTALS);
  mesh.frustumCulled = false;
  // over the water and its washes: a crystal must be seen through the pink brine
  mesh.renderOrder = 10;
  mesh.count = 0;
  mesh.visible = false;
  return mesh;
}

/**
 * The sprites of `DropFx` in the 3D view: one instanced mesh, so one draw call, and one more for the halo.
 * Both are hidden while there is nothing to show, so a quiet drop costs nothing.
 */
export class DropFxLayer {
  readonly group = new THREE.Group();
  private atlas = atlasTexture();
  /** The salt crystals: little cubes of 12 triangles each. */
  private salt = saltCubes();
  private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private sprites: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private place = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private tone = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private look = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
  private count = 0;
  private p = { x: 0, y: 0, z: 0 };
  /** The cell whose flows are being put. */
  private at = { x: 0, y: 0, z: 0, r: 1, top: 1 };
  private readonly putFlow: PutFlow = (shape, dx, dy, up, size, tone, alpha) => {
    const { x, y, z, r, top } = this.at;
    this.put(shape, x + dx * r, Math.min(top, y + up * r), z + dy * r, size * r, tone, alpha, 0);
  };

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
          vUv = (vec2(col, row) + vec2(position.x + 0.5, 0.5 - position.y)) / vec2(${COLS}.0, ${ROWS}.0);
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
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: haloTexture(), transparent: true, depthWrite: false, toneMapped: false }));
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.y = 0.012;
    this.halo.renderOrder = 6;
    this.group.add(this.halo, this.salt, this.sprites);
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

  /** Flows of life around the cells of the frame. `clock` stands while the drop stands. */
  private flows(orgs: OrgFrame, droplet: DropletMesh, world: World, now: number, clock: number, camera: { x: number; y: number; z: number }, unitsAtOne: number) {
    lifeFlows.frame(world, now);
    if (!lifeFlows.on || world.blood) return;
    for (let i = 0; i < orgs.count; i++) {
      const at = this.at;
      at.x = orgs.x[i]!;
      at.y = orgs.y[i]!;
      at.z = orgs.z[i]!;
      at.r = orgs.radius[i]!;
      const unit = (Math.hypot(camera.x - at.x, camera.y - at.y, camera.z - at.z) * unitsAtOne) / at.r;
      // a cell of 11 pixels begins to show its flows, one of 18 shows all of them
      const detail = Math.min(1, Math.max(0, (1 / unit - 11) / 7));
      at.top = Math.max(at.y, capHeightAt(droplet.cap, at.x / SCENE_PER_UM, at.z / SCENE_PER_UM) * SCENE_PER_UM) + at.r * 2;
      lifeFlows.paint(orgs.id[i]!, detail, unit, clock, this.putFlow);
    }
  }

  /** `unitsPerPixel` at the middle of the drop keeps the signs readable at any distance. */
  update(orgs: OrgFrame, droplet: DropletMesh, amb: Ambience, now: number, unitsPerPixel: number, world: World, eye?: { at: { x: number; y: number; z: number }; unitsAtOne: number; clock: number }) {
    this.count = 0;
    if (eye) this.flows(orgs, droplet, world, now, eye.clock, eye.at, eye.unitsAtOne);
    for (const b of world.bubbles ?? []) {
      const p = worldToScene(b.x, b.y, 0, this.p);
      const r = b.r * WORLD_TO_SCENE;
      const top = capHeightAt(droplet.cap, p.x / SCENE_PER_UM, p.z / SCENE_PER_UM) * SCENE_PER_UM;
      this.put("air", p.x, Math.max(r, top * 0.5), p.z, r * 2.13, [178, 236, 255], 1, 0);
    }
    // the crystals lie on the glass, the film floats on top of the water
    let cubes = 0;
    for (const k of world.crystals ?? []) {
      if (cubes >= MAX_CRYSTALS) break;
      const p = worldToScene(k.x, k.y, 0, this.p);
      const edge = Math.max(5, k.r) * WORLD_TO_SCENE * 1.6;
      CUBE.position.set(p.x, edge / 2, p.z);
      CUBE.rotation.set(0, 0.6 + cubes, 0);
      CUBE.scale.setScalar(edge);
      CUBE.updateMatrix();
      this.salt.setMatrixAt(cubes++, CUBE.matrix);
    }
    this.salt.count = cubes;
    this.salt.visible = cubes > 0;
    if (cubes) this.salt.instanceMatrix.needsUpdate = true;
    for (const s of world.oil ?? []) {
      const p = worldToScene(s.x, s.y, 0, this.p);
      const top = Math.max(0.03, capHeightAt(droplet.cap, p.x / SCENE_PER_UM, p.z / SCENE_PER_UM) * SCENE_PER_UM);
      this.put("cloud", p.x, top, p.z, s.r * 2.2 * WORLD_TO_SCENE, OIL_TONE, 0.55, 0);
      this.put("hoop", p.x, top, p.z, s.r * 2 * WORLD_TO_SCENE, [255, 232, 150], 0.9, 0);
    }
    const radius = (droplet.cap.a * SCENE_PER_UM) / WORLD_TO_SCENE;
    for (const s of dropFx.sprites(amb, now, radius, world)) {
      if (s.flat) continue;
      if (s.thing) {
        const p = placeParticle(droplet.cap, "phage", s.x, s.y, this.p);
        this.put(s.shape, p.x, p.y, p.z, s.size * WORLD_TO_SCENE, s.tone, s.alpha, s.turn);
        continue;
      }
      const p = worldToScene(s.x, s.y, 0, this.p);
      const top = s.rim === null ? capHeightAt(droplet.cap, p.x / SCENE_PER_UM, p.z / SCENE_PER_UM) * SCENE_PER_UM : 0.02;
      const height = s.zUm !== undefined ? Math.max(0.03, Math.min(top, s.zUm * SCENE_PER_UM)) : s.lift !== undefined ? Math.max(0.03, top * s.lift) : FLAT.has(s.shape) ? top : top * 0.75;
      this.put(s.shape, p.x, height, p.z, s.size * WORLD_TO_SCENE, s.tone, s.alpha, JOINED.has(s.shape) ? -s.turn : s.turn);
    }
    const shaft = dropFx.shaft(now);
    if (shaft) {
      const p = worldToScene(shaft.x, shaft.y, 0, this.p);
      const top = Math.max(0.4, capHeightAt(droplet.cap, p.x / SCENE_PER_UM, p.z / SCENE_PER_UM) * SCENE_PER_UM);
      for (let i = 0; i < SHAFT; i++) {
        const u = i / (SHAFT - 1);
        this.put("cloud", p.x, top * 2.1 * u, p.z, shaft.wide * WORLD_TO_SCENE * (1.5 - 0.5 * u), shaft.tone, shaft.alpha * 0.6 * (1 - 0.8 * u), 0);
      }
    }
    // the favourites are three more sprites of the same mesh and their descendants one each, so they add no draw call of their own
    if (dropFx.marks.size + dropFx.kin.size > 0) {
      const breath = dropFx.reduced ? 0 : Math.sin((eye?.clock ?? 0) * 0.0025);
      for (let i = 0; i < orgs.count; i++) {
        const mark = dropFx.marks.has(orgs.id[i]!);
        if (!mark && !dropFx.kin.has(orgs.id[i]!)) continue;
        const [x, y, z, r] = [orgs.x[i]!, orgs.y[i]!, orgs.z[i]!, orgs.radius[i]!];
        if (!mark) {
          this.put("hoop", x, y, z, Math.max(21 * unitsPerPixel, r * 2.9), KIN_TONE, 0.95, 0);
          continue;
        }
        const ring = Math.max(22 * unitsPerPixel, r * (3.1 + 0.1 * breath));
        const star = Math.min(26 * unitsPerPixel, Math.max(15 * unitsPerPixel, r * 0.9));
        // close up the body itself is what one looks at, so the glow steps back
        const near = Math.min(1, (70 * unitsPerPixel) / ring);
        this.put("cloud", x, y, z, Math.max(30 * unitsPerPixel, r * (4.4 + 0.15 * breath)), MARK_TONE, 0.4 * near, 0);
        this.put("ring", x, y, z, ring, MARK_TONE, 0.55 + 0.4 * near, 0);
        // on the ring, on its far side: from above that is the top of the screen, and from the side it stands over the body
        this.put("star", x, y + r * 0.6, z - ring * 0.5, star, MARK_TONE, 1, 0);
      }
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
    const glow = Math.max(amb.warm, amb.frost);
    this.halo.visible = glow > 0.02;
    if (this.halo.visible) {
      this.halo.material.color.set(amb.warm >= amb.frost ? 0xff9a3c : 0x9fdcff);
      this.halo.material.opacity = glow * 0.85;
      this.halo.scale.setScalar(droplet.cap.a * SCENE_PER_UM * 2 * 1.4);
    }
    this.group.visible = this.sprites.visible || this.halo.visible || this.salt.visible;
  }

  dispose() {
    this.atlas.dispose();
    this.salt.geometry.dispose();
    (this.salt.material as THREE.Material).dispose();
    this.sprites.geometry.dispose();
    this.sprites.material.dispose();
    this.halo.geometry.dispose();
    this.halo.material.map?.dispose();
    this.halo.material.dispose();
  }
}
