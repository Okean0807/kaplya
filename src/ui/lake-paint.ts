/** The flat picture of the salt crystals and of the spots of oil film (A086, A087). Reads the world only. */
import { lakeLayer } from "../sim/render.ts";
import type { World } from "../sim/world.ts";

/** Corners of one crystal, as shares of its radius: a cube seen from a little above. */
const FACE = [
  [0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1], [-0.87, 0.5], [-0.87, -0.5],
] as const;

export function paintLake(ctx: CanvasRenderingContext2D, world: Pick<World, "crystals" | "oil">): void {
  ctx.save();
  ctx.lineJoin = "round";
  for (const k of world.crystals ?? []) {
    const r = Math.max(5, k.r);
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.beginPath();
    FACE.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * r, y * r) : ctx.lineTo(x * r, y * r)));
    ctx.closePath();
    ctx.fillStyle = "rgba(238, 250, 255, 0.82)";
    ctx.strokeStyle = "rgba(120, 166, 196, 0.95)";
    ctx.lineWidth = 2.4;
    ctx.fill();
    ctx.stroke();
    // the three near edges of the cube
    ctx.beginPath();
    ctx.moveTo(-0.87 * r, -0.5 * r);
    ctx.lineTo(0, 0);
    ctx.lineTo(0.87 * r, -0.5 * r);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, r);
    ctx.stroke();
    ctx.restore();
  }
  for (const s of world.oil ?? []) {
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(226, 177, 60, 0.26)";
    ctx.fill();
    // the colours of a thin film run round its edge
    for (const [tone, share] of [["rgba(255, 238, 150, 0.85)", 1], ["rgba(190, 130, 230, 0.7)", 0.95], ["rgba(120, 230, 210, 0.55)", 0.9]] as const) {
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * share, 0, Math.PI * 2);
      ctx.strokeStyle = tone;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** The app calls this once; the drawing of the model then has its painter. */
export const installLakePaint = () => {
  lakeLayer.paint = paintLake;
};
