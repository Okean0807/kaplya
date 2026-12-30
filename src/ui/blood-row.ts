/** Room under the header for the pulse and the row of the blood, on a narrow upright screen; the drop starts under it. */
export const BLOOD_ROW = {
  /** Pulse, one row of badges, chips. */
  easy: 122,
  /** The counter and the chips. */
  science: 84,
  /** Chips that step aside while a tool is held on a low screen. */
  chips: 46,
  /** The plate «Кислород в рабочих красных клетках» with a gap to the drop. */
  oxygen: 40,
} as const;

/** Screens as low as this give the row of chips to the drop while a tool is held. Also in `blood-hud.tsx`. */
export const LOW_SCREEN = 700;

export function bloodRow(s: { easy: boolean; oxygen: boolean; /** A tool is in the hand and no case is on. */ aside: boolean; height: number }): number {
  const row = s.easy ? BLOOD_ROW.easy - (s.aside && s.height <= LOW_SCREEN ? BLOOD_ROW.chips : 0) : BLOOD_ROW.science;
  return row + (s.oxygen ? BLOOD_ROW.oxygen : 0);
}
