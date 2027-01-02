import type { Organism } from "../sim/world.ts";
import { roleOf } from "../sim/world/shared.ts";
import { isHarpoon } from "./xray-kind.ts";

/**
 * Silhouettes of the water cells that stand out from their role. The model has no gene of shape, so a silhouette is read
 * from the genes that a cell has now: when the genes change, the body on the screen changes with them. The usual founders
 * of the pond keep the old signs of their roles, yeast alone got its bud. Everything here only reads the cell.
 */
export type BeingBody = "amoeba" | "ciliate" | "whale" | "spirillum" | "diatom" | "chain" | "harpoon" | "armadillo" | "budding" | "cleaner" | "square";
export const BEING_BODIES: readonly BeingBody[] = ["amoeba", "ciliate", "whale", "spirillum", "diatom", "chain", "harpoon", "armadillo", "budding", "cleaner", "square"];

type Traits = Pick<Organism, "domain" | "form" | "photo" | "graze" | "hunt" | "scavenge" | "filter" | "sip" | "venom" | "latch" | "speed" | "size" | "armor" | "school" | "spore">;

export function bodyOf(o: Traits): BeingBody | null {
  if (o.form === "yeast" || o.form === "candida") return "budding";
  if (o.form === "cleaner") return "cleaner";
  if (o.form === "halo") return "square";
  if (o.form || o.domain === "archaea") return null;
  const role = roleOf(o);
  if (o.domain === "eukaryote") {
    if (role === "hunt") return isHarpoon((k) => o[k]) ? "harpoon" : o.speed < 0.45 && o.armor < 0.32 && o.size > 0.6 ? "amoeba" : null;
    if (role === "filter") return o.size > 0.75 ? "whale" : o.speed > 0.68 ? "ciliate" : null;
    return role === "photo" && o.armor > 0.6 ? "diatom" : null;
  }
  if (role === "sip") return o.speed > 0.76 ? "spirillum" : null;
  if (role === "photo") return o.school > 0.6 ? "chain" : null;
  return role === "scavenge" && o.armor > 0.62 && o.spore > 0.5 ? "armadillo" : null;
}

/** Half width and half height of a body in its radii. */
export const BODY_EXTENT: Record<BeingBody, readonly [number, number]> = {
  amoeba: [1.6, 1.45],
  ciliate: [1.62, 1.12],
  whale: [1.65, 1.2],
  spirillum: [1.95, 0.62],
  diatom: [1.5, 0.95],
  chain: [1.75, 0.6],
  harpoon: [2.35, 0.75],
  armadillo: [1.4, 1.05],
  budding: [1.5, 1.1],
  cleaner: [1.6, 1.02],
  square: [1.15, 1.15],
};

