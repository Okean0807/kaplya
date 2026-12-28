import type { World } from "../world.ts";
import type { Organism } from "./shared.ts";

/**
 * What each cell really did in the last step (Phase 24). The model only writes here and never reads: no formula, no random number and
 * no save depends on it. It is off (`world.activity === null`) until a view asks for it. Rates are amounts of the last step per second.
 */
export type CellFlow = {
  /** Paid energy rates of the last step: light, dissolved food, breathing. */
  photo: number;
  food: number;
  breath: number;
  /** What the cell gave to the water (+) or took from it (-) in all, pool units per second. In the light an alga gives O₂ and takes CO₂. */
  oxygen: number;
  carbon: number;
  /** Pool units per second. */
  drug: number;
  slime: number;
  copper: number;
  /** The slime around the cell holds copper. */
  shield: boolean;
  /** Minerals set free from dead matter by this decomposer, pool units per second. */
  minerals: number;
  /** World time of the last mouthful, -1 if none; the prey, or -1 for a grain of food. */
  ateAt: number;
  prey: number;
  /** World time of the last sip from a neighbour or a host, and who gave it. */
  sipAt: number;
  giver: number;
  /** World time of the last own step of the cell. */
  at: number;
};

const idle = (): CellFlow => ({ photo: 0, food: 0, breath: 0, oxygen: 0, carbon: 0, drug: 0, slime: 0, copper: 0, shield: false, minerals: 0, ateAt: -1, prey: -1, sipAt: -1, giver: -1, at: -1 });

export class ActivityBook {
  private readonly flows = new Map<number, CellFlow>();
  private readonly spare: CellFlow[] = [];

  read(id: number): CellFlow | undefined {
    return this.flows.get(id);
  }

  /** The record of a cell, made on its first use. */
  of(id: number): CellFlow {
    let f = this.flows.get(id);
    if (!f) {
      f = this.spare.pop() ?? idle();
      this.flows.set(id, f);
    }
    return f;
  }

  ate(o: Organism, prey: number, time: number) {
    const f = this.of(o.id);
    f.ateAt = time;
    f.prey = prey;
  }

  sipped(o: Organism, giver: number, time: number) {
    const f = this.of(o.id);
    f.sipAt = time;
    f.giver = giver;
  }

  /** Records of the cells that are gone return to the pool. */
  sweep(orgs: readonly Organism[], time: number) {
    if (this.flows.size <= orgs.length) return;
    for (const o of orgs) if (!o.dead) this.of(o.id).at = time;
    for (const [id, f] of this.flows) {
      if (f.at === time) continue;
      this.flows.delete(id);
      this.spare.push(Object.assign(f, BLANK));
    }
  }

  /** Dead matter turned into minerals in this step, shared among the decomposers by their mass, as the model speeds it up by their mass. */
  mineralized(w: World, amount: number, decomposers: number, dt: number) {
    for (const o of w.orgs) {
      if (o.dead) continue;
      const f = this.flows.get(o.id);
      if (f) f.minerals = decomposers > 0 && o.scavenge > 0.35 && dt > 0 ? (amount * (o.biomass || 0)) / decomposers / dt : 0;
    }
  }
}

const BLANK: Readonly<CellFlow> = idle();
