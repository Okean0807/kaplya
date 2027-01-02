import { buildAlga } from "./alga.ts";
import { buildAmoeba } from "./amoeba.ts";
import { buildArchaeon } from "./archaeon.ts";
import { buildBiofilm } from "./biofilm.ts";
import { buildBlood } from "./blood.ts";
import { isBloodKind } from "../../ui/xray-kind.ts";
import { buildCiliate } from "./ciliate.ts";
import { buildDiatom } from "./diatom.ts";
import { buildFlagellate } from "./flagellate.ts";
import { buildHalo } from "./halo.ts";
import type { Anatomy } from "./live.ts";
import type { Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { buildProkaryote } from "./prokaryote.ts";
import { buildStinger } from "./stinger.ts";
import { buildYeast } from "./yeast.ts";

export function buildCell(shop: Workshop, plan: CellPlan): Anatomy {
  const cell = buildKind(shop, plan);
  return plan.biofilm ? { ...cell, mates: buildBiofilm(shop, plan) } : cell;
}

function buildKind(shop: Workshop, plan: CellPlan): Anatomy {
  if (isBloodKind(plan.kind)) return buildBlood(shop, plan, plan.kind);
  if (plan.kind === "halo") return buildHalo(shop, plan);
  if (plan.kind === "archaeon") return buildArchaeon(shop, plan);
  if (plan.kind === "yeast") return buildYeast(shop, plan);
  if (plan.domain !== "eukaryote") return buildProkaryote(shop, plan);
  if (plan.kind === "amoeba" || plan.kind === "shelled") return buildAmoeba(shop, plan);
  if (plan.kind === "ciliate") return buildCiliate(shop, plan);
  if (plan.kind === "diatom") return buildDiatom(shop, plan);
  if (plan.kind === "alga") return buildAlga(shop, plan);
  if (plan.kind === "stinger") return buildStinger(shop, plan);
  return buildFlagellate(shop, plan);
}
