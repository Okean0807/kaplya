import { type Trend, trendMark, trendWord } from "@/ui/drop-trend";

const COLOR: Record<Trend["tone"], string> = { calm: "#8fe07f", warn: "#ffc45c", alarm: "#ff8a80" };

/** The arrow of a scale: a quiet dot while nothing changes, one arrow for a slow change, two for a quick one. */
export function TrendArrow({ trend, spoken = false }: { trend: Trend; /** False where the scale beside it already says the word. */ spoken?: boolean }) {
  const word = trendWord(trend);
  return (
    <span data-trend={trendMark(trend)} data-trend-tone={trend.tone} title={word} role={spoken ? "img" : undefined} aria-label={spoken ? word : undefined} aria-hidden={spoken ? undefined : true} className={`w-4 shrink-0 text-center font-semibold leading-none tracking-[-0.12em] ${trend.dir === 0 ? "text-lg" : "text-[13px]"}`} style={{ color: trend.dir === 0 ? "#8eafbc" : COLOR[trend.tone] }}>
      {trendMark(trend)}
    </span>
  );
}
