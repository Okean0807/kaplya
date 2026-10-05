import type { CellContact, ContactKind } from "./types.ts";

/** Conjugation and sticking need a touch. A dissolved signal does not. */
export function needsContact(kind: ContactKind): boolean {
  return kind === "conjugate" || kind === "adhesion" || kind === "phage";
}

export function touchDistance(radiusA: number, radiusB: number): number {
  return radiusA + radiusB + 1.5;
}

export function updateContact(
  contacts: CellContact[],
  a: number,
  b: number,
  distance: number,
  kind: ContactKind,
  dt: number,
): CellContact[] {
  const next: CellContact[] = [];
  let found = false;
  for (const c of contacts) {
    if (c.a === a && c.b === b && c.kind === kind) {
      next.push({ ...c, distance, duration: c.duration + dt });
      found = true;
    } else if (c.duration + dt < 8) next.push(c);
  }
  if (!found) next.push({ a, b, distance, duration: dt, kind });
  if (next.length > 80) next.splice(0, next.length - 80);
  return next;
}
