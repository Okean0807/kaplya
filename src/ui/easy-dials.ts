import type { CellDial } from "../sim/world/sandbox.ts";

/** The dials of the cell card speak in words: five steps from the least to the most. */
const WORDS: Record<CellDial, readonly [string, string, string, string, string]> = {
  size: ["крошка", "маленькая", "средняя", "большая", "великан"],
  energy: ["голодная", "мало", "хватает", "сытая", "полная"],
  health: ["еле жива", "слабая", "так себе", "крепкая", "здорова"],
  speed: ["замерла", "медленно", "обычно", "быстро", "ракета"],
};

export function dialWord(dial: CellDial, share: number): string {
  const words = WORDS[dial];
  return words[Math.min(words.length - 1, Math.max(0, Math.floor(share * words.length)))]!;
}
