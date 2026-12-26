import { simRandom } from "../physics/rng.ts";
import { geneticDistance, locusIndex, type Locus } from "../genetics/genome.ts";
import { conjugateMobile, transferAllele, type TransferKind } from "../genetics/transfer.ts";
import { hostsBacteriophage } from "../microbial/phage.ts";
import type { World } from "../world.ts";
import { CX, CY, MAX_PARCELS, cloneGenome, edibility, genomeDistance, pickFragment, surplusGene, traitLabel } from "./shared.ts";
import type { GeneParcel, Genome, HgtKind, Organism, ParcelKind } from "./shared.ts";

export function maybeConjugate(w: World, a: Organism, b: Organism, dt: number) {
  if (a.dormant || b.dormant) return;
  if (edibility(a, b) > 0.72 || edibility(b, a) > 0.72) return;
  const rate = 0.08 * w.mutation * (0.45 + (a.mutate + b.mutate) * 0.45);
  if (simRandom() > rate * dt) return;
  const donor = a.mutate + simRandom() * 0.12 >= b.mutate ? a : b;
  const recip = donor === a ? b : a;
  w.ensureGenes(donor);
  w.ensureGenes(recip);
  const gene = surplusGene(donor, recip, {
    armor: w.touchingToxin(recip) ? 0.42 : 0,
    photo: w.lightAt(recip.x, recip.y) > 0.55 ? 0.22 : 0,
  });
  if (!gene) return;
  const alike = Math.exp(-0.7 * geneticDistance(donor.genes, recip.genes));
  if (simRandom() > 0.78 * alike) return;
  const at = locusIndex(gene as Locus);
  const value = at >= 0 ? (donor.genes.a[at] ?? donor[gene]) : donor[gene];
  const moved = integrate(w, recip, gene, value, donor.lineage, donor.hue, "conjugate", gene);
  if (!moved) return;
  recip.genes = conjugateMobile(recip.genes, donor.genes, w.geneRng());
  donor.energy = Math.max(2, donor.energy - 1.05);
  if (w.pili.length > 18) w.pili.shift();
  w.pili.push({
    x1: donor.x,
    y1: donor.y,
    x2: recip.x,
    y2: recip.y,
    life: 0.7,
    max: 0.7,
    hue: donor.hue,
  });
}

export function shedGenes(w: World, o: Organism, lysis: boolean) {
  if (simRandom() < 0.62) spawnParcel(w, o, "dna", 7 + simRandom() * 5, 0.45);
  const phage = lysis ? 0.3 : 0.05;
  if (simRandom() < phage && hostsBacteriophage(o.domain)) spawnParcel(w, o, "phage", 5.5 + simRandom() * 3, 1.15);
}

export function spawnParcel(w: World, o: Organism, kind: ParcelKind, life: number, speed: number) {
  if (w.parcels.length >= MAX_PARCELS) w.parcels.shift();
  const gene = pickFragment(o);
  w.ensureGenes(o);
  const locus = gene as Locus;
  const at = locusIndex(locus);
  const allele = at >= 0 ? (o.genes.a[at] ?? o[gene]) : o[gene];
  const ang = simRandom() * Math.PI * 2;
  const spd = (10 + simRandom() * 16) * speed;
  w.parcels.push({
    x: o.x + Math.cos(ang) * (o.radius + 3),
    y: o.y + Math.sin(ang) * (o.radius + 3),
    vx: Math.cos(ang) * spd + o.vx * 0.25,
    vy: Math.sin(ang) * spd + o.vy * 0.25,
    life,
    max: life,
    kind,
    gene,
    value: o[gene],
    donor: cloneGenome(o),
    donorLineage: o.lineage,
    hue: o.hue,
    locus: gene,
    allele,
  });
}

export function competence(w: World, o: Organism) {
  let c = 0.04 + o.mutate * 0.05;
  if (o.energy < 30) c += 0.3;
  if (o.scavenge > 0.45) c += 0.1;
  if (w.temp > 1.22 || w.temp < 0.78) c += 0.12;
  if (w.touchingToxin(o)) c += 0.4 * (1 - o.armor * 0.35);
  return Math.min(0.92, c);
}

