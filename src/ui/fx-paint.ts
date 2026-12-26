import type { FxShape, Rgb } from "./drop-fx.ts";

type Ctx = CanvasRenderingContext2D;
export const FX_SHAPES: readonly FxShape[] = ["cloud", "ring", "bubble", "crystal", "swirl", "ray", "divide", "infected", "sick", "sleep", "hungry", "air", "plus", "bolt"];

/** Signs over cells keep their own colours; everything else takes the colour of the sprite. */
export const isEmote = (s: FxShape) => FX_SHAPES.indexOf(s) >= 6 && FX_SHAPES.indexOf(s) <= 10;

const star = (g: Ctx, points: number, outer: number, inner: number, from = -Math.PI / 2) => {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = from + (i / (points * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? outer : inner;
    g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  g.closePath();
};

/** Dark round plate under a sign, so that it reads on any water. */
function plate(g: Ctx, fill: string) {
  g.beginPath();
  g.arc(0, 0, 0.44, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 0.05;
  g.strokeStyle = "rgba(255, 255, 255, 0.95)";
  g.stroke();
}

function face(g: Ctx) {
  g.fillStyle = "#12303c";
  for (const x of [-0.14, 0.14]) {
    g.beginPath();
    g.arc(x, -0.06, 0.05, 0, Math.PI * 2);
    g.fill();
  }
}

/** Draws a shape in a unit square around the origin. */
export function paintFx(g: Ctx, shape: FxShape, tone: Rgb) {
  const c = (a: number) => `rgba(${tone[0]}, ${tone[1]}, ${tone[2]}, ${a})`;
  g.lineCap = "round";
  g.lineJoin = "round";
  switch (shape) {
    case "cloud": {
      // several soft balls make an uneven edge
      for (const [x, y, r, a] of [[0, 0, 0.38, 0.9], [0.18, 0.08, 0.28, 0.6], [-0.17, 0.12, 0.29, 0.6], [0.06, -0.19, 0.28, 0.6], [-0.1, -0.13, 0.24, 0.5]] as const) {
        const grad = g.createRadialGradient(x, y, 0, x, y, r);
        grad.addColorStop(0, c(a));
        grad.addColorStop(0.55, c(a * 0.45));
        grad.addColorStop(1, c(0));
        g.fillStyle = grad;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      return;
    }
    case "ring":
      g.beginPath();
      g.arc(0, 0, 0.45, 0, Math.PI * 2);
      g.lineWidth = 0.05;
      g.strokeStyle = c(0.35);
      g.stroke();
      g.lineWidth = 0.018;
      g.strokeStyle = c(1);
      g.stroke();
      return;
    case "bubble":
      g.beginPath();
      g.arc(0, 0, 0.4, 0, Math.PI * 2);
      g.fillStyle = c(0.28);
      g.fill();
      g.lineWidth = 0.08;
      g.strokeStyle = c(0.95);
      g.stroke();
      g.beginPath();
      g.arc(-0.13, -0.14, 0.09, 0, Math.PI * 2);
      g.fillStyle = c(1);
      g.fill();
      return;
    case "crystal":
      star(g, 6, 0.48, 0.13);
      g.fillStyle = c(0.92);
      g.fill();
      star(g, 6, 0.2, 0.09, 0);
      g.fillStyle = "rgba(255, 255, 255, 0.95)";
      g.fill();
      return;
    case "swirl":
      g.lineWidth = 0.02;
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const grad = g.createLinearGradient(Math.cos(a) * 0.46, Math.sin(a) * 0.46, Math.cos(a + 1.5) * 0.46, Math.sin(a + 1.5) * 0.46);
        grad.addColorStop(0, c(0));
        grad.addColorStop(1, c(1));
        g.strokeStyle = grad;
        g.beginPath();
        g.arc(0, 0, 0.46, a, a + 1.5);
        g.stroke();
      }
      return;
    case "ray": {
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, 0.5);
      grad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
      grad.addColorStop(0.25, c(0.8));
      grad.addColorStop(1, c(0));
      g.fillStyle = grad;
      star(g, 12, 0.5, 0.26);
      g.fill();
      return;
    }
    case "air": {
      // a large bubble of air: clear in the middle, bright at the wall
      const wall = g.createRadialGradient(0.03, 0.05, 0.12, 0, 0, 0.47);
      wall.addColorStop(0, c(0.04));
      wall.addColorStop(0.7, c(0.12));
      wall.addColorStop(0.93, c(0.42));
      wall.addColorStop(1, c(0.85));
      g.beginPath();
      g.arc(0, 0, 0.47, 0, Math.PI * 2);
      g.fillStyle = wall;
      g.fill();
      g.lineWidth = 0.018;
      g.strokeStyle = "rgba(255, 255, 255, 0.95)";
      g.stroke();
      g.beginPath();
      g.ellipse(-0.17, -0.2, 0.14, 0.075, -0.75, 0, Math.PI * 2);
      g.fillStyle = "rgba(255, 255, 255, 0.92)";
      g.fill();
      g.beginPath();
      g.arc(0, 0, 0.37, 0.35, 1.25);
      g.lineWidth = 0.04;
      g.strokeStyle = "rgba(255, 255, 255, 0.6)";
      g.stroke();
      return;
    }
    case "plus":
      for (const w of [0.32, 0.2]) {
        g.lineWidth = w;
        g.strokeStyle = w > 0.3 ? "rgba(20, 90, 50, 0.8)" : c(1);
        g.beginPath();
        g.moveTo(0, -0.28);
        g.lineTo(0, 0.28);
        g.moveTo(-0.28, 0);
        g.lineTo(0.28, 0);
        g.stroke();
      }
      return;
    case "bolt":
      // a thin bright line with a glow
      for (const [w, a] of [[0.1, 0.25], [0.045, 0.7]] as const) {
        g.lineWidth = w;
        g.strokeStyle = c(a);
        g.beginPath();
        g.moveTo(-0.42, 0);
        g.lineTo(0.42, 0);
        g.stroke();
      }
      g.lineWidth = 0.018;
      g.strokeStyle = "#ffffff";
      g.beginPath();
      g.moveTo(-0.44, 0);
      g.lineTo(0.44, 0);
      g.stroke();
      return;
    case "divide":
      star(g, 4, 0.46, 0.13);
      g.fillStyle = "#ffe27a";
      g.fill();
      g.lineWidth = 0.035;
      g.strokeStyle = "#fffbe6";
      g.stroke();
      g.translate(0.27, -0.27);
      star(g, 4, 0.17, 0.05);
      g.fillStyle = "#ffffff";
      g.fill();
      return;
    case "infected":
      plate(g, "#c4447f");
      g.strokeStyle = "#ffe3ef";
      g.lineWidth = 0.06;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.beginPath();
        g.moveTo(Math.cos(a) * 0.16, Math.sin(a) * 0.16);
        g.lineTo(Math.cos(a) * 0.29, Math.sin(a) * 0.29);
        g.stroke();
      }
      g.beginPath();
      g.arc(0, 0, 0.17, 0, Math.PI * 2);
      g.fillStyle = "#ffe3ef";
      g.fill();
      return;
    case "sick":
      plate(g, "#a9d94a");
      face(g);
      g.strokeStyle = "#12303c";
      g.lineWidth = 0.05;
      g.beginPath();
      g.moveTo(-0.2, 0.17);
      g.quadraticCurveTo(-0.1, 0.05, 0, 0.17);
      g.quadraticCurveTo(0.1, 0.29, 0.2, 0.17);
      g.stroke();
      return;
    case "sleep":
      plate(g, "#5a6bc4");
      g.strokeStyle = "#ffffff";
      g.lineWidth = 0.07;
      for (const [x, y, s] of [[-0.12, 0.08, 0.15], [0.15, -0.13, 0.1]] as const) {
        g.beginPath();
        g.moveTo(x - s, y - s);
        g.lineTo(x + s, y - s);
        g.lineTo(x - s, y + s);
        g.lineTo(x + s, y + s);
        g.stroke();
      }
      return;
    case "hungry":
      plate(g, "#e8842b");
      g.beginPath();
      for (const [x, y] of [[0.07, -0.3], [-0.19, 0.05], [-0.02, 0.05], [-0.08, 0.31], [0.19, -0.05], [0.02, -0.05]] as const) g.lineTo(x, y);
      g.closePath();
      g.fillStyle = "#fff3b8";
      g.fill();
  }
}
