import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  damp,
  MAX_DISTANCE_3D,
  MICROSCOPE_DISTANCE_3D,
  MIN_DISTANCE_3D,
  presetPose3D,
  type CameraPreset3D,
} from "../ui/camera-math.ts";

/** Angle from the vertical at which a section is looked at. */
const SECTION_TILT = 0.62;

export type ViewPreset = CameraPreset3D | "free";

/**
 * Orbit camera around the drop.
 * Watch tool: LMB orbits, RMB/MMB pans, wheel/pinch zooms.
 * Active tool: LMB acts on the drop, MMB/Shift+RMB/Space+LMB pans, RMB orbits.
 */
export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  preset: ViewPreset = "top";
  follow = false;
  private homeDistance = 14;
  private wanted: { x: number; y: number; z: number } | null = null;
  private followDistance: number | null = null;
  /** Angle from the vertical the camera moves to while it approaches a cell. */
  private followTilt: number | null = null;
  private anim: { target: THREE.Vector3; pos: THREE.Vector3 } | null = null;
  private watchMode = true;
  private spacePan = false;
  private shiftPan = false;
  private readonly reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly onControlStart = () => {
    this.anim = null;
    this.followDistance = null;
    this.followTilt = null;
  };

  constructor(dom: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.02, 400);
    this.controls = new OrbitControls(this.camera, dom);
    const c = this.controls;
    c.enableDamping = true;
    c.dampingFactor = 0.12;
    c.screenSpacePanning = true;
    c.minDistance = MIN_DISTANCE_3D;
    c.maxDistance = MAX_DISTANCE_3D;
    c.minPolarAngle = 0;
    c.maxPolarAngle = Math.PI * 0.62;
    c.zoomSpeed = 0.9;
    c.rotateSpeed = 0.8;
    c.target.set(0, 0.5, 0);
    c.addEventListener("start", this.onControlStart);
    this.setPreset("top", 14, true);
    this.setToolMode(true);
  }

  private applyPointerBindings() {
    const c = this.controls;
    if (this.spacePan) {
      c.mouseButtons = {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    } else if (this.watchMode) {
      c.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.PAN,
      };
    } else {
      c.mouseButtons = {
        LEFT: null as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: this.shiftPan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE,
      };
    }
    c.touches = {
      ONE:
        this.watchMode && !this.spacePan
          ? THREE.TOUCH.ROTATE
          : (null as unknown as THREE.TOUCH),
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
  }

  /** With the Watch tool one pointer drives the camera; with any other tool it belongs to the tool. */
  setToolMode(watch: boolean) {
    this.watchMode = watch;
    this.applyPointerBindings();
  }

  /** Modifier keys let users pan smoothly even while a canvas tool is active. */
  setPanModifier(opts: { space?: boolean; shift?: boolean }) {
    if (opts.space !== undefined) this.spacePan = opts.space;
    if (opts.shift !== undefined) this.shiftPan = opts.shift;
    this.applyPointerBindings();
  }

  /** Top matches 2D, iso gives a 45° overview, side looks along the substrate. */
  setPreset(preset: CameraPreset3D, distance?: number, immediate = false) {
    this.preset = preset;
    if (distance) this.homeDistance = distance;
    const d = distance ?? this.camera.position.distanceTo(this.controls.target);
    const pose = presetPose3D(preset, d);
    this.camera.up.set(0, 1, 0);
    if (immediate || this.reducedMotion) {
      this.anim = null;
      this.controls.target.set(pose.target.x, pose.target.y, pose.target.z);
      this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      this.controls.update();
      return;
    }
    this.anim = {
      target: new THREE.Vector3(pose.target.x, pose.target.y, pose.target.z),
      pos: new THREE.Vector3(pose.position.x, pose.position.y, pose.position.z),
    };
  }

  home(immediate = false) {
    this.follow = false;
    this.followDistance = null;
    const nextPreset: CameraPreset3D =
      this.preset === "side" || this.preset === "iso" ? this.preset : "top";
    this.setPreset(nextPreset, this.homeDistance, immediate);
  }

  /** Zoom by a factor (>1 closer). */
  zoomBy(factor: number) {
    this.anim = null;
    const target = this.controls.target;
    const offset = this.camera.position.clone().sub(target);
    const dist = Math.min(
      this.controls.maxDistance,
      Math.max(this.controls.minDistance, offset.length() / factor),
    );
    offset.setLength(dist);
    this.camera.position.copy(target).add(offset);
  }

  /** Smoothly lock onto a scene point at close microscope range. */
  focusPoint(p: { x: number; y: number; z: number }, distance = MICROSCOPE_DISTANCE_3D) {
    this.wanted = { x: p.x, y: p.y, z: p.z };
    this.follow = true;
    this.followDistance = Math.max(this.controls.minDistance, Math.min(MAX_DISTANCE_3D, distance));
    this.anim = null;
    if (this.reducedMotion) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      if (offset.lengthSq() < 1e-6) offset.set(0.4, 1.2, 0.8);
      offset.setLength(this.followDistance);
      this.controls.target.set(p.x, p.y, p.z);
      this.camera.position.copy(this.controls.target).add(offset);
      this.followDistance = null;
      this.controls.update();
    }
  }

  /** Smoothly approach a cell for its section: closer than usual and from above at an angle. */
  focusSection(p: { x: number; y: number; z: number }, distance: number) {
    this.controls.minDistance = Math.min(MIN_DISTANCE_3D, distance * 0.3);
    this.followTilt = SECTION_TILT;
    if (this.reducedMotion) this.tilt(1);
    this.focusPoint(p, distance);
  }

  /** The section is closed: the usual closest distance is back. */
  leaveSection() {
    this.controls.minDistance = MIN_DISTANCE_3D;
    this.followTilt = null;
  }

  /** Turn the camera towards the wanted angle by the share `k`. */
  private tilt(k: number) {
    if (this.followTilt == null) return;
    const sph = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
    if (sph.phi < 0.02) sph.theta = 0;
    sph.phi = Math.max(0.001, sph.phi + (this.followTilt - sph.phi) * k);
    this.camera.position.setFromSpherical(sph).add(this.controls.target);
    if (k >= 1 || Math.abs(sph.phi - this.followTilt) < 0.004) this.followTilt = null;
  }

  /** Screen-space pan (`dxPx > 0` moves viewport left, `dyPx > 0` moves viewport up). */
  panByScreen(dxPx: number, dyPx: number, viewportHeightPx: number) {
    this.follow = false;
    this.followDistance = null;
    this.anim = null;
    const dist = this.camera.position.distanceTo(this.controls.target);
    const fovRad = (this.camera.fov * Math.PI) / 180;
    const scenePerPx = (2 * dist * Math.tan(fovRad / 2)) / Math.max(1, viewportHeightPx);
    this.camera.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const delta = right
      .multiplyScalar(-dxPx * scenePerPx)
      .addScaledVector(up, dyPx * scenePerPx);
    this.controls.target.add(delta);
    this.camera.position.add(delta);

    const panBound = Math.max(18, this.homeDistance * 0.45);
    const tx = Math.max(-panBound, Math.min(panBound, this.controls.target.x));
    const ty = Math.max(-0.5, Math.min(10, this.controls.target.y));
    const tz = Math.max(-panBound, Math.min(panBound, this.controls.target.z));
    const cx = tx - this.controls.target.x;
    const cy = ty - this.controls.target.y;
    const cz = tz - this.controls.target.z;
    if (cx !== 0 || cy !== 0 || cz !== 0) {
      this.controls.target.set(tx, ty, tz);
      this.camera.position.x += cx;
      this.camera.position.y += cy;
      this.camera.position.z += cz;
    }
  }

  /** Where to look while following (scene coordinates), or null. */
  setFollowTarget(p: { x: number; y: number; z: number } | null) {
    this.wanted = p;
  }

  /** Fit the drop width to the viewport (top view). */
  fit(footprintScene: number, aspect: number) {
    const fov = (this.camera.fov * Math.PI) / 180;
    const need = (footprintScene * 1.25) / Math.tan(fov / 2) / Math.min(1, aspect);
    this.homeDistance = Math.max(4, Math.min(MAX_DISTANCE_3D, need));
    this.controls.maxDistance = Math.max(MAX_DISTANCE_3D, this.homeDistance * 1.25);
  }

  getHomeDistance(): number {
    return this.homeDistance;
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  update(dt = 1 / 60) {
    const stepDt = Math.min(0.05, Math.max(0.001, dt));
    if (this.anim) {
      const t = this.controls.target;
      const p = this.camera.position;
      t.set(
        damp(t.x, this.anim.target.x, 9, stepDt),
        damp(t.y, this.anim.target.y, 9, stepDt),
        damp(t.z, this.anim.target.z, 9, stepDt),
      );
      p.set(
        damp(p.x, this.anim.pos.x, 9, stepDt),
        damp(p.y, this.anim.pos.y, 9, stepDt),
        damp(p.z, this.anim.pos.z, 9, stepDt),
      );
      if (
        t.distanceToSquared(this.anim.target) < 1e-6 &&
        p.distanceToSquared(this.anim.pos) < 1e-6
      ) {
        t.copy(this.anim.target);
        p.copy(this.anim.pos);
        this.anim = null;
      }
    } else if (this.follow && this.wanted) {
      const t = this.controls.target;
      const dx = this.reducedMotion ? this.wanted.x - t.x : damp(0, this.wanted.x - t.x, 9, stepDt);
      const dy = this.reducedMotion ? this.wanted.y - t.y : damp(0, this.wanted.y - t.y, 9, stepDt);
      const dz = this.reducedMotion ? this.wanted.z - t.z : damp(0, this.wanted.z - t.z, 9, stepDt);
      t.x += dx;
      t.y += dy;
      t.z += dz;
      this.camera.position.x += dx;
      this.camera.position.y += dy;
      this.camera.position.z += dz;
      this.tilt(damp(0, 1, 5, stepDt));
      const currentDist = this.camera.position.distanceTo(t);
      if (this.followDistance != null) {
        const nextDist = damp(currentDist, this.followDistance, 8, stepDt);
        const offset = this.camera.position.clone().sub(t);
        if (offset.lengthSq() > 1e-6) {
          offset.setLength(nextDist);
          this.camera.position.copy(t).add(offset);
        }
        if (Math.abs(nextDist - this.followDistance) < Math.min(0.02, this.followDistance * 0.01)) {
          this.followDistance = null;
        }
      } else if (currentDist > 4.2) {
        const nextDist = damp(currentDist, 4.2, 4, stepDt);
        const offset = this.camera.position.clone().sub(t);
        offset.setLength(nextDist);
        this.camera.position.copy(t).add(offset);
      }
    }
    this.controls.update();
  }

  dispose() {
    this.controls.removeEventListener("start", this.onControlStart);
    this.controls.dispose();
  }
}
