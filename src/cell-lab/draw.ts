import type { MrnaFlow } from "./flow.ts";
import type { OrganelleId } from "./genes.ts";
import {
  BODY,
  CHROMOSOMES,
  PORES,
  chromosomePoint,
  fitView,
  genePoint,
  nucleoidPoint,
  porePoint,
  transcriptPoint,
  type Point,
  type Shape,
} from "./layout.ts";
import { REPAIR_SLOTS, functionOf, translationActivity, type CellLab } from "./sim.ts";

export const LAB_COLORS = {
  dna: "#8fd8ff",
  broken: "#ff6b4a",
  repair: "#d6f25a",
  mrna: "#ffc45e",
  viral: "#ff7fc4",
  ribosome: "#b9a7ff",
  peptide: "#6dffa8",
  membrane: "#4fa3b8",
  mist: "#d7f4ff",
} as const;

const FILL: Partial<Record<OrganelleId, string>> = {
  power: "#c96f4a",
  plastid: "#5f9e3f",
  peroxisome: "#4f8fd0",
  vacuole: "#2c6f86",
  golgi: "#b58a3c",
  er: "#6b5aa8",
};

export type CellScene = {
  lab: CellLab;
  flow: MrnaFlow;
  shapes: readonly Shape[];
  selected: OrganelleId | null;
  /** prefers-reduced-motion: no drift and no travelling particles. */
  still: boolean;
};

export function drawCell(ctx: CanvasRenderingContext2D, width: number, height: number, scene: CellScene) {
  const { lab, shapes, selected, still } = scene;
  const fit = fitView(width, height);
  const px = 1 / fit.scale;
  const time = still ? 0 : lab.time;
  // mRNA, ribosomes and break marks keep a readable size on a phone
  const g = Math.min(2, Math.max(1.35, 270 / fit.scale));
  ctx.save();
  ctx.clearRect(0, 0, width, height);
  ctx.translate(fit.ox, fit.oy);
  ctx.scale(fit.scale, fit.scale);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (!lab.alive) ctx.globalAlpha = 0.45;

  const body = BODY[lab.domain];
  ellipse(ctx, 0, 0, body.rx, body.ry);
  ctx.fillStyle = "#0e3140";
  ctx.fill();
  for (const s of shapes) drawShape(ctx, s, lab, time, px, s.id === selected);
  drawDna(ctx, lab, px);
  drawTranscripts(ctx, scene, px, g);
  drawLesions(ctx, lab, px, g);
  drawCapsids(ctx, lab);
  if (lab.uv > 0.02) {
    ellipse(ctx, 0, 0, body.rx, body.ry);
    ctx.fillStyle = `rgba(170, 120, 255, ${0.16 * lab.uv})`;
    ctx.fill();
  }
  ctx.restore();
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
}

function line(ctx: CanvasRenderingContext2D, at: (u: number) => Point, steps: number) {
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const p = at(i / steps);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
}

