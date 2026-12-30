import { poolCarbon } from "../chemistry/environment.ts";
import { simRandom } from "../physics/rng.ts";
import {
  captureProbability,
  encounterWeight,
  partitionMeal,
} from "../ecology/foodweb.ts";
import type { World } from "../world.ts";
import { SoftContact } from "./contact.ts";
import { MAX_PUFFS, asEco, edibility } from "./shared.ts";
import { PUFF_VENOM } from "./organisms.ts";
import type { Organism, Spore } from "./shared.ts";
import { lacks, shareLeft, unarmed } from "./surgery.ts";

/** Working memory of one call of `resolvePairs`; empty between steps, so nothing of it belongs in a save. */
const soft = new SoftContact();

/** A082: the share of a bite in water that the eater keeps; the rest goes back to the water. Blood keeps 0.42. */
export const MEAL_KEPT = 0.6;
/** A082: how long an eater in water digests before the next bite, s. Blood keeps 0.5. */
export const MEAL_PAUSE = 0.8;
/** A082: a prey with less than this share of its grown body is dead. */
export const BODY_LIMIT = 0.12;
/** A083: below this many algae each one is harder to find. */
export const REFUGE_BELOW = 24;
/** A084: how strong a stinging cloud is in water. At 1 the clouds killed half of the first algae within half a minute. */
export const PUFF_POWER = 0.1;

/** A083: how much of its appetite an eater can still satisfy when algae are few. */
export const refuge = (algae: number) => Math.min(1, (algae / REFUGE_BELOW) ** 2);

/** A082: a bite that the reserve cannot fill takes the rest from the body. Matter only moves from the body to the reserve. */
export function openBody(prey: Organism, want: number) {
  if (prey.reduced >= want || prey.structuralC <= 0) return;
  const need = Math.min(prey.structuralC, want - Math.max(0, prey.reduced));
  const share = need / prey.structuralC;
  const n = prey.structuralN * share;
  const p = prey.structuralP * share;
  prey.structuralC -= need;
  prey.structuralN -= n;
  prey.structuralP -= p;
  prey.reduced += need;
  prey.reducedN += n;
  prey.reducedP += p;
  if (prey.structuralC < poolCarbon(prey.biomass) * BODY_LIMIT) prey.energy = Math.min(prey.energy, 0.01);
}

export function resolvePairs(w: World, dt: number) {
  soft.begin();
  for (const a of w.orgs) {
    if (a.dead) continue;
    const reach = a.radius + 28;
    w.collect(a.x, a.y, reach, w.near);
    for (const b of w.near) {
      if (b.dead || b.id <= a.id) continue;
      if (a.host === b.id || b.host === a.id) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const contact = a.radius + b.radius;
      // far apart by a safe margin: nothing below can act, and the exact distance is slow
      if (dx * dx + dy * dy > contact * contact * 1.33) continue;
      const dist = Math.hypot(dx, dy) || 0.001;
      if (dist < contact * 1.15) trade(w, a, b, dist, contact, dt);
      if (dist >= contact) continue;
      const eAB = a.lost && unarmed(a) ? 0 : edibility(a, b);
      const eBA = b.lost && unarmed(b) ? 0 : edibility(b, a);
      const eating = eAB > 0.3 || eBA > 0.3;
      const aHungry = a.energy < 60;
      const bHungry = b.energy < 60;
      let aAtt = eAB >= eBA;
      if (aAtt && !aHungry && bHungry && eBA > 0.3) aAtt = false;
      if (!aAtt && !bHungry && aHungry && eAB > 0.3) aAtt = true;
      const attacker = aAtt ? a : b;
      const attackerHungry = attacker === a ? aHungry : bHungry;
      if (dist < contact * 0.98 && eating && attackerHungry && attacker.sated < 0.4) {
        const prey = aAtt ? b : a;
        const e = aAtt ? eAB : eBA;
        let dps = e * (6.4 + attacker.radius * 0.35);
        if (prey.photo >= 0.45 && w.producers < 40) dps *= w.blood ? 0.35 + w.producers / 70 : refuge(w.producers);
        if (attacker.cuts) dps *= shareLeft(attacker, "feeder") * shareLeft(attacker, "weapon");
        const flow = w.flowAt(attacker.x, attacker.y);
        const enc = encounterWeight(
          Math.max(0, dist - contact),
          Math.hypot(attacker.vx, attacker.vy) / 70,
          Math.hypot(flow.x, flow.y),
        );
        const cap = captureProbability(asEco(attacker), asEco(prey));
        const scale = (0.55 + 0.45 * cap) * (0.65 + 0.35 * enc);
        const want = dps * 0.5 * 0.000045 * scale;
        if (!w.blood) openBody(prey, want);
        const avail = Math.max(0, prey.reduced);
        const takeC = Math.min(avail, want);
        if (takeC > 1e-12 && avail > 0) {
          const share = takeC / avail;
          const takeN = Math.max(0, prey.reducedN) * share;
          const takeP = Math.max(0, prey.reducedP) * share;
          prey.reduced -= takeC;
          prey.reducedN -= takeN;
          prey.reducedP -= takeP;
          const meal = partitionMeal(takeC, (w.blood ? 0.42 : MEAL_KEPT) + attacker.hunt * 0.15);
          const keptFrac = meal.kept / takeC;
          attacker.reduced += meal.kept;
          attacker.reducedN += takeN * keptFrac;
          attacker.reducedP += takeP * keptFrac;
          w.chemicals.bury(meal.waste, takeN * (1 - keptFrac), takeP * (1 - keptFrac));
          const energy = takeC / 0.000045;
          prey.energy -= energy;
          attacker.energy = Math.min(90, attacker.energy + energy * 0.9);
          attacker.sated = w.blood ? 0.5 : MEAL_PAUSE;
          w.predationSum += takeC;
          w.activity?.ate(attacker, prey.id, w.time);
        }
        // A082: an empty bite leaves no wound and no sparks
        const bitten = takeC > 1e-12 || Boolean(w.blood);
        if (bitten) prey.wound = 2.2;
        if (prey.venom > 0.35 && !(prey.lost && lacks(prey, "weapon"))) {
          attacker.energy -= prey.venom * (4.2 + prey.radius * 0.15) * dt * (prey.cuts ? shareLeft(prey, "weapon") : 1);
          puff(w, prey.x, prey.y, prey.venom);
        }
        if (simRandom() < dt * 2.2 && bitten) w.burst(prey.x, prey.y, prey.hue);
      } else if (dist < contact) {
        if (a.venom > 0.6 && a.venom > b.venom + 0.15 && !(a.lost && lacks(a, "weapon"))) {
          const sting = a.venom * 1.45 * dt * (1 - b.armor * 0.45) * (a.cuts ? shareLeft(a, "weapon") : 1);
          b.energy -= sting;
          b.wound = Math.max(b.wound, 1.2);
          puff(w, b.x, b.y, a.venom * 0.7);
        } else if (b.venom > 0.6 && b.venom > a.venom + 0.15 && !(b.lost && lacks(b, "weapon"))) {
          const sting = b.venom * 1.45 * dt * (1 - a.armor * 0.45) * (b.cuts ? shareLeft(b, "weapon") : 1);
          a.energy -= sting;
          a.wound = Math.max(a.wound, 1.2);
          puff(w, a.x, a.y, b.venom * 0.7);
        }
      }
      const minDist = contact * (eating ? 0.58 : 0.9);
      if (dist < minDist) soft.press(a, b, dx, dy, minDist, dt);
    }
  }
  soft.settle(dt);
}

