import { maintenanceFactor } from "../physics/biomass.ts";
import { simRandom } from "../physics/rng.ts";
import { poolCarbon } from "../chemistry/environment.ts";
import { type DeathCause } from "../chemistry/metabolism.ts";
import { sameKind } from "../chemistry/phase21.ts";
import { OXIDATIVE_LETHAL_DAMAGE } from "../chemistry/phase17.ts";
import { hostsBacteriophage } from "../microbial/phage.ts";
import { canMate, encodeTraits, geneticDistance, reproductiveCompatibility, type PackedGenome } from "../genetics/genome.ts";
import {
  reserveCanBuild,
} from "../physiology/model.ts";
import type { World } from "../world.ts";
import { isBloodForm } from "./species22.ts";
import { barren } from "./surgery.ts";
import { GENE_KEYS, MAX_DET, MAX_NECTAR, MAX_SPORES, ROLE_LABEL, ROOTS, SPEC, clamp, cloneGenome, emptyHist, genomeDistance, radiusOf, roleOf } from "./shared.ts";
import { sporeHeight } from "./particles.ts";
import type { Genome, Lineage, Organism, Spore } from "./shared.ts";

/** Phase 13 (A018): minimum fraction of adult structuralC required before a cell may divide. */
export const MATURE_FRACTION = 0.95;

export function reap(w: World) {
  for (const o of w.orgs) {
    if (o.dead) continue;
    const cause = deathCause(w, o);
    if (cause) kill(w, o, cause !== "age", cause);
  }
}

export function reproduce(w: World) {
  let alive = 0;
  for (const o of w.orgs) if (!o.dead) alive++;
  const shares = emptyHist();
  for (const o of w.orgs) if (!o.dead) shares[roleOf(o)]++;
  const eco = w.carryingCapacity();
  const pressure = Math.max(0, (alive - eco * 0.45) / Math.max(40, eco * 0.4));
  w.mated.clear();
  for (const o of w.orgs) {
    if (o.lost && barren(o)) continue;
    if (o.dead || isBloodForm(o.form) || o.dormant || o.physio === "persister" || (o.phys?.damage ?? 0) > 1 || o.nutrientStress > 0.85) continue;
    if (w.mated.has(o.id)) continue;
    const over = alive + w.pending.length - w.birthCap;
    if (over >= 36) break;
    if (over >= 0 && shares[roleOf(o)] / alive > 0.28) continue;
    const scarce = w.producers < 48 && o.photo >= 0.5;
    const rare = scarce ? 0.55 : 1;
    const onHost = o.host >= 0;
    const latchTax = o.latch > 0.55 ? (onHost ? 0.8 : 1.12) : 1;
    // too young, or too hungry even without a single neighbour: the crowd does not have to be counted
    if (o.age < (o.latch > 0.55 ? 6.5 : 5.5) || o.energy < (24 + o.size * 12) * rare * latchTax * (1 + Math.min(pressure, 1.3) * 0.16)) continue;
    const neighbors = w.countNear(o, 42);
    const packed = neighbors * (1 + pressure * 0.2);
    const local = onHost ? Math.min(packed, 3) : packed;
    const threshold = (24 + o.size * 12 + local * 4.5) * rare * latchTax * (1 + Math.min(pressure, 1.3) * 0.16);
    let room = Math.max(4, (o.latch > 0.55 ? 12 : 7) - pressure * 0.85);
    if (scarce) room += 5;
    if (alive > 80 && shares[roleOf(o)] / alive > 0.42) room = Math.max(1.5, room * 0.5);
    const minAge = o.latch > 0.55 ? 6.5 : 5.5;
    if (o.energy < threshold || o.age < minAge || (!onHost && neighbors > room)) continue;
    const targetC = Math.max(1e-12, poolCarbon(o.biomass || 0));
    if (o.structuralC + 1e-12 < targetC * MATURE_FRACTION) continue;
    const childReserveFraction = o.genes?.mode === "fission" ? 0.46 : 0.34;
    if (!reserveCanBuild(childReserveFraction, o.reduced, o.reducedN, o.reducedP, Math.max(1e-12, o.structuralC))) continue;
    const childEnergy = onHost ? Math.max(22, o.energy * 0.4) : o.energy * 0.42;
    o.energy *= onHost ? 0.62 : 0.5;

    if (o.spore > 0.62 && simRandom() < o.spore * 0.82) {
      const born = w.inherit(o, null, w.mutAmp(o));
      launchSpore(w, o, born.traits, born.genes);
      o.children++;
      continue;
    }

    const mate = pickMate(w, o);
    if (mate) {
      w.mated.add(o.id);
      w.mated.add(mate.id);
      const born = w.inherit(o, mate, w.mutAmp(o));
      const child = placeChild(w, o, born.traits, Math.max(o.generation, mate.generation) + 1, childEnergy, born.genes);
      mate.energy = Math.max(8, mate.energy * 0.74);
      o.children++;
      mate.children++;
      const diverged = geneticDistance(born.genes, o.genes) >= SPEC;
      reline(w, child, o, true);
      w.markBirth(child.lineage);
      w.note("birth", "скрещивание");
      if (!diverged && o.lineage !== mate.lineage && w.time - w.lastCross > 12) {
        const na = w.lineages.get(o.lineage)?.name ?? "род";
        const nb = w.lineages.get(mate.lineage)?.name ?? "род";
        w.pushEvent(`Скрещивание: ${na} × ${nb}`);
        w.lastCross = w.time;
      }
      w.pending.push(child);
      continue;
    }

    const child = birthFrom(w, o, childEnergy);
    if (child) {
      o.children++;
      w.markBirth(child.lineage);
      w.note("birth", "деление");
      w.pending.push(child);
    }
  }
}

