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
  /** What is followed. Another one is approached smoothly, the same one stays exactly in the middle. */
  private wantedKey: string | null = null;
  private leadKey: string | null = null;
  private readonly lead = new THREE.Vector3();
  private lastDistance = 0;
  /** The person chose the distance: panels must not change it. */
  private zoomed = false;
  /** The whole drop is in view and nobody moved the camera since: keep it fitted when the drop grows. */
  private framed = false;
  private followDistance: number | null = null;
  /** Angle from the vertical the camera moves to while it approaches a cell. */
  private followTilt: number | null = null;
  private anim: { target: THREE.Vector3; pos: THREE.Vector3 } | null = null;
  private watchMode = true;
  private spacePan = false;
  /** Seconds in which a finger still moves the look, its inertia included; where the last frame left the look, and how far it was pulled off since. */
  private held = 0;
  private pulled = 0;
  private readonly lookedAt = new THREE.Vector3();
  private shiftPan = false;
  private readonly reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private readonly onControlStart = () => {
    this.anim = null;
    this.followDistance = null;
    this.followTilt = null;
    this.framed = false;
    this.held = Number.POSITIVE_INFINITY;
    this.pulled = 0;
  };
  private readonly onControlEnd = () => {
    this.held = 0.6;
  };

  /** A person who pulls the look aside lets the followed cell go; a turn, the wheel and a pinch keep it. */
  private letGoIfPulled(dt: number) {
    if (this.held <= 0) return;
    this.held -= dt;
    if (!this.follow || this.anim || !this.wantedKey?.startsWith("c")) return;
    this.pulled += this.controls.target.distanceTo(this.lookedAt);
    if (this.pulled > 0.05 * this.camera.position.distanceTo(this.controls.target)) this.follow = false;
  }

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
    c.addEventListener("end", this.onControlEnd);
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
    this.framed = false;
    if (distance) this.homeDistance = distance;
    const d = distance ?? this.camera.position.distanceTo(this.controls.target);
    const pose = presetPose3D(preset, d);
    this.camera.up.set(0, 1, 0);
    if (immediate || this.reducedMotion) {
      this.anim = null;
      this.controls.target.set(pose.target.x, pose.target.y, pose.target.z);
      this.camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      this.controls.update();
      this.lastDistance = d;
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
    this.framed = true;
  }

  /** Follow with the present direction of the look, not farther than `max`. */
  startFollow(max: number) {
    this.anim = null;
    this.framed = false;
    this.follow = true;
    this.followDistance = Math.min(max, this.camera.position.distanceTo(this.controls.target));
  }

  /** The free part of the screen changed: keep the section fitted unless the person chose the distance. */
  refit(distance: number) {
    if (!this.follow || this.zoomed) return;
    this.followDistance = distance;
  }

  /** Zoom by a factor (>1 closer). */
  zoomBy(factor: number) {
    this.anim = null;
    this.framed = false;
    this.zoomed = true;
    this.followDistance = null;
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
    this.leadKey = null;
    this.follow = true;
    this.zoomed = false;
    this.framed = false;
    this.followDistance = Math.max(this.controls.minDistance, Math.min(MAX_DISTANCE_3D, distance));
    this.anim = null;
    if (this.reducedMotion) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      if (offset.lengthSq() < 1e-6) offset.set(0.4, 1.2, 0.8);
      offset.setLength(this.followDistance);
      this.controls.target.set(p.x, p.y, p.z);
      this.camera.position.copy(this.controls.target).add(offset);
      this.lastDistance = this.followDistance;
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
    this.framed = false;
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

  /** Where to look while following (scene coordinates), or null: then the camera stays. `key` names the target. */
  setFollowTarget(p: { x: number; y: number; z: number } | null, key: string) {
    this.wanted = p;
    this.wantedKey = key;
  }

  /** Fit the drop width to the free part of the viewport (top view). */
  fit(footprintScene: number, aspect: number, freeShare = 1) {
    const fov = (this.camera.fov * Math.PI) / 180;
    const need = (footprintScene * 1.25) / Math.tan(fov / 2) / Math.max(0.15, Math.min(1, aspect, freeShare));
    this.homeDistance = Math.max(4, Math.min(MAX_DISTANCE_3D, need));
    this.controls.maxDistance = Math.max(MAX_DISTANCE_3D, this.homeDistance * 1.25);
  }

  /** The drop or the free part of the screen changed: the overview follows, a view chosen by hand stays. */
  keepFramed(footprintScene: number, aspect: number, freeShare: number, immediate = false) {
    if (!this.framed) return;
    const was = this.homeDistance;
    this.fit(footprintScene, aspect, freeShare);
    if (!immediate && Math.abs(this.homeDistance / was - 1) < 0.02) this.homeDistance = was;
    else this.home(immediate);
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
    const t = this.controls.target;
    const p = this.camera.position;
    // the wheel and the pinch move the camera between two frames
    if (Math.abs(p.distanceTo(t) / Math.max(1e-6, this.lastDistance) - 1) > 0.002 && !this.anim) this.zoomed = true;
    const following = this.follow && this.wanted != null && !this.anim;
    if (this.anim) {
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
    } else if (following) {
      this.tilt(damp(0, 1, 5, stepDt));
      if (this.followDistance != null) {
        const nextDist = this.reducedMotion ? this.followDistance : damp(p.distanceTo(t), this.followDistance, 8, stepDt);
        const offset = p.clone().sub(t);
        if (offset.lengthSq() > 1e-6) p.copy(t).add(offset.setLength(nextDist));
        if (Math.abs(nextDist - this.followDistance) < Math.min(0.02, this.followDistance * 0.01)) this.followDistance = null;
      }
    }
    this.controls.update();
    this.letGoIfPulled(stepDt);
    // after the controls, so that nothing of their inertia is left between the target and the middle of the screen
    if (following && this.follow) this.holdTarget(stepDt);
    else this.leadKey = null;
    this.lastDistance = p.distanceTo(t);
    this.lookedAt.copy(t);
  }

  /** The camera is fixed to the shown place of its target; only the way to a new target takes time. */
  private holdTarget(dt: number) {
    const w = this.wanted!;
    const t = this.controls.target;
    if (this.leadKey !== this.wantedKey) {
      this.leadKey = this.wantedKey;
      this.lead.set(t.x - w.x, t.y - w.y, t.z - w.z);
    }
    if (this.reducedMotion || this.lead.lengthSq() < 1e-10) this.lead.set(0, 0, 0);
    else this.lead.multiplyScalar(Math.exp(-9 * dt));
    const dx = w.x + this.lead.x - t.x;
    const dy = w.y + this.lead.y - t.y;
    const dz = w.z + this.lead.z - t.z;
    t.set(t.x + dx, t.y + dy, t.z + dz);
    const p = this.camera.position;
    p.set(p.x + dx, p.y + dy, p.z + dz);
  }

  dispose() {
    this.controls.removeEventListener("start", this.onControlStart);
    this.controls.removeEventListener("end", this.onControlEnd);
    this.controls.dispose();
  }
}
