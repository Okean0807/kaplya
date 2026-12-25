import * as THREE from "three";
import type { BloodLook } from "../../ui/blood-look.ts";
import { bloodVisual } from "./blood.ts";
import { buildCell } from "./cells.ts";
import type { BodyState } from "../../ui/xray-rest.ts";
import { wrapCyst } from "./cyst.ts";
import { LiveParts } from "./live.ts";
import { partsIn, pickZone } from "./parts.ts";
import type { PartId } from "../../ui/xray-parts.ts";
import { Workshop } from "./paint.ts";
import { isWalled, zonesNow } from "./symptoms.ts";
import { planKey, type CellPlan } from "./plan.ts";
import { buildThing } from "./thing.ts";
import type { ThingParts, ThingPlan, ThingVisual } from "./thing-plan.ts";
import type { Visual } from "./visual.ts";

const BEHIND_SCALE = 0.4;
const BEHIND_EVERY = 4;
const SHADOW_EVERY = 6;
/** Strokes of the water pump in a second. Salty water draws the water out of the cell, so there is less to pump. */
export const pumpRate = (salt: number) => 0.4 - 0.33 * salt;
const STING_SECONDS = 5;
/** Moment of the sting that says most in one still picture. */
const STILL_STING = 0.7;

export type XrayPose = { x: number; y: number; z: number; yaw: number; radius: number };

/**
 * The opened cell. It is drawn over the finished frame of the drop in its own scene, where the cell always has size 1:
 * the camera is moved instead. So neighbours never cover it, its light does not depend on the weather, and the drop
 * keeps living behind a dark veil.
 */
export class XrayLayer {
  readonly camera = new THREE.PerspectiveCamera();
  private readonly scene = new THREE.Scene();
  /** Drawn first, on its own: a transparent veil in the main scene would cover the solid parts. */
  private readonly back = new THREE.Scene();
  private readonly lights = new THREE.Group();
  private readonly key = new THREE.DirectionalLight(0xfff4e2, 2.6);
  private readonly veil: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private shop: Workshop | null = null;
  private live: LiveParts | null = null;
  private visual: Visual | null = null;
  private body: BodyState | null = null;
  private opening: ((open: number) => void) | null = null;
  private opened = 0;
  private pump: ((phase: number) => void) | null = null;
  private strokes = 0;
  private mates: ((count: number) => void) | null = null;
  private bloodParts: ((look: BloodLook) => void) | null = null;
  private blood: BloodLook | null = null;
  private thing: ThingParts | null = null;
  private look: ThingVisual | null = null;
  /** The drawn sting of a virus: null, or its progress 0..1. */
  private sting: number | null = null;
  private clock = 0;
  private built = "";
  private yaw: number | null = null;
  private shown = 0;
  /** Small picture of the drop behind the cell, renewed every few frames: under the veil the eye does not see the difference. */
  private readonly behind = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  private count = 0;
  /** Part on show; the others are dimmed. */
  part: PartId | null = null;
  private readonly still: boolean;
  private readonly raycaster = new THREE.Raycaster();
  private readonly inverse = new THREE.Matrix4();

