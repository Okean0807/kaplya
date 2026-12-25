import type { BloodLook } from "../../ui/blood-look.ts";
import type { CellDetails } from "../../ui/inspect.ts";
import { kindOf } from "../../ui/xray-kind.ts";
import type { PartId } from "../../ui/xray-parts.ts";
import type { Thing } from "../../ui/xray-target.ts";
import type { ThingFacts } from "../../ui/xray-things.ts";
import { buildCell } from "./cells.ts";
import { Workshop } from "./paint.ts";
import { partsIn } from "./parts.ts";
import { planOf } from "./plan.ts";
import { wrapCyst } from "./cyst.ts";
import { buildThing } from "./thing.ts";
import { thingPlanOf } from "./thing-plan.ts";

function listOf(build: (shop: Workshop) => void): PartId[] {
  const shop = new Workshop();
  build(shop);
  const parts = partsIn(shop.zones);
  shop.dispose();
  return parts;
}

/** Parts of the same models without a picture: for a browser that has no WebGL2. */
export const cellParts = (d: CellDetails, blood?: BloodLook | null) =>
  listOf((shop) => {
    const plan = planOf(d, "low", kindOf(d), blood);
    buildCell(shop, plan);
    if (plan.cyst) wrapCyst(shop, plan);
  });

export const thingParts = (t: Thing, facts?: ThingFacts) => listOf((shop) => buildThing(shop, thingPlanOf(t, 1, "low", facts)));
