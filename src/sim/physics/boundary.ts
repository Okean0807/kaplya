export type BoundaryZone = "surface" | "interior" | "bottom" | "contact";

export function zoneAt(
  x: number,
  y: number,
  zUm: number,
  cx: number,
  cy: number,
  footprintWorld: number,
  heightUm: number,
): BoundaryZone {
  const radial = Math.hypot(x - cx, y - cy) / Math.max(1, footprintWorld);
  const depth = heightUm > 0 ? zUm / heightUm : 0.5;
  if (radial > 0.9) return "contact";
  if (depth > 0.84) return "surface";
  if (depth < 0.12) return "bottom";
  return "interior";
}
