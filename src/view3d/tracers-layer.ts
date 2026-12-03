import * as THREE from "three";
import { TRACER_MAX, type TracerState } from "./tracers.ts";

/** Streaks for the flow tracers: slow flow is cool blue and dim, fast flow warm and bright. */
export class TracerLayer {
  readonly lines: THREE.LineSegments;
  private pos = new Float32Array(TRACER_MAX * 6);
  private col = new Float32Array(TRACER_MAX * 6);
  private c = new THREE.Color();

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 4;
    this.lines.visible = false;
  }

  update(s: TracerState) {
    for (let i = 0; i < s.count; i++) {
      this.pos.set(s.head.subarray(i * 3, i * 3 + 3), i * 6);
      this.pos.set(s.tail.subarray(i * 3, i * 3 + 3), i * 6 + 3);
      const sp = s.speed[i]!;
      this.c.setHSL(0.55 - 0.5 * sp, 0.95, 0.6 + 0.15 * sp);
      this.col.set([this.c.r, this.c.g, this.c.b, this.c.r * 0.15, this.c.g * 0.15, this.c.b * 0.15], i * 6);
    }
    const g = this.lines.geometry;
    (g.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    g.setDrawRange(0, s.count * 2);
  }

  dispose() {
    this.lines.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
  }
}