export function tickParcels(w: World, dt: number) {
  for (const parcel of w.parcels) {
    const flow = w.flowAt(parcel.x, parcel.y);
    parcel.vx += flow.x * dt * 0.8 + (simRandom() - 0.5) * 10 * dt;
    parcel.vy += flow.y * dt * 0.8 + (simRandom() - 0.5) * 10 * dt;
    parcel.vx *= 0.985;
    parcel.vy *= 0.985;
    parcel.x += parcel.vx * dt;
    parcel.y += parcel.vy * dt;
    if (!w.contains(parcel.x, parcel.y, 6)) {
      const dx = parcel.x - CX;
      const dy = parcel.y - CY;
      const d = Math.hypot(dx, dy) || 1;
      const a = Math.atan2(dy, dx);
      const max = w.membraneRadius(a) - 8;
      parcel.x = CX + (dx / d) * max;
      parcel.y = CY + (dy / d) * max;
    }
    let decay = 1;
    if (parcel.kind === "dna") decay += Math.max(0, w.temp - 1) * 0.9 - w.chemistry * 0.15;
    parcel.life -= dt * decay;
  }

  if (w.parcels.length > 0) {
    for (const o of w.orgs) {
      if (o.dead || o.dormant) continue;
      for (const parcel of w.parcels) {
        if (parcel.life <= 0) continue;
        const reach = o.radius + (parcel.kind === "phage" ? 7 : 5);
        const dx = parcel.x - o.x;
        const dy = parcel.y - o.y;
        // the exact distance is slow: skip it when the parcel is out of reach by a safe margin
        if (dx * dx + dy * dy > reach * reach * 1.01) continue;
        if (Math.hypot(dx, dy) > reach) continue;
        if (tryUptake(w, o, parcel, dt)) {
          parcel.life = 0;
          break;
        }
      }
    }
  }
  if (w.parcels.length > 0) w.parcels = w.parcels.filter((p) => p.life > 0);
}

export function tryUptake(w: World, o: Organism, parcel: GeneParcel, dt: number) {
  const dist = genomeDistance(parcel.donor, o);
  if (parcel.donorLineage === o.lineage && dist < 0.08) return false;
  if (parcel.kind === "dna") {
    const rate = competence(w, o) * 1.7 * w.mutation;
    if (simRandom() > rate * dt) return false;
    if (simRandom() > Math.exp(-3.6 * dist)) return simRandom() < 0.7;
    return integrate(w, o, parcel.gene, parcel.allele ?? parcel.value, parcel.donorLineage, parcel.hue, "transform", parcel.locus);
  }
  if (parcel.kind === "phage") {
    if (dist > 0.72 || !hostsBacteriophage(o.domain)) return false;
    const rate = (1 - dist / 0.72) * 2.4 * w.mutation;
    if (simRandom() > rate * dt) return false;
    o.energy = Math.max(1, o.energy - 0.7);
    integrate(w, o, parcel.gene, parcel.allele ?? parcel.value, parcel.donorLineage, parcel.hue, "transduce", parcel.locus);
    return true;
  }
  const rate = 1.6 * Math.exp(-0.85 * dist) * (0.45 + o.mutate * 0.3) * w.mutation;
  if (simRandom() > rate * dt) return false;
  return integrate(w, o, parcel.gene, parcel.allele ?? parcel.value, parcel.donorLineage, parcel.hue, "vesicle", parcel.locus);
}

export function integrate(w: World, o: Organism,
    gene: keyof Genome,
    value: number,
    donorLineage: number,
    hue: number,
    kind: HgtKind,
    locus?: string,) {
  w.ensureGenes(o);
  const name = (locus && locusIndex(locus as Locus) >= 0 ? locus : gene) as Locus;
  const kindName: TransferKind = kind === "parasite" || kind === "conjugate" ? "conjugate" : kind === "transduce" ? "transduce" : kind === "vesicle" ? "vesicle" : "transform";
  const moved = transferAllele(o.genes, name, value, kindName);
  if (!moved.ok) return false;
  o.genes = moved.genome;
  w.paintPhenotype(o, w.expressionAt(o));
  o.energy = Math.max(1, o.energy - 0.35);
  w.hgtCounts[kind]++;
  announceHgt(w, o, donorLineage, gene, kind);
  w.burst(o.x, o.y, hue);
  return true;
}

export function announceHgt(w: World, recipient: Organism, donorLineage: number, gene: keyof Genome, kind: HgtKind) {
  if (w.time - w.hgtClock[kind] < 11) return;
  w.hgtClock[kind] = w.time;
  w.lastHgt = w.time;
  const rn = w.lineages.get(recipient.lineage)?.name ?? "клетка";
  const dn = w.lineages.get(donorLineage)?.name ?? "чужой";
  const label = traitLabel(gene);
  const same = donorLineage === recipient.lineage;
  const text = same
    ? kind === "transform"
      ? `Трансформация внутри ${rn}: ген «${label}»`
      : kind === "conjugate"
        ? `Конъюгация внутри ${rn}: ген «${label}»`
        : kind === "transduce"
          ? `Трансдукция внутри ${rn}: ген «${label}»`
          : `Везикула внутри ${rn}: ген «${label}»`
    : kind === "transform"
      ? `Трансформация: ${rn} встроил «${label}» из ДНК ${dn}`
      : kind === "conjugate"
        ? `Конъюгация: ${dn} → ${rn}, ген «${label}»`
        : kind === "transduce"
          ? `Трансдукция: фаг внёс «${label}» из ${dn} в ${rn}`
          : `Везикула: ${rn} принял «${label}» от ${dn}`;
  w.pushEvent(text);
}

export function fadePili(w: World, dt: number) {
  for (const pilus of w.pili) pilus.life -= dt;
  if (w.pili.length > 0) w.pili = w.pili.filter((p) => p.life > 0);
}
