/**
 * Built-in benchmark: a separate world (fixed seed, ~300 cells) is shown at each quality level for a fixed time
 * with the default effects, and the frame times are summarised. It never touches the user's save: it makes its own
 * `World`, never calls `restore()` or `persist()`, and the page that runs it does not mount the normal app.
 */
import { tr } from "../i18n/lang.ts";
import { LEVEL_NAME } from "../ui/level-name.ts";
import { commas, num } from "../ui/num.ts";
import { addLymph, releaseVirus } from "../sim/blood/adaptive.ts";
import { addBloodCell, enableBlood } from "../sim/blood/blood.ts";
import { infectMalaria } from "../sim/blood/disease.ts";
import { seedBlasts } from "../sim/blood/leukemia.ts";
import { CX, CY, PRESETS, World } from "../sim/world.ts";
import { pickSubject, type Subject } from "./bench-subject.ts";
import { defaultToggles, DEFAULT_CELL_SCALE, type Settings } from "./effects.ts";
import type { QualityLevel } from "./quality.ts";

export const BENCH_SEED = 20240607;
export const BENCH_CELLS = 300;
export const BENCH_LEVELS: QualityLevel[] = ["low", "medium", "high"];

export type BenchRow = {
  level: QualityLevel;
  cells: number;
  frames: number;
  seconds: number;
  fpsAvg: number;
  /** FPS of the slowest 5% of frames (1000 / 95th percentile frame time). */
  fps5: number;
  drawCalls: number;
  triangles: number;
  /** Median processor time of a frame, ms: steps of the model, and preparing the picture. The work of the GPU is not in it. */
  stepMs: number;
  drawMs: number;
  /** Long single pauses left out of the FPS. */
  pauses: number;
};

export type BenchResult = {
  gpu: string;
  resolution: string;
  pixelRatio: number;
  userAgent: string;
  seed: number;
  /** "blood" for the plasma scene; absent for the pond. */
  scene?: "blood";
  rows: BenchRow[];
};

/** Percentile (0..1) of a numeric list by the nearest-rank rule. */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const a = [...values].sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.max(0, Math.ceil(p * a.length) - 1))]!;
}

/**
 * Summarise frame times (ms) into average FPS and the 5th-percentile FPS. A single long pause (a shader is built, the
 * phone shows a notice) is counted apart: in ten seconds it alone pulls the average below the 5th percentile.
 */
export function summarise(dts: number[]): { fpsAvg: number; fps5: number; pauses: number } {
  const longest = Math.max(250, percentile(dts, 0.5) * 8);
  const steady = dts.filter((dt) => dt <= longest);
  if (steady.length === 0) return { fpsAvg: 0, fps5: 0, pauses: 0 };
  // the slowest twentieth of the frames, so it can never look faster than the average
  const slow = [...steady].sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(steady.length * 0.05)));
  const slowMean = slow.reduce((a, b) => a + b, 0) / slow.length;
  const mean = steady.reduce((a, b) => a + b, 0) / steady.length;
  return { fpsAvg: 1000 / mean, fps5: 1000 / slowMean, pauses: dts.length - steady.length };
}

/** A world with about `BENCH_CELLS` living cells, placed on a deterministic spiral. Only used for the benchmark. */
export function makeBenchWorld(cells = BENCH_CELLS): World {
  const w = new World(BENCH_SEED);
  const genes = Object.keys(PRESETS).sort().map((k) => PRESETS[k]!);
  const foot = w.geometry.footprintRadiusWorld;
  let i = 0;
  while (w.living() < cells && i < cells * 6) {
    const r = foot * 0.86 * Math.sqrt(((i * 0.618) % 1) * 0.98 + 0.02);
    const a = i * 2.399963;
    w.sow(genes[i % genes.length]!, CX + Math.cos(a) * r, CY + Math.sin(a) * r);
    i++;
  }
  for (let k = 0; k < 20; k++) w.step(1 / 30);
  return w;
}

/** The mix of the plasma scene: 300 cells of every kind of the blood mode (`?bench=1&blood=1`). */
const BLOOD_MIX = { erythrocyte: 165, macrophage: 20, neutrophil: 35, helper: 20, killer: 20, bcell: 20, blast: 20 } as const;