type Ctx = CanvasRenderingContext2D;
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h}, ${s}%, ${l}%, ${a})`;

/** A spark with four rays, the sign of the cleaner. */
export function paintSpark(g: Ctx, x: number, y: number, size: number) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const d = i % 2 === 0 ? size : size * 0.28;
    g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  g.closePath();
  g.fillStyle = "rgba(240, 255, 252, 0.95)";
  g.fill();
}

/** The spike of the harpoon hunter, ahead of the body. */
export function paintSpike(g: Ctx, o: Pick<Organism, "radius" | "hue">, alpha = 1) {
  const r = o.radius;
  g.save();
  g.globalAlpha *= alpha;
  g.beginPath();
  g.moveTo(r * 0.85, -r * 0.13);
  g.lineTo(r * 2.3, 0);
  g.lineTo(r * 0.85, r * 0.13);
  g.closePath();
  g.fillStyle = "rgba(255, 244, 226, 0.96)";
  g.fill();
  g.strokeStyle = hsl(o.hue, 55, 22, 0.7);
  g.lineWidth = r * 0.05;
  g.stroke();
  // barbs
  g.beginPath();
  for (const side of [-1, 1]) {
    g.moveTo(r * 1.86, side * r * 0.03);
    g.lineTo(r * 1.62, side * r * 0.22);
  }
  g.strokeStyle = "rgba(255, 244, 226, 0.96)";
  g.lineWidth = r * 0.08;
  g.stroke();
  g.restore();
}

/** Paints a body around the origin, looking along x. `t` moves its hairs and arms. */
export function paintBeing(g: Ctx, body: BeingBody, o: Pick<Organism, "id" | "radius" | "hue" | "dormant">, t: number) {
  const r = o.radius;
  const beat = o.dormant ? 0 : 1;
  const skin = hsl(o.hue, 72, 58, 0.94);
  const dark = hsl(o.hue, 55, 20, 0.6);
  const pale = hsl(o.hue, 75, 86, 0.9);
  g.lineCap = g.lineJoin = "round";
  g.fillStyle = skin;
  g.strokeStyle = dark;
  g.lineWidth = r * 0.07;
  const dot = (x: number, y: number, d: number, fill: string) => {
    g.beginPath();
    g.arc(x * r, y * r, d * r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  switch (body) {
    case "amoeba": {
      // five arms that stretch and shrink in turn
      const n = 40;
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const arm = Math.max(0, Math.cos(a * 5 + o.id)) ** 1.6 * (0.42 + 0.2 * beat * Math.sin(t * 0.9 + Math.round((a * 5 + o.id) / (Math.PI * 2)) * 2.1));
        const d = r * (0.88 + arm);
        const x = Math.cos(a) * d * 1.04;
        const y = Math.sin(a) * d * 0.96;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fillStyle = hsl(o.hue, 66, 60, 0.86);
      g.fill();
      g.stroke();
      dot(-0.18, 0.08, 0.36, hsl(o.hue, 60, 34, 0.75));
      dot(-0.12, 0.02, 0.14, hsl(o.hue, 60, 18, 0.7));
      dot(0.42, 0.22, 0.2, pale);
      dot(0.3, -0.36, 0.14, hsl(96, 60, 52, 0.85));
      dot(-0.5, -0.38, 0.12, hsl(44, 80, 60, 0.85));
      return;
    }
    case "square": {
      // a flat square tile, see-through, with grains of its pink pigment and bubbles of gas
      g.beginPath();
      if (g.roundRect) g.roundRect(-r, -r, r * 2, r * 2, r * 0.16);
      else g.rect(-r, -r, r * 2, r * 2);
      g.fillStyle = hsl(o.hue, 82, 68, 0.78);
      g.fill();
      g.strokeStyle = hsl(o.hue, 80, 88, 0.95);
      g.lineWidth = r * 0.14;
      g.stroke();
      for (const [x, y] of [[-0.55, -0.5], [0.5, -0.15], [-0.15, 0.55], [0.55, 0.55]] as const) dot(x, y, 0.16, hsl(o.hue, 78, 46, 0.75));
      for (const [x, y] of [[0.15, -0.55], [-0.5, 0.12]] as const) dot(x, y, 0.17, "rgba(255, 255, 255, 0.8)");
      return;
    }
    case "ciliate": {
      // hairs all around; a wave of light runs along them
      const n = 26;
      g.lineWidth = r * 0.075;
      // two strokes for all the hairs: the lit part of the wave and the rest
      for (const lit of [false, true]) {
        g.beginPath();
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const wave = Math.sin(t * 9 - i * 0.9 + o.id) * beat;
          if (wave > 0.2 !== lit) continue;
          const long = 0.24 + 0.07 * wave;
          const x = Math.cos(a) * 1.28;
          const y = Math.sin(a) * 0.76;
          g.moveTo(x * r, y * r);
          g.lineTo((x + Math.cos(a) * long - 0.14 * wave) * r, (y + Math.sin(a) * long) * r);
        }
        g.strokeStyle = hsl(o.hue, 80, lit ? 90 : 72, 0.95);
        g.stroke();
      }
      g.beginPath();
      g.ellipse(0, 0, r * 1.28, r * 0.76, 0, 0, Math.PI * 2);
      g.fillStyle = skin;
      g.fill();
      g.strokeStyle = dark;
      g.lineWidth = r * 0.07;
      g.stroke();
      // the groove of the mouth
      g.beginPath();
      g.moveTo(r * 1.02, -r * 0.3);
      g.quadraticCurveTo(r * 0.5, r * 0.06, r * 0.05, r * 0.16);
      g.strokeStyle = hsl(o.hue, 60, 28, 0.8);
      g.lineWidth = r * 0.15;
      g.stroke();
      g.beginPath();
      g.ellipse(-r * 0.35, -r * 0.14, r * 0.36, r * 0.2, 0.4, 0, Math.PI * 2);
      g.fillStyle = hsl(o.hue, 60, 34, 0.7);
      g.fill();
      dot(-0.86, 0.12, 0.14, pale);
      dot(0.72, 0.36, 0.11, pale);
      return;
    }
    case "whale": {
      const flap = Math.sin(t * 1.6 + o.id) * 0.16 * beat;
      // tail fins
      g.beginPath();
      g.moveTo(-r * 0.95, 0);
      g.quadraticCurveTo(-r * 1.25, -r * (0.2 + flap), -r * 1.6, -r * (0.62 + flap));
      g.quadraticCurveTo(-r * 1.4, 0, -r * 1.6, r * (0.62 - flap));
      g.quadraticCurveTo(-r * 1.25, r * (0.2 - flap), -r * 0.95, 0);
      g.fillStyle = hsl(o.hue, 66, 48, 0.94);
      g.fill();
      g.stroke();
      // a wide open mouth in front
      g.beginPath();
      g.moveTo(r * 1.12, -r * 0.7);
      g.bezierCurveTo(r * 0.5, -r * 1.3, -r * 1.2, -r * 0.95, -r * 1.12, 0);
      g.bezierCurveTo(-r * 1.2, r * 0.95, r * 0.5, r * 1.3, r * 1.12, r * 0.7);
      g.quadraticCurveTo(r * 0.52, 0, r * 1.12, -r * 0.7);
      g.closePath();
      g.fillStyle = hsl(o.hue, 66, 56, 0.94);
      g.fill();
      g.stroke();
      // the sieve
      g.strokeStyle = pale;
      g.lineWidth = r * 0.075;
      g.beginPath();
      for (let i = -3; i <= 3; i++) {
        const y = i * 0.17;
        const x = 0.82 + 0.3 * (i / 3) ** 2;
        g.moveTo(r * x, r * y);
        g.lineTo(r * (x + 0.3 + 0.05 * Math.sin(t * 3 + i) * beat), r * y * 1.12);
      }
      g.stroke();
      dot(-0.35, 0, 0.32, hsl(o.hue, 60, 32, 0.6));
      dot(0.3, -0.5, 0.13, "rgba(255, 255, 255, 0.95)");
      dot(0.34, -0.5, 0.06, "#0b2030");
      for (const [x, y] of [[-0.7, -0.4], [-0.5, 0.52], [-0.05, 0.62], [-0.15, -0.68]] as const) dot(x, y, 0.09, pale);
      return;
    }
    case "spirillum": {
      const n = 32;
      const turn = t * 9 * beat + o.id;
      const at = (i: number): [number, number] => [(-1.55 + (3.1 * i) / n) * r, Math.sin((i / n) * Math.PI * 5 - turn) * r * 0.36 * Math.min(1, i / 4, (n - i) / 4)];
      const line = (width: number, color: string) => {
        g.beginPath();
        for (let i = 0; i <= n; i++) g.lineTo(...at(i));
        g.lineWidth = r * width;
        g.strokeStyle = color;
        g.stroke();
      };
      line(0.4, dark);
      line(0.3, hsl(o.hue, 78, 62, 1));
      line(0.09, pale);
      return;
    }
    case "diatom": {
      // a carved glass boat
      g.beginPath();
      g.moveTo(r * 1.45, 0);
      g.lineTo(r * 0.8, -r * 0.72);
      g.lineTo(-r * 0.8, -r * 0.72);
      g.lineTo(-r * 1.45, 0);
      g.lineTo(-r * 0.8, r * 0.72);
      g.lineTo(r * 0.8, r * 0.72);
      g.closePath();
      g.fillStyle = hsl(o.hue, 60, 62, 0.8);
      g.fill();
      g.strokeStyle = "rgba(236, 255, 250, 0.95)";
      g.lineWidth = r * 0.13;
      g.stroke();
      for (const side of [-1, 1]) {
        g.beginPath();
        g.ellipse(0, side * r * 0.32, r * 0.72, r * 0.2, 0, 0, Math.PI * 2);
        g.fillStyle = hsl(68, 68, 40, 0.75);
        g.fill();
      }
      g.beginPath();
      g.moveTo(-r * 1.4, 0);
      g.lineTo(r * 1.4, 0);
      for (let i = -3; i <= 3; i++) {
        g.moveTo(i * r * 0.24, -r * 0.66);
        g.lineTo(i * r * 0.24, r * 0.66);
      }
      g.strokeStyle = "rgba(236, 255, 250, 0.75)";
      g.lineWidth = r * 0.055;
      g.stroke();
      return;
    }
    case "chain": {
      const sway = (x: number) => Math.sin(t * 1.4 + x * 1.5 + o.id) * 0.12 * beat;
      for (const x of [-1.2, -0.4, 0.4, 1.2]) {
        g.beginPath();
        g.arc(x * r, sway(x) * r, r * 0.47, 0, Math.PI * 2);
        g.fillStyle = skin;
        g.fill();
        g.stroke();
      }
      for (const x of [-1.2, -0.4, 0.4, 1.2]) {
        dot(x + 0.04, sway(x) + 0.05, 0.2, hsl(o.hue + 14, 65, 34, 0.7));
        dot(x - 0.14, sway(x) - 0.16, 0.1, pale);
      }
      return;
    }
    case "harpoon": {
      paintSpike(g, o);
      const wag = Math.sin(t * 8 + o.id) * 0.12 * beat;
      g.beginPath();
      g.moveTo(r * 1.15, 0);
      g.quadraticCurveTo(r * 0.35, -r * 0.7, -r * 0.6, -r * 0.24);
      g.lineTo(-r * 1.25, -r * (0.58 - wag));
      g.lineTo(-r * 0.95, 0);
      g.lineTo(-r * 1.25, r * (0.58 + wag));
      g.lineTo(-r * 0.6, r * 0.24);
      g.quadraticCurveTo(r * 0.35, r * 0.7, r * 1.15, 0);
      g.closePath();
      g.fillStyle = skin;
      g.fill();
      g.strokeStyle = dark;
      g.lineWidth = r * 0.07;
      g.stroke();
      dot(0.42, 0, 0.18, "rgba(255, 255, 255, 0.95)");
      dot(0.48, 0, 0.09, "#1a0a0a");
      return;
    }
    case "budding": {
      // a ball with a bud
      for (const [x, y, w, h] of [[0.98, -0.42, 0.44, 0.42], [-0.18, 0.06, 1.02, 0.92]] as const) {
        g.beginPath();
        g.ellipse(x * r, y * r, w * r, h * r, 0, 0, Math.PI * 2);
        g.fillStyle = hsl(o.hue, 78, 66, 0.96);
        g.fill();
        g.strokeStyle = hsl(o.hue, 60, 88, 0.95);
        g.lineWidth = r * 0.11;
        g.stroke();
      }
      dot(-0.48, 0.14, 0.38, hsl(o.hue, 70, 82, 0.75));
      dot(0.24, 0.02, 0.24, hsl(o.hue, 60, 36, 0.7));
      return;
    }
    case "armadillo": {
      g.beginPath();
      g.ellipse(0, 0, r * 1.3, r * 0.95, 0, 0, Math.PI * 2);
      g.fillStyle = hsl(o.hue, 62, 38, 0.96);
      g.fill();
      g.strokeStyle = hsl(o.hue, 60, 74, 0.95);
      g.lineWidth = r * 0.1;
      g.stroke();
      // the rings of the armour
      for (const x of [-0.78, -0.36, 0.06, 0.48]) {
        g.beginPath();
        g.ellipse(x * r, 0, r * 0.26, r * 0.86 * Math.sqrt(1 - (x / 1.3) ** 2), 0, -Math.PI / 2, Math.PI / 2);
        g.strokeStyle = hsl(o.hue, 66, 66, 0.95);
        g.lineWidth = r * 0.11;
        g.stroke();
      }
      // the spore that waits inside
      dot(-0.62, 0, 0.27, hsl(o.hue + 14, 90, 78, 0.95));
      return;
    }
    case "cleaner": {
      // a small brush: a capsule with stiff bristles all around and a spark of cleanness inside
      g.beginPath();
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const sway = 0.06 * beat * Math.sin(t * 5 + i * 1.3);
        const [c, s] = [Math.cos(a), Math.sin(a)];
        g.moveTo(c * 1.12 * r, s * 0.58 * r);
        g.lineTo((c * 1.5 + sway) * r, (s * 0.94 + sway) * r);
      }
      g.strokeStyle = hsl(o.hue, 85, 78, 0.95);
      g.lineWidth = r * 0.1;
      g.stroke();
      g.beginPath();
      g.moveTo(-0.62 * r, -0.62 * r);
      g.lineTo(0.62 * r, -0.62 * r);
      g.arc(0.62 * r, 0, 0.62 * r, -Math.PI / 2, Math.PI / 2);
      g.lineTo(-0.62 * r, 0.62 * r);
      g.arc(-0.62 * r, 0, 0.62 * r, Math.PI / 2, Math.PI * 1.5);
      g.closePath();
      g.fillStyle = skin;
      g.fill();
      g.strokeStyle = dark;
      g.lineWidth = r * 0.07;
      g.stroke();
      paintSpark(g, 0.1 * r, 0, 0.44 * r);
      return;
    }
  }
}