export function pickMate(w: World, o: Organism): Organism | null  {
  w.ensureGenes(o);
  if (!canMate(o.genes) || o.energy < 42 || o.latch > 0.7) return null;
  w.collect(o.x, o.y, 36 + o.radius, w.near);
  let best: Organism | null = null;
  let bestD = 99;
  for (const n of w.near) {
    if (n.dead || n.id === o.id || n.dormant || n.energy < 36 || n.age < 6 || !sameKind(n, o)) continue;
    if (w.mated.has(n.id) || n.latch > 0.7 || (n.lost && barren(n))) continue;
    w.ensureGenes(n);
    if (!canMate(n.genes)) continue;
    if (Math.abs(n.size - o.size) > 0.48) continue;
    const dist = geneticDistance(o.genes, n.genes);
    const limit = o.lineage === n.lineage ? 0.62 : 0.48;
    if (dist > limit || reproductiveCompatibility(o.genes, n.genes) < 0.4 || dist >= bestD) continue;
    bestD = dist;
    best = n;
  }
  if (!best || simRandom() > 0.62) return null;
  return best;
}

export function deathCause(w: World, o: Organism): DeathCause | null  {
  if (isBloodForm(o.form)) return null;
  if (o.hypoxia > 1) return "hypoxia";
  if (o.osmoticHurt > 1) return "osmoticStress";
  if (o.heatHurt > 1) return "temperature";
  if (o.phHurt > 1) return "pH";
  if ((o.phys?.damage ?? 0) > OXIDATIVE_LETHAL_DAMAGE) return "oxidative";
  // Phase 12 (A016): a persister is a resting cell and has the lifespan of a dormant one
  const span = o.dormant || o.physio === "persister" ? 48 + o.life * 300 : 20 + o.life * 64;
  if (o.energy <= 0) {
    if (o.wound > 0) return "predation";
    if (o.toxinStress > 0.55) return "toxicity";
    if (o.hypoxia > 0.7) return "hypoxia";
    if (o.osmoticHurt > 0.7) return "osmoticStress";
    if (o.heatHurt > 0.7) return "temperature";
    if (o.phHurt > 0.7) return "pH";
    return "starvation";
  }
  if (o.age > span) return "age";
  return null;
}