export function trade(w: World, a: Organism, b: Organism, dist: number, contact: number, dt: number) {
  if (dist > contact * 1.15) return;
  const light = w.lightAt((a.x + b.x) / 2, (a.y + b.y) / 2);
  if (a.sip > 0.4 && b.sip > 0.4 && a.photo > 0.32 && b.photo > 0.32) {
    const gift = light * 1.35 * dt;
    a.energy = Math.min(90, a.energy + gift);
    b.energy = Math.min(90, b.energy + gift);
  }
  const sip = (guest: Organism, host: Organism) => {
    if (guest.sip < 0.45 || guest.photo > 0.48 || host.photo < 0.45 || host.energy < 16) return;
    const pull = (0.65 + guest.sip) * dt;
    host.energy -= pull * 0.5;
    guest.energy = Math.min(90, guest.energy + pull);
    w.activity?.sipped(guest, host.id, w.time);
    if (guest.minerals > 0.2) host.minerals = Math.min(1, host.minerals + dt * 0.035);
    // Phase 15 (A020): material C/N/P exudate transfer from phototroph host to sip guest (closed via bury).
    const availC = Math.max(0, host.reduced);
    const wantC = pull * 0.00003;
    const takeC = Math.min(availC * 0.25, wantC);
    if (takeC > 1e-12 && availC > 0) {
      const share = takeC / availC;
      const takeN = Math.max(0, host.reducedN) * share;
      const takeP = Math.max(0, host.reducedP) * share;
      host.reduced -= takeC;
      host.reducedN -= takeN;
      host.reducedP -= takeP;
      const meal = partitionMeal(takeC, 0.65 + guest.sip * 0.15);
      const keptFrac = meal.kept / takeC;
      guest.reduced += meal.kept;
      guest.reducedN += takeN * keptFrac;
      guest.reducedP += takeP * keptFrac;
      w.chemicals.bury(meal.waste, takeN * (1 - keptFrac), takeP * (1 - keptFrac));
    }
  };
  sip(a, b);
  sip(b, a);
  if (dist < contact * 1.02) w.maybeConjugate(a, b, dt);
}

export function puff(w: World, x: number, y: number, venom: number) {
  if (venom < PUFF_VENOM || w.puffs.length >= MAX_PUFFS) return;
  if (simRandom() > 0.35) return;
  const life = 1.15;
  w.puffs.push({ x, y, r: 20 + venom * 16, power: (5 + venom * 7) * (w.blood ? 1 : PUFF_POWER), life, max: life });
}

