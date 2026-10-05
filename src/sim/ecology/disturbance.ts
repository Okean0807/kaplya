export type DisturbanceKind =
  | "temperatureShock"
  | "pHShock"
  | "salinityShock"
  | "nutrientPulse"
  | "oxygenCrash"
  | "lightChange"
  | "dilution"
  | "drying"
  | "rehydration";

export const DISTURBANCES: DisturbanceKind[] = [
  "temperatureShock",
  "pHShock",
  "salinityShock",
  "nutrientPulse",
  "oxygenCrash",
  "lightChange",
  "dilution",
  "drying",
  "rehydration",
];

/** How much dissolved oxygen a crash leaves behind. The missing mass must be booked. */
export function oxygenCrashScale(): number {
  return 0.18;
}

export function decompMultiplier(decomposerBiomassPg: number): number {
  return 1 + Math.max(0, decomposerBiomassPg) / 90000;
}