export function kill(w: World, o: Organism, lysis = false, cause: DeathCause = "starvation") {
  if (o.dead) return;
  w.maybeBank(o);
  o.dead = true;
  const bits = o.radius > 11 ? 3 : 2;
  for (let i = 0; i < bits; i++) {
    if (w.detritus.length >= MAX_DET) break;
    w.detritus.push({
      x: o.x + (simRandom() - 0.5) * o.radius,
      y: o.y + (simRandom() - 0.5) * o.radius,
      vx: (simRandom() - 0.5) * 16,
      vy: (simRandom() - 0.5) * 16,
      e: 8 + o.radius * 0.45,
      life: 36 + simRandom() * 40,
    });
  }
  if (o.photo > 0.4 && w.nectar.length < MAX_NECTAR) {
    w.nectar.push({
      x: o.x,
      y: o.y,
      vx: (simRandom() - 0.5) * 12,
      vy: (simRandom() - 0.5) * 12,
      e: 7,
      life: 8 + simRandom() * 6,
    });
  }
  w.shedGenes(o, lysis);
  releaseBody(w, o);
  const line = w.lineages.get(o.lineage);
  if (line) {
    line.deaths++;
    line.lastDeath = w.extinctionCause(cause, o);
  }
  w.deathSum++;
  w.note("death", cause);
  if (w.time - w.lastDeathNote > 10) {
    w.pushEvent(w.deathLine(cause));
    w.lastDeathNote = w.time;
  }
  w.burst(o.x, o.y, o.hue);
}

export function releaseBody(w: World, o: Organism) {
  // Phase 11: copper held by the cell goes to the detritus pool
  if (o.cu && w.chemicals.lazy) {
    w.chemicals.lazy.books.copperDetritus += o.cu;
    o.cu = 0;
  }
  w.chemicals.bury(Math.max(0, o.structuralC) + Math.max(0, o.reduced), Math.max(0, o.structuralN) + Math.max(0, o.reducedN), Math.max(0, o.structuralP) + Math.max(0, o.reducedP));
  o.structuralC = 0;
  o.structuralN = 0;
  o.structuralP = 0;
  o.reduced = 0;
  o.reducedN = 0;
  o.reducedP = 0;
  const body = (0.0014 + o.photo * 0.0009 + o.radius * 0.00004) * maintenanceFactor(o.radius, radiusOf(0.4));
  w.bury(body * 0.14);
}

export function placeChild(w: World, parent: Organism, g: Genome, generation: number, energy: number, genes?: PackedGenome) {
  const o = w.makeOrg(g, parent.lineage, generation, genes, parent.domain, parent.form);
  o.parentId = parent.id;
  const ang = simRandom() * Math.PI * 2;
  o.x = parent.x + Math.cos(ang) * (parent.radius + 4);
  o.y = parent.y + Math.sin(ang) * (parent.radius + 4);
  o.z = parent.z;
  o.vx = Math.cos(ang) * 14;
  o.vy = Math.sin(ang) * 14;
  o.energy = energy;
  o.minerals = parent.minerals * 0.7;
  o.favored = parent.favored && simRandom() < 0.35;
  // Phase 21: an old save may hold a complex cell with a sleeping bacteriophage; it is not passed on
  if (parent.lysogenic && parent.infection && hostsBacteriophage(parent.domain)) {
    o.infection = {
      genome: { ...parent.infection.genome },
      elapsed: 0,
      lysogenic: true,
    };
    o.lysogenic = true;
  }
  w.contain(o);
  const fraction = parent.genes?.mode === "fission" ? 0.46 : 0.34;
  const childC = Math.min(Math.max(0, parent.reduced), Math.max(0, parent.structuralC) * fraction);
  const childN = Math.min(Math.max(0, parent.reducedN), Math.max(0, parent.structuralN) * fraction);
  const childP = Math.min(Math.max(0, parent.reducedP), Math.max(0, parent.structuralP) * fraction);
  parent.reduced -= childC;
  parent.reducedN -= childN;
  parent.reducedP -= childP;
  if (parent.cu) {
    // Phase 11: the copper a cell holds is shared between parent and child
    o.cu = parent.cu * 0.5;
    parent.cu -= o.cu;
  }
  o.structuralC = childC;
  o.structuralN = childN;
  o.structuralP = childP;
  o.reduced = 0;
  o.reducedN = 0;
  o.reducedP = 0;
  w.burst(o.x, o.y, o.hue);
  return o;
}

