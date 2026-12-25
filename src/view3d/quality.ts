export type QualityLevel = "low" | "medium" | "high";
export type QualityChoice = QualityLevel | "auto";

export type QualityParams = {
  /** Upper bound for devicePixelRatio. */
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Share of each particle layer that is drawn (0..1). */
  particleScale: number;
  /** Lathe / sphere segment count. */
  segments: number;
  /** Cells let light through; a solid body with the same bright edge is cheaper. */
  clearCells: boolean;
};

export const QUALITY: Record<QualityLevel, QualityParams> = {
  low: { pixelRatio: 1, shadows: false, shadowMapSize: 0, particleScale: 0.35, segments: 40, clearCells: false },
  medium: { pixelRatio: 1.5, shadows: true, shadowMapSize: 512, particleScale: 0.7, segments: 64, clearCells: true },
  high: { pixelRatio: 2, shadows: true, shadowMapSize: 1024, particleScale: 1, segments: 96, clearCells: true },
};

const ORDER: QualityLevel[] = ["low", "medium", "high"];

/**
 * Picks a quality level from frame times. Drops a level quickly when the average FPS is poor,
 * and climbs back slowly when there is plenty of headroom. Pure state machine (no timers).
 */
export class AutoQuality {
  level: QualityLevel;
  private acc = 0;
  private frames = 0;
  private good = 0;
  private cooldown = 0;

  private readonly max: QualityLevel;
  private readonly downFps: number;
  private readonly upFps: number;

  constructor(start: QualityLevel = "medium", max: QualityLevel = "high", downFps = 26, upFps = 56) {
    this.level = start;
    this.max = max;
    this.downFps = downFps;
    this.upFps = upFps;
  }

  /** Feed one frame (seconds). Returns the new level when it changes, otherwise null. */
  frame(dt: number): QualityLevel | null {
    this.acc += dt;
    this.frames++;
    if (this.acc < 1.5) return null;
    const fps = this.frames / this.acc;
    this.acc = 0;
    this.frames = 0;
    if (this.cooldown > 0) this.cooldown--;
    const i = ORDER.indexOf(this.level);
    if (fps < this.downFps && i > 0) {
      this.level = ORDER[i - 1]!;
      this.good = 0;
      this.cooldown = 2;
      return this.level;
    }
    if (fps >= this.upFps && i < ORDER.indexOf(this.max) && this.cooldown === 0) {
      this.good++;
      if (this.good >= 4) {
        this.good = 0;
        this.level = ORDER[i + 1]!;
        this.cooldown = 3;
        return this.level;
      }
    } else if (fps < this.upFps) {
      this.good = 0;
    }
    return null;
  }
}
