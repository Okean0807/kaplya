import * as THREE from "three";
import { buildEukaryote } from "./eukaryote.ts";
import { LiveParts } from "./live.ts";
import { partsIn, pickZone } from "./parts.ts";
import type { PartId } from "../../ui/xray-parts.ts";
import { Workshop } from "./paint.ts";
import { planKey, type CellPlan } from "./plan.ts";
import { buildProkaryote } from "./prokaryote.ts";
import type { Visual } from "./visual.ts";

const BEHIND_SCALE = 0.4;
const BEHIND_EVERY = 4;
const SHADOW_EVERY = 6;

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
    const key = planKey(plan);
    if (key === this.built) return;
    if (this.shop) {
      this.scene.remove(this.shop.group);
      this.shop.dispose();
    }
    this.built = key;
    this.shop = new Workshop();
    const at = plan.domain === "prokaryote" ? buildProkaryote(this.shop, plan) : buildEukaryote(this.shop, plan);
    this.live = new LiveParts(this.shop, at, plan.seed);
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
    return pickZone(this.shop.zones, c.ray.origin, c.ray.direction.normalize(), slack);
  }

  /** State of the cell to show from now on. */
  setVisual(v: Visual) {
    this.visual = v;
  }

  /** Forget the smoothed turn, so that the next cell does not spin into place. */
  reset() {
    this.yaw = null;
    this.shown = 0;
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
    shop.group.scale.setScalar(0.55 + 0.45 * ease);
    if (this.visual && !dead) this.live?.update(this.visual, paused ? 0 : dt, dt, this.still);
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
