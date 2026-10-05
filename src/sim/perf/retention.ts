/** Sandbox event tape. Laboratory keeps a longer tape and does not sample it away. */
export const JOURNAL_CAP = 60;
export const LAB_LOG_CAP = 400;

export type SeriesKind = "raw" | "display" | "archive";

/** Display is downsampled. Raw and archive stay whole in a laboratory run. */
export function seriesCap(kind: SeriesKind, laboratory: boolean, displayCap: number): number | null {
  if (kind === "display") return displayCap;
  if (laboratory) return null;
  return displayCap * 4;
}

export function retainTail<T>(items: T[], cap: number): T[] {
  if (items.length <= cap) return items;
  return items.slice(items.length - cap);
}
