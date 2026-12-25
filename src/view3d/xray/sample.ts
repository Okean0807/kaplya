import type { AtlasModel } from "../../ui/atlas.ts";
import type { PartId } from "../../ui/xray-parts.ts";
import type { QualityLevel } from "../quality.ts";
import { buildCell } from "./cells.ts";
import { wrapCyst } from "./cyst.ts";
import { Workshop } from "./paint.ts";
import { partsIn } from "./parts.ts";
import { DETAIL } from "./plan.ts";
import { buildThing } from "./thing.ts";

const HUE = 150;

/** A sample for the atlas: made from the textbook alone, no cell of the drop stands behind it. */
export function buildSample(shop: Workshop, m: AtlasModel, level: QualityLevel): { turn?: (seconds: number) => void } {
  const detail = DETAIL[level];
  if (m.type === "thing") return buildThing(shop, { thing: m.look, seed: 7, hue: HUE, complex: m.complex ?? false, detail });
  const cyst = m.cyst ?? false;
  const plan = {
    domain: m.domain, kind: m.kind, hue: HUE, seed: 7, green: m.green ?? false, wall: m.wall ?? false, tail: !cyst && (m.tail ?? false),
    plasmids: m.domain === "eukaryote" ? 0 : 1, ...(m.form === "yeast" ? { scars: 3 } : {}), cyst, biofilm: false, detail,
  };
  buildCell(shop, plan);
  // half-open, so that the sleeper is seen
  if (cyst) wrapCyst(shop, plan)(1);
  return {};
}

export function sampleParts(m: AtlasModel): PartId[] {
  const shop = new Workshop();
  buildSample(shop, m, "low");
  const parts = partsIn(shop.zones);
  shop.dispose();
  return parts;
}