export function birthFrom(w: World, parent: Organism, energy?: number) {
  const born = w.inherit(parent, null, w.mutAmp(parent));
  const o = placeChild(w, parent, born.traits, parent.generation + 1, energy ?? Math.max(16, parent.energy * 0.45), born.genes);
  reline(w, o, parent, true);
  return o;
}

export function launchSpore(w: World, parent: Organism, g: Genome, genes?: PackedGenome) {
  if (w.spores.length >= MAX_SPORES) {
    let victim = 0;
    const rank = (p: Spore) => (p.banked ? 2 : 0) + Math.min(p.age / 90, 1.2);
    for (let i = 1; i < w.spores.length; i++) {
      if (rank(w.spores[i]!) < rank(w.spores[victim]!)) victim = i;
    }
    const gone = w.spores[victim];
    if (gone) w.chemicals.bury(gone.carbon || 0, gone.n || 0, gone.p || 0);
    w.spores.splice(victim, 1);
  }
  const ang = simRandom() * Math.PI * 2;
  const spd = 26 + simRandom() * 28;
  const share = (key: "reduced" | "reducedN" | "reducedP") => {
    const bit = Math.max(0, parent[key]) * 0.22;
    parent[key] -= bit;
    return bit;
  };
  const x = parent.x + Math.cos(ang) * (parent.radius + 3);
  const y = parent.y + Math.sin(ang) * (parent.radius + 3);
  w.spores.push({
    x,
    y,
    z: sporeHeight(w, x, y, parent.z),
    vx: Math.cos(ang) * spd,
    vy: Math.sin(ang) * spd,
    e: 8,
    life: 520 + simRandom() * 380,
    age: 0,
    hatch: 40 + simRandom() * 70,
    genome: g,
    origin: cloneGenome(parent),
    lineage: parent.lineage,
    generation: parent.generation + 1,
    banked: false,
    carbon: share("reduced"),
    n: share("reducedN"),
    p: share("reducedP"),
    genes,
    domain: parent.domain,
    ...(parent.form ? { form: parent.form } : {}),
  });
  w.burst(parent.x, parent.y, g.hue);
}

