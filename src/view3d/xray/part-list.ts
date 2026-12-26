import type { BloodLook } from "../../ui/blood-look.ts";
import type { CellDetails } from "../../ui/inspect.ts";
import { kindOf } from "../../ui/xray-kind.ts";
import type { PartId } from "../../ui/xray-parts.ts";
import type { Thing } from "../../ui/xray-target.ts";
import type { ThingFacts } from "../../ui/xray-things.ts";
import { buildCell } from "./cells.ts";
import { LiveParts } from "./live.ts";
import { Workshop } from "./paint.ts";
import { partsIn } from "./parts.ts";
import { planOf } from "./plan.ts";
import { wrapCyst } from "./cyst.ts";
import { buildThing } from "./thing.ts";
import { thingPlanOf } from "./thing-plan.ts";

function listOf(build: (shop: Workshop) => void, gone?: readonly PartId[]): PartId[] {
  const shop = new Workshop(gone);
  build(shop);
  const parts = partsIn(shop.zones);
  shop.dispose();
  return parts;
}

/** Parts of the same models without a picture: for a browser that has no WebGL2. */
export const cellParts = (d: CellDetails, blood?: BloodLook | null) => {
  const plan = planOf(d, "low", kindOf(d), blood);
  return listOf((shop) => {
    const at = buildCell(shop, plan);
    if (plan.viruses) new LiveParts(shop, at, plan.seed, plan.viruses);
    if (plan.cyst) wrapCyst(shop, plan);
  }, plan.lost);
};

export const thingParts = (t: Thing, facts?: ThingFacts) => listOf((shop) => buildThing(shop, thingPlanOf(t, 1, "low", facts)));
