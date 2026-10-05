import { LOCI, cloneGenome, locusIndex, present, type Locus, type MobileElement, type PackedGenome, type RngLike } from "./genome.ts";

export type TransferKind = "transform" | "conjugate" | "transduce" | "vesicle";

export type TransductionPacket = {
  locus: Locus;
  allele: number;
  phageTag: string;
};

/** One locus, not the whole genome. Integration fails if the allele is already the same. */
export function transferAllele(recipient: PackedGenome, locus: Locus, value: number, _kind: TransferKind) {
  const i = locusIndex(locus);
  const genome = cloneGenome(recipient);
  if (i < 0) return { genome, ok: false as const };
  const prev = present(genome, i) ? (genome.a[i] ?? 0) : 0;
  const blended = Math.max(0, Math.min(1, prev * 0.34 + value * 0.66));
  if (Math.abs(blended - prev) < 0.04) return { genome, ok: false as const };
  genome.a[i] = blended;
  genome.on |= 1 << i;
  return { genome, ok: true as const, locus, previous: prev, next: blended };
}

export function conjugateMobile(recipient: PackedGenome, donor: PackedGenome, rng: RngLike): PackedGenome {
  if (donor.mobile.length === 0) return recipient;
  const m = donor.mobile[Math.floor(rng.next() * donor.mobile.length)]!;
  if (rng.next() > m.transfer) return recipient;
  if (recipient.mobile.some((x) => x.id === m.id)) return recipient;
  const genome = cloneGenome(recipient);
  genome.mobile.push({ ...m });
  return genome;
}

/** Foundation only. There is no phage life cycle here. */
export function transduce(recipient: PackedGenome, packet: TransductionPacket) {
  return transferAllele(recipient, packet.locus, packet.allele, "transduce");
}

export function addMobile(g: PackedGenome, element: MobileElement): PackedGenome {
  const genome = cloneGenome(g);
  if (!genome.mobile.some((m) => m.id === element.id)) genome.mobile.push({ ...element });
  return genome;
}

export function locusName(i: number): Locus | "unknown" {
  return LOCI[i] ?? "unknown";
}
