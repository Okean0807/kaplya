import type { PerformanceMode } from "./modes.ts";

export type PaceSection = "physics" | "chemistry" | "biology" | "ecology" | "evolution" | "other";

const SECTIONS: PaceSection[] = ["physics", "chemistry", "biology", "ecology", "evolution", "other"];

const SECTION_LABEL: Record<PaceSection, string> = {
  physics: "Физика",
  chemistry: "Химия",
  biology: "Биология",
  ecology: "Экология",
  evolution: "Эволюция",
  other: "Прочее",
};

export type PaceShare = { name: string; pct: number };

export type PaceView = {
  mode: PerformanceMode;
  fps: number;
  sps: number;
  stepMs: number;
  agents: number;
  fieldCells: number;
  memoryMB: number;
  bottleneck: string;
  shares: PaceShare[];
};

function heapMB(): number {
  const heap = (performance as { memory?: { usedJSHeapSize?: number } }).memory?.usedJSHeapSize;
  if (typeof heap === "number") return heap / 1048576;
  if (typeof process !== "undefined" && typeof process.memoryUsage === "function") return process.memoryUsage().heapUsed / 1048576;
  return 0;
}

/** Wall-clock sections of one step. Recording time does not touch the pond. */
export class StepMeter {
  sections: Record<PaceSection, number> = { physics: 0, chemistry: 0, biology: 0, ecology: 0, evolution: 0, other: 0 };
  stepMs = 0;
  private current: PaceSection = "other";
  private markAt = 0;
  private frameMs = 16.7;
  private frameSteps = 1;

  begin() {
    this.sections = { physics: 0, chemistry: 0, biology: 0, ecology: 0, evolution: 0, other: 0 };
    this.current = "other";
    this.markAt = performance.now();
  }

  /** The step rests between two frames: that time is not its own. */
  rest() {
    const now = performance.now();
    this.sections[this.current] += now - this.markAt;
    this.markAt = now;
  }

  resume() {
    this.markAt = performance.now();
  }

  mark(section: PaceSection) {
    const now = performance.now();
    this.sections[this.current] += now - this.markAt;
    this.current = section;
    this.markAt = now;
  }

  end() {
    const now = performance.now();
    this.sections[this.current] += now - this.markAt;
    this.markAt = now;
    let sum = 0;
    for (const key of SECTIONS) sum += this.sections[key];
    this.stepMs = sum;
  }

  noteFrame(frameMs: number, steps: number) {
    const ms = Math.max(0.1, frameMs);
    this.frameMs = this.frameMs * 0.8 + ms * 0.2;
    this.frameSteps = this.frameSteps * 0.8 + steps * 0.2;
  }

  pace(agents: number, fieldCells: number, mode: PerformanceMode): PaceView {
    const shares = SECTIONS.map((key) => ({
      name: SECTION_LABEL[key],
      pct: this.stepMs > 0 ? (100 * this.sections[key]) / this.stepMs : 0,
    })).sort((a, b) => b.pct - a.pct);
    const fps = 1000 / this.frameMs;
    return {
      mode,
      fps,
      sps: this.frameSteps * fps,
      stepMs: this.stepMs,
      agents,
      fieldCells,
      memoryMB: heapMB(),
      bottleneck: shares[0]?.name ?? "Прочее",
      shares,
    };
  }
}

export function bottleneckLine(pace: PaceView): string {
  const parts = pace.shares
    .filter((row) => row.pct >= 1)
    .map((row) => `${row.name} ${row.pct.toFixed(0)}%`)
    .join(" · ");
  return parts ? `${parts}. Узкое место: ${pace.bottleneck}.` : "Шаг ещё не измерен.";
}