  constructor(reducedMotion: boolean) {
    this.still = reducedMotion;
    this.veil = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: { uAlpha: { value: 0 }, uFull: { value: 0 }, uBehind: { value: null } },
        vertexShader: "varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: `varying vec2 vP; uniform float uAlpha; uniform float uFull; uniform sampler2D uBehind;
          void main() {
            float r = min(1.0, length(vP) * 0.8);
            vec3 veil = mix(vec3(0.035, 0.11, 0.15), vec3(0.01, 0.035, 0.055), r);
            float a = uAlpha * mix(0.86, 0.72, r);
            gl_FragColor = vec4(texture2D(uBehind, vP * 0.5 + 0.5).rgb, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            gl_FragColor = uFull > 0.5 ? vec4(mix(gl_FragColor.rgb, veil, a), 1.0) : vec4(veil, a);
          }`,
      }),
    );
    this.veil.frustumCulled = false;
    this.veil.material.uniforms.uBehind!.value = this.behind.texture;
    this.key.shadow.autoUpdate = false;
    const cam = this.key.shadow.camera;
    cam.left = cam.bottom = -1.7;
    cam.right = cam.top = 1.7;
    cam.near = 0.5;
    cam.far = 9;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.012;
    this.key.shadow.radius = 5;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.position.set(-2.2, 3.4, 1.6);
    const rear = new THREE.DirectionalLight(0x7fd4ff, 0.9);
    rear.position.set(2.4, 1.2, -2.6);
    this.lights.add(this.key, this.key.target, rear, rear.target);
    this.back.add(this.veil);
    this.scene.add(this.lights, new THREE.HemisphereLight(0xd5f2ff, 0x17394a, 1.15));
  }

  setPlan(plan: CellPlan) {
    this.open(planKey(plan), (shop) => {
      this.thing = null;
      const at = buildCell(shop, plan);
      this.live = new LiveParts(shop, at, plan.seed);
      this.pump = at.pump ?? null;
      this.mates = at.mates ?? null;
      this.bloodParts = at.blood ?? null;
      this.opened = 0;
      this.opening = plan.cyst ? wrapCyst(shop, plan) : null;
    });
  }

  setThing(plan: ThingPlan, look: ThingVisual) {
    this.look = look;
    this.open(JSON.stringify(plan), (shop) => {
      this.live = null;
      this.thing = buildThing(shop, plan);
    });
  }

  /** Play the sting; it is an illustration, the model has no such stage. */
  inject() {
    this.sting ??= this.still ? STILL_STING : 0;
  }

  private open(key: string, build: (shop: Workshop) => void) {
    if (key === this.built) return;
    if (this.shop) {
      this.scene.remove(this.shop.group);
      this.shop.dispose();
    }
    this.built = key;
    this.shop = new Workshop();
    build(this.shop);
    this.shop.walled = isWalled(this.shop.zones);
    this.scene.add(this.shop.group);
  }

  /**
   * Draws the drop for the background; false while the cell is still opening and the drop must be drawn as usual.
   * The full picture under the veil would cost more than the cell itself.
   */
  drawBehind(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): boolean {
    if (this.shown < 1 || !this.shop) return false;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(BEHIND_SCALE).round();
    const fresh = size.x !== this.behind.width || size.y !== this.behind.height || this.veil.material.uniforms.uFull!.value === 0;
    if (fresh) this.behind.setSize(Math.max(1, size.x), Math.max(1, size.y));
    if (fresh || this.count % BEHIND_EVERY === 0) {
      renderer.setRenderTarget(this.behind);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
    }
    this.veil.material.uniforms.uFull!.value = 1;
    return true;
  }

  parts(): PartId[] {
    return this.shop ? partsIn(this.shop.zones) : [];
  }

  /** Part under a point of the screen; `touch` is the half-width of a finger, share of the screen height. */
  pick(ndc: THREE.Vector2, touch: number): PartId | null {
    if (!this.shop) return null;
    const c = this.raycaster;
    c.setFromCamera(ndc, this.camera);
    this.shop.group.updateMatrixWorld();
    const slack = touch * 2 * c.ray.origin.length() * Math.tan((this.camera.fov * Math.PI) / 360);
    c.ray.applyMatrix4(this.inverse.copy(this.shop.group.matrixWorld).invert());
    return pickZone(zonesNow(this.shop.zones, this.shop.uniforms.signs), c.ray.origin, c.ray.direction.normalize(), slack);
  }

  /** State of the cell to show from now on. */
  setVisual(v: Visual, body: BodyState, blood: BloodLook | null = null) {
    this.blood = blood;
    this.visual = blood ? bloodVisual(v, blood) : v;
    this.body = body;
  }

  /** Forget the smoothed turn, so that the next cell does not spin into place. */
  reset() {
    this.yaw = null;
    this.shown = 0;
    this.sting = null;
    this.clock = 0;
    this.veil.material.uniforms.uFull!.value = 0;
  }

  render(renderer: THREE.WebGLRenderer, view: THREE.PerspectiveCamera, pose: XrayPose, dt: number, dead: boolean, paused: boolean) {
    const shop = this.shop;
    if (!shop) return;
    this.shown = this.still ? 1 : Math.min(1, this.shown + dt * 2.2);
    const ease = 1 - Math.pow(1 - this.shown, 3);
    if (this.yaw == null || this.still) this.yaw = pose.yaw;
    const turn = Math.atan2(Math.sin(pose.yaw - this.yaw), Math.cos(pose.yaw - this.yaw));
    this.yaw += turn * Math.min(1, dt * 1.6);
    shop.group.rotation.y = this.yaw;
    shop.uniforms.uYaw.value = this.yaw;
    shop.group.scale.setScalar(0.55 + 0.45 * ease);
    if (this.visual && !dead) this.live?.update(this.visual, paused ? 0 : dt, dt, this.still);
    if (this.body && !dead) this.mates?.(this.body.mates);
    if (this.blood && !dead) this.bloodParts?.(this.blood);
    if (this.pump && this.body && this.visual && !dead) {
      if (!this.still && !paused) this.strokes += dt * this.visual.pace * pumpRate(this.body.osmotic);
      this.pump(this.still ? 0.4 : this.strokes);
    }
    if (this.opening && this.body && !dead) {
      const want = this.body.waking;
      this.opened = this.still ? want : this.opened + (want - this.opened) * (1 - Math.exp(-dt * 5));
      this.opening(this.opened);
    }
    if (this.thing) {
      if (!this.still && !paused && !dead) this.clock += dt;
      if (this.look) this.thing.follow?.(this.look);
      this.thing.turn?.(this.clock);
      if (this.sting != null) {
        if (!this.still) this.sting = Math.min(1, this.sting + dt / STING_SECONDS);
        this.thing.inject?.(this.sting);
      }
    }
    const fade = shop.uniforms.uFade;
    fade.value = dead ? Math.min(1, fade.value + dt * 0.9) : 0;
    shop.focus(this.part, this.still ? 1 : 1 - Math.exp(-dt * 9));
    if (!this.still) shop.uniforms.uPulse.value += dt;
    this.veil.material.uniforms.uAlpha!.value = ease;

    this.camera.copy(view, false);
    this.camera.position.set(view.position.x - pose.x, view.position.y - pose.y, view.position.z - pose.z).divideScalar(Math.max(1e-4, pose.radius));
    this.camera.near = 0.05;
    this.camera.far = 400;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    // the light comes from the viewer's upper left at any turn of the camera
    this.lights.rotation.y = Math.atan2(this.camera.position.x, this.camera.position.z);
    this.key.castShadow = renderer.shadowMap.enabled;
    if (this.count++ % SHADOW_EVERY === 0) this.key.shadow.needsUpdate = true;

    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.clearDepth();
    renderer.render(this.back, this.camera);
    renderer.render(this.scene, this.camera);
    renderer.autoClear = auto;
  }

  dispose() {
    this.shop?.dispose();
    this.behind.dispose();
    this.veil.geometry.dispose();
    this.veil.material.dispose();
    this.key.dispose();
  }
}