function drawShape(ctx: CanvasRenderingContext2D, s: Shape, lab: CellLab, time: number, px: number, on: boolean) {
  ctx.save();
  const drift = s.ring === undefined && !(s.id === "power" && lab.domain === "prokaryote") && s.id !== "dna" && s.id !== "er" ? 0.012 : 0;
  ctx.translate(s.x + drift * Math.sin(time * 0.9 + s.y * 9), s.y + drift * Math.cos(time * 0.7 + s.x * 9));
  ctx.rotate(s.rot);
  ctx.strokeStyle = LAB_COLORS.membrane;
  if (s.ring !== undefined) {
    const color: Partial<Record<OrganelleId, string>> = { eps: "rgba(143, 216, 190, 0.28)", wall: "#7f9f6a", pores: "#7fb9ff" };
    ellipse(ctx, 0, 0, s.rx, s.ry);
    ctx.lineWidth = s.id === "membrane" ? 0.03 : s.ring;
    if (s.id === "pores") ctx.lineWidth = 0.014;
    ctx.strokeStyle = color[s.id] ?? LAB_COLORS.membrane;
    ctx.stroke();
    if (s.id === "pores") {
      ctx.fillStyle = "rgba(20, 60, 92, 0.75)";
      ctx.fill();
      for (let k = 0; k < PORES; k++) {
        const p = porePoint(k);
        ellipse(ctx, p.x - s.x, p.y - s.y, 0.022, 0.022);
        ctx.fillStyle = "#0e3140";
        ctx.fill();
        ctx.lineWidth = 1.5 * px;
        ctx.strokeStyle = LAB_COLORS.mist;
        ctx.stroke();
      }
    }
  } else if (s.id === "flagellum") {
    line(ctx, (u) => ({ x: (u - 0.5) * 2 * s.rx, y: s.ry * 0.7 * u * Math.sin(u * 7 - time * 5) }), 24);
    ctx.lineWidth = 0.018;
    ctx.stroke();
  } else if (s.id === "er" || s.id === "golgi") {
    ctx.strokeStyle = FILL[s.id]!;
    ctx.lineWidth = s.id === "er" ? 0.032 : 0.026;
    for (let k = 0; k < 4; k++) {
      const o = (k - 1.5) * (s.id === "er" ? 0.08 : 0.055);
      if (s.id === "er") line(ctx, (u) => ({ x: o + 0.012 * Math.sin(u * 9), y: (u - 0.5) * 2 * s.ry * (1 - 0.08 * k) }), 16);
      else line(ctx, (u) => ({ x: (u - 0.5) * 2 * s.rx * (1 - 0.12 * k), y: o + 0.03 * Math.cos((u - 0.5) * 3) }), 12);
      ctx.stroke();
    }
  } else if (s.id === "power" && lab.domain === "prokaryote") {
    const base = ctx.globalAlpha;
    ctx.globalAlpha = base * (0.3 + 0.7 * Math.min(1, functionOf(lab, "oxygen")));
    ctx.fillStyle = "#ff9a62";
    const { rx, ry } = BODY.prokaryote;
    for (let k = 0; k < 7; k++) {
      const x = ((k - 3) / 3) * s.rx * 0.9;
      const y = Math.sign(s.y) * ry * Math.sqrt(1 - (x / rx) ** 2) - s.y;
      ellipse(ctx, x, y, 0.017, 0.032);
      ctx.fill();
    }
    ctx.globalAlpha = base;
  } else if (s.id === "plasmid") {
    ellipse(ctx, 0, 0, s.rx * 0.8, s.ry * 0.8);
    ctx.lineWidth = 0.014;
    ctx.strokeStyle = LAB_COLORS.dna;
    ctx.stroke();
  } else if (s.id === "ribosomes") {
    ctx.fillStyle = LAB_COLORS.ribosome;
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4;
      ellipse(ctx, Math.cos(a) * s.rx * 0.75 * Math.sqrt(k / 7), Math.sin(a) * s.ry * 0.75 * Math.sqrt(k / 7), 0.013, 0.013);
      ctx.fill();
    }
  } else if (s.id !== "dna") {
    const work = s.id === "power" ? functionOf(lab, "oxygen") : s.id === "plastid" ? functionOf(lab, "photo") : s.id === "peroxisome" ? functionOf(lab, "catalase") : 1;
    const base = ctx.globalAlpha;
    ctx.globalAlpha = base * (0.3 + 0.7 * Math.min(1, work));
    ellipse(ctx, 0, 0, s.rx, s.ry);
    ctx.fillStyle = FILL[s.id] ?? LAB_COLORS.membrane;
    ctx.fill();
    ctx.lineWidth = 1.5 * px;
    ctx.strokeStyle = "rgba(215, 244, 255, 0.55)";
    ctx.stroke();
    if (s.id === "power" || s.id === "plastid") {
      line(ctx, (u) => ({ x: (u - 0.5) * 1.5 * s.rx, y: s.ry * 0.5 * Math.sin(u * 20) }), 40);
      ctx.stroke();
    }
    ctx.globalAlpha = base;
  }
  if (on) {
    ellipse(ctx, 0, 0, s.rx + 0.03, s.ry + 0.03);
    ctx.setLineDash([6 * px, 4 * px]);
    ctx.lineWidth = 2 * px;
    ctx.strokeStyle = LAB_COLORS.repair;
    ctx.stroke();
  }
  ctx.restore();
}

function drawDna(ctx: CanvasRenderingContext2D, lab: CellLab, px: number) {
  ctx.strokeStyle = LAB_COLORS.dna;
  ctx.lineWidth = lab.domain === "prokaryote" ? 0.016 : 0.026;
  if (lab.domain === "prokaryote") {
    line(ctx, nucleoidPoint, 160);
    ctx.stroke();
  } else {
    for (let c = 0; c < CHROMOSOMES; c++) {
      line(ctx, (u) => chromosomePoint(c, u), 24);
      ctx.stroke();
    }
  }
  lab.genes.forEach((g, i) => {
    const p = genePoint(lab.domain, i, lab.genes.length);
    ellipse(ctx, p.x, p.y, 0.012, 0.012);
    const busy = g.tx > 0;
    ctx.fillStyle = busy ? LAB_COLORS.mrna : "#07141c";
    ctx.fill();
    ctx.lineWidth = 1.2 * px;
    ctx.strokeStyle = busy ? LAB_COLORS.mrna : LAB_COLORS.dna;
    ctx.stroke();
  });
}

