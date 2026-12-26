import * as THREE from "three";
import type { CloseBody, ClosePainter } from "../ui/closeup.ts";
import type { PartId } from "../ui/xray-parts.ts";
import { LivingCell } from "./xray/living-cell.ts";
import { Workshop } from "./xray/paint.ts";
import type { Zone } from "./xray/parts.ts";
import { isWalled } from "./xray/symptoms.ts";

/** Far away with a narrow lens: seen from straight above, almost without perspective. */
const DISTANCE = 14;
/** Room for the swing of a tail. */
const SWING = 0.12;
const MOST_REACH = 2.5;

/** Firm covers of a body; the common slime and the sour water around are not the body. */
const COVERS: ReadonlySet<PartId> = new Set<PartId>(["membrane", "etherMembrane", "wall", "sLayer", "chitinWall", "pellicle", "frustule", "cystWall"]);

/** The edge of the body on the section plane, cell units: x, z pairs. */
export function contourOf(zones: readonly Zone[]): number[] | null {
  let best: number[] | null = null;
  let far = 0;
  for (const z of zones) {
    if (!COVERS.has(z.part) || !z.closed) continue;
    const line = z.points.flatMap((p) => [p.x, p.z]);
    let sum = 0;
    for (let i = 0; i < line.length; i += 2) sum += Math.hypot(line[i]!, line[i + 1]!);
    const mean = sum / (line.length / 2);
    if (mean > far + 1e-3) {
      far = mean;
      best = line;
    }
  }
  return best;
}

/**
 * Pictures of living cells for the flat view, from straight above: the same models, light and state as in the section.
 * One small picture is drawn at a time on a hidden canvas and copied, so the flat view keeps a single visible canvas.
 */
export function openClosePainter(): ClosePainter | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(20, 1, 1, 40);
  camera.position.set(0, DISTANCE, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  const key = new THREE.DirectionalLight(0xfff4e2, 2.6);
  key.position.set(-2.2, 3.4, -1.6);
  const rear = new THREE.DirectionalLight(0x7fd4ff, 0.9);
  rear.position.set(2.4, 1.2, 2.6);
  scene.add(key, rear, new THREE.HemisphereLight(0xd5f2ff, 0x17394a, 1.15));
  let side = 0;

  return {
    build(plan): CloseBody {
      const shop = new Workshop(plan.lost);
      const cell = new LivingCell(shop, plan);
      shop.walled = isWalled(shop.zones);
      const box = new THREE.Box3().setFromObject(shop.group);
      const reach = Math.min(MOST_REACH, Math.max(1.05, -box.min.x, box.max.x, -box.min.z, box.max.z) + SWING);
      return {
        reach,
        contour: contourOf(shop.zones),
        update: (v, body, blood, dt, real, still) => cell.update(v, body, blood, dt, real, still),
        shoot(into, px, angle) {
          if (px > side) {
            side = px;
            renderer.setSize(side, side, false);
          }
          shop.group.rotation.y = -angle;
          shop.uniforms.uYaw.value = -angle;
          camera.fov = (Math.atan(reach / DISTANCE) * 360) / Math.PI;
          camera.updateProjectionMatrix();
          renderer.setViewport(0, 0, px, px);
          renderer.setScissor(0, 0, px, px);
          renderer.setScissorTest(true);
          scene.add(shop.group);
          renderer.render(scene, camera);
          scene.remove(shop.group);
          if (into.width !== px) into.width = into.height = px;
          const g = into.getContext("2d");
          if (!g) return false;
          g.clearRect(0, 0, px, px);
          g.drawImage(renderer.domElement, 0, side - px, px, px, 0, 0, px, px);
          return !renderer.getContext().isContextLost();
        },
        dispose: () => shop.dispose(),
      };
    },
    dispose() {
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
