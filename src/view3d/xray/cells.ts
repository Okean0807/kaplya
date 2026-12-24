import { buildAmoeba } from "./amoeba.ts";
import { buildCiliate } from "./ciliate.ts";
import { buildDiatom } from "./diatom.ts";
import { buildEukaryote } from "./eukaryote.ts";
import type { Anatomy } from "./live.ts";
import type { Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import { buildProkaryote } from "./prokaryote.ts";

export function buildCell(shop: Workshop, plan: CellPlan): Anatomy {
  if (plan.domain === "prokaryote") return buildProkaryote(shop, plan);
  if (plan.kind === "amoeba" || plan.kind === "shelled") return buildAmoeba(shop, plan);
  if (plan.kind === "ciliate") return buildCiliate(shop, plan);
  if (plan.kind === "diatom") return buildDiatom(shop, plan);
  return buildEukaryote(shop, plan);
}
