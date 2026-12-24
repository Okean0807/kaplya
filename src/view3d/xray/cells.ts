import { buildAlga } from "./alga.ts";
import { buildAmoeba } from "./amoeba.ts";
import { buildBiofilm } from "./biofilm.ts";
import { buildCiliate } from "./ciliate.ts";
import { buildDiatom } from "./diatom.ts";
import { buildFlagellate } from "./flagellate.ts";
import type { Anatomy } from "./live.ts";
import type { Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { buildProkaryote } from "./prokaryote.ts";
import { buildStinger } from "./stinger.ts";

export function buildCell(shop: Workshop, plan: CellPlan): Anatomy {
  const cell = buildKind(shop, plan);
  return plan.biofilm ? { ...cell, mates: buildBiofilm(shop, plan) } : cell;
}

function buildKind(shop: Workshop, plan: CellPlan): Anatomy {
  if (plan.domain === "prokaryote") return buildProkaryote(shop, plan);
  if (plan.kind === "amoeba" || plan.kind === "shelled") return buildAmoeba(shop, plan);
  if (plan.kind === "ciliate") return buildCiliate(shop, plan);
  if (plan.kind === "diatom") return buildDiatom(shop, plan);
  if (plan.kind === "alga") return buildAlga(shop, plan);
  if (plan.kind === "stinger") return buildStinger(shop, plan);
  return buildFlagellate(shop, plan);
}