export function forage(w: World, dt: number) {
  for (const o of w.orgs) {
    if (o.dead || o.host >= 0 || o.dormant) continue;
    if (o.sated > 0) o.sated -= dt;
    if (o.lost && lacks(o, "feeder")) continue;
    if (o.photo > 0.25 && o.minerals < 0.92) {
      const m = w.nearestIn(w.moteMap, o.x, o.y, o.radius + 16);
      if (m) {
        o.minerals = Math.min(1, o.minerals + 0.55);
        o.energy = Math.min(90, o.energy + 1.5);
        m.life = 0;
        w.burst(m.x, m.y, 58);
      }
    }
    if (o.sated <= 0 && (o.filter > 0.22 || (o.venom > 0.55 && o.hunt > 0.3))) {
      const m = w.nearestIn(w.planMap, o.x, o.y, o.radius + (o.venom > 0.6 ? 28 : 18));
      if (m) {
        const bite = o.filter > 0.22 ? o.filter : 0.35;
        const reach = o.venom > 0.6 ? 1.15 : 1;
        o.energy = Math.min(90, o.energy + m.e * (0.8 + bite) * reach);
        o.sated = o.venom > 0.55 ? 0.45 : 0.85;
        m.life = 0;
        w.activity?.ate(o, -1, w.time);
        w.burst(m.x, m.y, 186);
      }
    } else if (o.sated <= 0 && o.graze > 0.55 && o.venom < 0.4 && simRandom() < 0.35) {
      const m = w.nearestIn(w.planMap, o.x, o.y, o.radius + 10);
      if (m) {
        o.energy = Math.min(90, o.energy + m.e * o.graze * 0.45);
        o.sated = 0.7;
        m.life = 0;
        w.activity?.ate(o, -1, w.time);
      }
    }
    if (o.sated <= 0 && o.sip > 0.28) {
      const m = w.nearestIn(w.necMap, o.x, o.y, o.radius + 14);
      if (m) {
        o.energy = Math.min(90, o.energy + m.e * (0.7 + o.sip));
        o.sated = 0.4;
        m.life = 0;
        w.activity?.ate(o, -1, w.time);
        w.burst(m.x, m.y, 326);
      }
    } else if (o.graze > 0.55 || o.photo > 0.7) {
      const m = w.nearestIn(w.necMap, o.x, o.y, o.radius + 10);
      if (m) {
        o.energy = Math.min(90, o.energy + m.e * 0.45);
        m.life = 0;
        w.activity?.ate(o, -1, w.time);
      }
    }
    if (o.scavenge > 0.28 || o.filter > 0.6) {
      const m = w.nearestIn(w.detMap, o.x, o.y, o.radius + 14);
      if (m) {
        const k = o.scavenge > o.filter ? o.scavenge : o.filter * 0.4;
        o.energy = Math.min(90, o.energy + m.e * k * 0.95);
        m.life = 0;
        w.activity?.ate(o, -1, w.time);
        w.burst(m.x, m.y, o.hue);
      }
    }
    if (o.sated <= 0 && (o.scavenge > 0.35 || o.filter > 0.5 || o.graze > 0.7)) {
      let best: Spore | null = null;
      let bestD = o.radius + 12;
      for (const s of w.spores) {
        if (s.life <= 0 || s.age < 36) continue;
        if (s.banked && o.scavenge < 0.94) continue;
        const d = Math.hypot(s.x - o.x, s.y - o.y);
        if (d < bestD) {
          best = s;
          bestD = d;
        }
      }
      if (best) {
        const carbon = Math.max(0, best.carbon || 0);
        if (carbon > 0) {
          const meal = partitionMeal(carbon, 0.4 + o.scavenge * 0.15);
          const keptFrac = meal.kept / carbon;
          o.reduced += meal.kept;
          o.reducedN += Math.max(0, best.n || 0) * keptFrac;
          o.reducedP += Math.max(0, best.p || 0) * keptFrac;
          w.chemicals.bury(meal.waste, Math.max(0, best.n || 0) * (1 - keptFrac), Math.max(0, best.p || 0) * (1 - keptFrac));
        } else w.chemicals.bury(0, best.n || 0, best.p || 0); // a spore may hold nitrogen and phosphorus without any carbon
        best.carbon = 0;
        best.n = 0;
        best.p = 0;
        o.energy = Math.min(90, o.energy + (8 + best.e) * 0.85);
        o.sated = 1.6;
        best.life = 0;
        w.activity?.ate(o, -1, w.time);
        w.burst(best.x, best.y, best.genome.hue);
      }
    }
    void dt;
  }
  w.motes = w.motes.filter((m) => m.life > 0);
  w.detritus = w.detritus.filter((m) => m.life > 0);
  w.plankton = w.plankton.filter((m) => m.life > 0);
  w.nectar = w.nectar.filter((m) => m.life > 0);
  w.spores = w.spores.filter((m) => m.life > 0);
}
