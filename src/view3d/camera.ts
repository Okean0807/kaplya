import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export type ViewPreset = "top" | "side" | "free";

/**
 * Orbit camera around the drop. Mouse: left rotates (only with the Watch tool), right pans, wheel zooms.
 * Touch: one finger rotates (Watch tool only), two fingers pinch-zoom and pan.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  preset: ViewPreset = "top";
  follow = false;
  private homeDistance = 14;
  private wanted: { x: number; y: number; z: number } | null = null;

  constructor(dom: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.02, 400);
    this.controls = new OrbitControls(this.camera, dom);
    const c = this.controls;
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.screenSpacePanning = true;
    c.minDistance = 0.45;
    c.maxDistance = 38;
    c.minPolarAngle = 0;
    c.maxPolarAngle = Math.PI * 0.62;
    c.zoomSpeed = 0.9;
    c.rotateSpeed = 0.8;
    c.target.set(0, 0.5, 0);
    this.setPreset("top", 14);
    this.setToolMode(true);
  }

  /** With the Watch tool one pointer drives the camera; with any other tool it belongs to the tool. */
  setToolMode(watch: boolean) {
    const c = this.controls;
    c.mouseButtons = watch
      ? { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }
      : { LEFT: null as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
    c.touches = {
      ONE: watch ? THREE.TOUCH.ROTATE : (null as unknown as THREE.TOUCH),
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
  }

  /** Top matches the 2D view (screen up = world up). Side looks along the substrate. */
  setPreset(preset: ViewPreset, distance?: number) {
    this.preset = preset;
    if (distance) this.homeDistance = distance;
    const d = distance ?? this.camera.position.distanceTo(this.controls.target);
    const target = this.controls.target;
    if (preset === "top") {
      target.set(0, 0.5, 0);
      const phi = 0.0001;
      this.camera.position.set(0, target.y + d * Math.cos(phi), d * Math.sin(phi));
    } else if (preset === "side") {
      target.set(0, 2.2, 0);
      const phi = Math.PI / 2 - 0.02;
      this.camera.position.set(0, target.y + d * Math.cos(phi), d * Math.sin(phi));
    }
    this.camera.up.set(0, 1, 0);
    this.controls.update();
  }

  home() {
    this.follow = false;
    this.setPreset(this.preset === "side" ? "side" : "top", this.homeDistance);
  }

  /** Zoom by a factor (>1 closer). */
  zoomBy(factor: number) {
    const target = this.controls.target;
    const offset = this.camera.position.clone().sub(target);
    const dist = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, offset.length() / factor));
    offset.setLength(dist);
    this.camera.position.copy(target).add(offset);
  }

  /** Where to look while following (scene coordinates), or null. */
  setFollowTarget(p: { x: number; y: number; z: number } | null) {
    this.wanted = p;
  }

  /** Fit the drop width to the viewport (top view). */
  fit(footprintScene: number, aspect: number) {
    const fov = (this.camera.fov * Math.PI) / 180;
    const need = (footprintScene * 1.25) / Math.tan(fov / 2) / Math.min(1, aspect);
    this.homeDistance = Math.max(4, need);
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  update() {
    if (this.follow && this.wanted) {
      const t = this.controls.target;
      const dx = (this.wanted.x - t.x) * 0.15;
      const dy = (this.wanted.y - t.y) * 0.15;
      const dz = (this.wanted.z - t.z) * 0.15;
      t.x += dx;
      t.y += dy;
      t.z += dz;
      this.camera.position.x += dx;
      this.camera.position.y += dy;
      this.camera.position.z += dz;
      if (this.camera.position.distanceTo(t) > 4.2) this.zoomBy(1.04);
    }
    this.controls.update();
  }

  dispose() {
    this.controls.dispose();
  }
}