/** A closed drop of plasma with about 300 cells, a few of them infected. Only used for the benchmark. */
export function makeBloodBenchWorld(): World {
  const w = new World(BENCH_SEED);
  enableBlood(w);
  // as in the interface: the drop is watched, so the frame clock steps it
  w.experimentHold = false;
  for (const form of ["erythrocyte", "macrophage", "neutrophil"] as const) for (let i = 0; i < BLOOD_MIX[form]; i++) addBloodCell(w, form);
  for (const form of ["helper", "killer", "bcell"] as const) for (let i = 0; i < BLOOD_MIX[form]; i++) addLymph(w, form);
  seedBlasts(w, BLOOD_MIX.blast, 4);
  infectMalaria(w, 12);
  releaseVirus(w, "helperVirus", 24);
  w.markBooks();
  for (let k = 0; k < 20; k++) w.step(1 / 30);
  return w;
}

export type BenchOptions = {
  /** Show the plasma scene instead of the pond. */
  blood?: boolean;
  /** Measure with the X-ray open. */
  xray?: Subject | null;
  seconds?: number;
  warmup?: number;
  onProgress?: (level: QualityLevel | null, elapsed: number, total: number) => void;
  signal?: { cancelled: boolean };
};

export async function runBench(host: HTMLElement, opts: BenchOptions = {}): Promise<BenchResult> {
  const seconds = opts.seconds ?? 10;
  const warmup = opts.warmup ?? 1.5;
  const { mountView3D } = await import("./scene.ts");
  const world = opts.blood ? makeBloodBenchWorld() : makeBenchWorld();
  const settings = (): Settings => ({ toggles: defaultToggles(), cellScale: DEFAULT_CELL_SCALE, fieldMode: "slice", microscope: "sky" });
  const result: BenchResult = { ...(opts.blood ? { scene: "blood" as const } : {}), gpu: "неизвестно", resolution: "", pixelRatio: window.devicePixelRatio || 1, userAgent: navigator.userAgent, seed: BENCH_SEED, rows: [] };
  for (const level of BENCH_LEVELS) {
    if (opts.signal?.cancelled) break;
    const dts: number[] = [];
    let started = 0;
    let warm = false;
    const steps: number[] = [];
    const draws: number[] = [];
    const view = mountView3D(host, world, {
      quality: level,
      getTool: () => "watch",
      onPoint: () => {},
      getInsets: () => ({ top: 0, bottom: 0 }),
      settings: settings(),
      persist: false,
      onFrame: (dt) => {
        const now = performance.now();
        if (started === 0) started = now;
        warm = (now - started) / 1000 >= warmup;
        if (warm && dt > 0 && dt < 1000) dts.push(dt);
      },
      onWork: (step, draw) => {
        if (!warm) return;
        steps.push(step);
        draws.push(draw);
      },
    });
    try {
      if (opts.xray) {
        view.setXray(true, pickSubject(world, opts.xray));
      }
      const gl = view.debug.renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      if (ext && result.gpu === "неизвестно") result.gpu = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
      const c = view.debug.renderer.domElement;
      result.resolution = `${c.width}×${c.height}`;
      const t0 = performance.now();
      const total = warmup + seconds;
      await new Promise<void>((resolve) => {
        const tick = () => {
          const el = (performance.now() - t0) / 1000;
          opts.onProgress?.(level, el, total);
          if (el >= total || opts.signal?.cancelled) resolve();
          else window.setTimeout(tick, 200);
        };
        tick();
      });
      const st = view.state();
      const sum = summarise(dts);
      // the median: a single pause to build a shader must not hide the usual frame
      result.rows.push({ level, cells: world.living(), frames: dts.length, seconds, fpsAvg: sum.fpsAvg, fps5: sum.fps5, pauses: sum.pauses, drawCalls: st.drawCalls, triangles: st.triangles, stepMs: percentile(steps, 0.5), drawMs: percentile(draws, 0.5) });
    } finally {
      view.dispose();
    }
  }
  opts.onProgress?.(null, 0, 0);
  return result;
}

export function formatBench(r: BenchResult): string {
  const lines = [
    `Капля, тест FPS (3D). GPU: ${r.gpu}`,
    `Разрешение: ${r.resolution}, плотность пикселей ${commas(String(r.pixelRatio))}`,
    `Сцена: ${r.scene === "blood" ? "капля крови" : "водная капля"}`,
    `Мир: зерно ${r.seed}, ~${BENCH_CELLS} клеток; эффекты по умолчанию`,
    "качество | клеток | FPS ср. | FPS 5% | модель, мс | рисование, мс | пауз | вызовов рисования | треугольников",
  ];
  for (const row of r.rows) {
    lines.push(`${LEVEL_NAME[row.level]} | ${row.cells} | ${num(row.fpsAvg, 1)} | ${num(row.fps5, 1)} | ${num(row.stepMs, 1)} | ${num(row.drawMs, 1)} | ${row.pauses} | ${row.drawCalls} | ${row.triangles}`);
  }
  lines.push(`UA: ${r.userAgent}`);
  return lines.map(tr).join("\n");
}