function drawLesions(ctx: CanvasRenderingContext2D, lab: CellLab, px: number, g: number) {
  const seen = new Map<number, number>();
  lab.lesions.forEach((l, i) => {
    const p = genePoint(lab.domain, l.gene, lab.genes.length);
    const again = seen.get(l.gene) ?? 0;
    seen.set(l.gene, again + 1);
    const y = p.y - again * 0.045 * g;
    if (again === 0) {
      ellipse(ctx, p.x, p.y, 0.026 * g, 0.026 * g);
      ctx.fillStyle = "#0b2430";
      ctx.fill();
    }
    const r = 0.013 * g;
    ctx.beginPath();
    ctx.moveTo(p.x - r, y - r);
    ctx.lineTo(p.x + r, y + r);
    ctx.moveTo(p.x + r, y - r);
    ctx.lineTo(p.x - r, y + r);
    ctx.lineWidth = Math.max(2 * px, 0.008);
    ctx.strokeStyle = LAB_COLORS.broken;
    ctx.stroke();
    if (i >= REPAIR_SLOTS) return;
    ctx.beginPath();
    ctx.arc(p.x, y, 0.028 * g, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.06, l.repair));
    ctx.lineWidth = Math.max(2.5 * px, 0.01);
    ctx.strokeStyle = LAB_COLORS.repair;
    ctx.stroke();
  });
}

function drawTranscripts(ctx: CanvasRenderingContext2D, scene: CellScene, px: number, g: number) {
  const { lab, flow, still } = scene;
  const frozen = lab.tlBlock > 0.5 || translationActivity(lab) < 0.02;
  for (const p of flow.items) {
    const at = transcriptPoint(lab.domain, p, lab.genes.length, still);
    const wave = still ? 0 : lab.time * 3;
    const viral = p.gene < 0;
    line(ctx, (u) => ({ x: at.x + (u - 0.5) * 0.07 * g, y: at.y + 0.009 * g * Math.sin(u * 11 + p.dice * 6 + (p.stage === "bound" ? 0 : wave)) }), 10);
    ctx.lineWidth = Math.max(1.8 * px, 0.008);
    ctx.strokeStyle = viral ? LAB_COLORS.viral : LAB_COLORS.mrna;
    ctx.stroke();
    if (p.stage !== "bound") continue;
    const x = at.x + (0.06 * p.peptide - 0.03) * g;
    ellipse(ctx, x, at.y, 0.017 * g, 0.014 * g);
    ctx.fillStyle = frozen ? "#5d5a78" : LAB_COLORS.ribosome;
    ctx.fill();
    if (frozen) {
      ctx.beginPath();
      ctx.moveTo(x - 0.006 * g, at.y - 0.008 * g);
      ctx.lineTo(x - 0.006 * g, at.y + 0.008 * g);
      ctx.moveTo(x + 0.006 * g, at.y - 0.008 * g);
      ctx.lineTo(x + 0.006 * g, at.y + 0.008 * g);
      ctx.lineWidth = Math.max(1.5 * px, 0.005);
      ctx.strokeStyle = LAB_COLORS.broken;
      ctx.stroke();
    }
    ctx.fillStyle = LAB_COLORS.peptide;
    for (let k = 0; k < Math.floor(p.peptide * 5); k++) {
      ellipse(ctx, x + 0.005 * g * (k % 2), at.y - (0.02 + k * 0.011) * g, 0.006 * g, 0.006 * g);
      ctx.fill();
    }
  }
}

function drawCapsids(ctx: CanvasRenderingContext2D, lab: CellLab) {
  if (!lab.infection) return;
  const n = lab.infection.stage === "latent" ? 1 : Math.ceil(lab.infection.progress * 18);
  const flat = lab.domain === "prokaryote" ? 0.4 : 0.6;
  ctx.fillStyle = LAB_COLORS.viral;
  for (let k = 0; k < n; k++) {
    const a = k * 2.4;
    const r = 0.45 + 0.4 * ((k * 0.37) % 1);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * flat;
    ctx.beginPath();
    for (let j = 0; j < 6; j++) ctx.lineTo(x + 0.02 * Math.cos((j * Math.PI) / 3), y + 0.02 * Math.sin((j * Math.PI) / 3));
    ctx.closePath();
    ctx.fill();
  }
}
