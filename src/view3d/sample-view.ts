import * as THREE from "three";
import type { AtlasModel } from "../ui/atlas.ts";
import type { PartId } from "../ui/xray-parts.ts";
import { Workshop } from "./xray/paint.ts";
import { pickZone } from "./xray/parts.ts";
import { buildSample } from "./xray/sample.ts";

export type SampleView = { setPart(p: PartId | null): void; nudge(yaw: number, tilt: number): void; dispose(): void };

const FINGER_PX = 14;
const FOV = 34;

/** A small stage of its own for one textbook sample. It never touches the drop or its renderer. */
export function openSample(canvas: HTMLCanvasElement, model: AtlasModel, opts: { still: boolean; coarse: boolean; onPick: (p: PartId | null) => void }): SampleView {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 30);
  const key = new THREE.DirectionalLight(0xfff4e2, 2.6);
  key.position.set(-2.2, 3.4, 1.6);
  const rear = new THREE.DirectionalLight(0x7fd4ff, 0.9);
  rear.position.set(2.4, 1.2, -2.6);
  scene.add(key, rear, new THREE.HemisphereLight(0xd5f2ff, 0x17394a, 1.15));
  const shop = new Workshop();
  const parts = buildSample(shop, model, opts.coarse ? "medium" : "high");
  scene.add(shop.group);
  const reach = new THREE.Box3().setFromObject(shop.group).getBoundingSphere(new THREE.Sphere());
  const size = Math.min(1.7, reach.radius) * 0.85;

  let yaw = 0.35;
  let tilt = 0.95;
  let part: PartId | null = null;
  let frame = 0;
  let last = performance.now();
  let clock = 0;

  const fit = () => {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const aim = () => {
    const half = Math.min(1, camera.aspect) * Math.tan((FOV * Math.PI) / 360);
    const d = (size * 1.02) / half;
    camera.position.set(Math.sin(yaw) * Math.cos(tilt) * d, Math.sin(tilt) * d, Math.cos(yaw) * Math.cos(tilt) * d);
    camera.lookAt(0, 0, 0);
  };
  const draw = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!opts.still) {
      clock += dt;
      shop.uniforms.uTime.value = clock;
      shop.uniforms.uPulse.value = clock;
      parts.turn?.(clock);
    }
    shop.focus(part, opts.still ? 1 : Math.min(1, dt * 8));
    aim();
    renderer.render(scene, camera);
  };
  const loop = (now: number) => {
    draw(now);
    frame = requestAnimationFrame(loop);
  };
  // with reduced motion a frame is drawn only when something was asked for
  const ask = () => {
    if (!opts.still || frame) return;
    frame = requestAnimationFrame((now) => {
      frame = 0;
      draw(now);
    });
  };
  const watch = new ResizeObserver(() => {
    fit();
    ask();
  });

  const turn = (dy: number, dt: number) => {
    yaw += dy;
    tilt = Math.min(1.5, Math.max(0.1, tilt + dt));
    ask();
  };
  let held: { id: number; x: number; y: number; far: number } | null = null;
  const down = (e: PointerEvent) => {
    if (held) return;
    held = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 };
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (held?.id !== e.pointerId) return;
    const dx = e.clientX - held.x;
    const dy = e.clientY - held.y;
    held = { id: held.id, x: e.clientX, y: e.clientY, far: held.far + Math.hypot(dx, dy) };
    turn(-dx * 0.008, dy * 0.008);
  };
  const up = (e: PointerEvent) => {
    if (held?.id !== e.pointerId) return;
    const tap = held.far < 6 && e.type === "pointerup";
    held = null;
    if (!tap) return;
    const box = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
    const c = new THREE.Raycaster();
    c.setFromCamera(ndc, camera);
    const slack = (FINGER_PX / box.height) * 2 * c.ray.origin.length() * Math.tan((FOV * Math.PI) / 360);
    opts.onPick(pickZone(shop.zones, c.ray.origin, c.ray.direction, slack));
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  fit();
  watch.observe(canvas);
  if (opts.still) ask();
  else frame = requestAnimationFrame(loop);

  return {
    setPart(p) {
      part = p;
      ask();
    },
    nudge: turn,
    dispose() {
      cancelAnimationFrame(frame);
      watch.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      shop.dispose();
      renderer.dispose();
    },
  };
}
