import type { BloodLook } from "../../ui/blood-look.ts";
import type { BodyState } from "../../ui/xray-rest.ts";
import { buildCell } from "./cells.ts";
import { wrapCyst } from "./cyst.ts";
import { LiveParts, type Anatomy } from "./live.ts";
import type { Workshop } from "./paint.ts";
import type { CellPlan } from "./plan.ts";
import type { Visual } from "./visual.ts";

/** Strokes of the water pump in a second. Salty water draws the water out of the cell, so there is less to pump. */
export const pumpRate = (salt: number) => 0.4 - 0.33 * salt;

/** One cell built in a workshop, with everything in it that follows the model. The section and the flat close-up both show it. */
export class LivingCell {
  private readonly at: Anatomy;
  private readonly live: LiveParts;
  private readonly opening: ((open: number) => void) | null;
  private opened = 0;
  private strokes = 0;

  constructor(shop: Workshop, plan: CellPlan) {
    this.at = buildCell(shop, plan);
    this.live = new LiveParts(shop, this.at, plan.seed, plan.viruses);
    this.opening = plan.cyst ? wrapCyst(shop, plan) : null;
  }

  /** `dt` is 0 while the drop is paused, `real` is the time on the screen; `still` shows the state without movement. */
  update(v: Visual, body: BodyState | null, blood: BloodLook | null, dt: number, real: number, still: boolean) {
    this.live.update(v, dt, real, still);
    if (blood) this.at.blood?.(blood);
    if (!body) return;
    this.at.mates?.(body.mates);
    if (this.at.pump) {
      if (!still) this.strokes += dt * v.pace * pumpRate(body.osmotic);
      this.at.pump(still ? 0.4 : this.strokes);
    }
    if (this.opening) {
      this.opened = still ? body.waking : this.opened + (body.waking - this.opened) * (1 - Math.exp(-real * 5));
      this.opening(this.opened);
    }
  }
}