/** @internal world module */
export function reline(w: World, o: Organism, _reference: Genome, announce: boolean) {
  const current = w.lineages.get(o.lineage);
  const proto = current?.proto;
  const dist =
    current?.anchor && o.genes?.a ? geneticDistance(o.genes, current.anchor) : proto ? genomeDistance(o, proto) : 0;
  const compat = current?.anchor && o.genes?.a ? reproductiveCompatibility(o.genes, current.anchor) : 1;
  const far = dist >= 0.48 && compat < 0.62 && (current?.peak ?? 0) >= 8;
  if (far && current && o.genes?.a) {
    let join: Lineage | null = null;
    let joinDist = 0.42;
    for (const line of w.lineages.values()) {
      if (line.id === current.id || line.parent !== current.id || !line.anchor || line.extinct) continue;
      const d = geneticDistance(o.genes, line.anchor);
      if (d < joinDist && reproductiveCompatibility(o.genes, line.anchor) >= 0.5) {
        joinDist = d;
        join = line;
      }
    }
    if (join) {
      o.lineage = join.id;
      return;
    }
  }
  const split = far && w.time - w.lastSpec > 28;
  if (proto && current && !split) {
    const before = roleOf(proto);
    const pull = dist < 0.48 ? 0.055 : 0.012;
    for (const k of GENE_KEYS) proto[k] = clamp(proto[k] * (1 - pull) + o[k] * pull, 0, 1);
    const after = roleOf(proto);
    if (
      before !== after &&
      proto[after] > proto[before] + 0.05 &&
      current.alive >= 4 &&
      w.time - w.lastFace > 30
    ) {
      w.pushEvent(`${current.name} сменил облик: ${ROLE_LABEL[before]} → ${ROLE_LABEL[after]}`);
      w.lastFace = w.time;
    }
    return;
  }
  const say = announce && (current?.peak ?? 0) >= 8 && w.time - w.lastSpec > 20;
  const parentId = o.lineage;
  const id = foundLineage(w, o, o.generation, say, parentId, o.genes);
  o.lineage = id;
  const born = w.lineages.get(id);
  if (born) o.hue = born.hue;
}

export function foundLineage(w: World, g: Genome, generation: number, announce: boolean, parent: number | null, anchor?: PackedGenome) {
  const id = w.nextLineage++;
  let hue = g.hue;
  if (announce) {
    const shift = 22 + simRandom() * 28;
    hue = (hue + (simRandom() < 0.5 ? -shift : shift) + 360) % 360;
  }
  const root = ROOTS[Math.floor(hue / (360 / ROOTS.length)) % ROOTS.length]!;
  const name = `${root}-${w.nameSerial++}`;
  const proto = cloneGenome(g);
  proto.hue = hue;
  const from = parent != null ? w.lineages.get(parent) : undefined;
  w.lineages.set(id, {
    id,
    name,
    hue,
    proto,
    peak: 0,
    alive: 0,
    generation,
    extinct: false,
    parent: from ? parent : null,
    born: w.time,
    births: 0,
    deaths: 0,
    anchor: anchor ?? encodeTraits(proto),
    extinctAt: 0,
    extinctCause: "",
    lastDeath: "",
  });
  if (announce) {
    w.lastSpec = w.time;
    const role = ROLE_LABEL[roleOf(proto)];
    w.pushEvent(from ? `Новый вид: ${name} от ${from.name}, ${role}` : `Новый вид: ${name}, ${role}`);
    if (w.protocolLock) w.note("speciation", name);
  }
  return id;
}

/** @internal world module */
export function ancestryOf(w: World, lineageId: number) {
  const names: string[] = [];
  let id: number | null = w.lineages.get(lineageId)?.parent ?? null;
  let guard = 0;
  while (id != null && guard++ < 40) {
    const line = w.lineages.get(id);
    if (!line) break;
    names.push(line.name);
    id = line.parent;
  }
  names.reverse();
  return names.length > 0 ? names.join(" → ") : "основатель";
}

export function pruneLineages(w: World) {
  if (w.lineages.size < 160) return;
  const keep = new Set<number>();
  const hold = (start: number) => {
    let id: number | null = start;
    let guard = 0;
    while (id != null && guard++ < 40 && !keep.has(id)) {
      keep.add(id);
      id = w.lineages.get(id)?.parent ?? null;
    }
  };
  if (w.highlightLineage != null) hold(w.highlightLineage);
  for (const l of w.lineages.values()) {
    if (l.alive > 0 || w.time - l.born < 640) hold(l.id);
  }
  for (const id of w.lineages.keys()) {
    if (keep.has(id)) continue;
    const line = w.lineages.get(id);
    if (line && w.phylogeny.length < 240) {
      w.phylogeny.push({
        lineageId: line.id,
        parentLineageId: line.parent,
        generation: line.generation,
        name: line.name,
        extinct: line.extinct,
        extinctCause: line.extinctCause,
      });
    }
    w.lineages.delete(id);
  }
}
