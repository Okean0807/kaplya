import type { QualityLevel } from "./quality.ts";

/** Every visual effect can be switched on and off on its own, and each needs a minimum quality level. */
export const EFFECTS = ["lens", "caustics", "volume", "bloom", "dof", "flagella", "tracers"] as const;
export type EffectId = (typeof EFFECTS)[number];

export const EFFECT_LABEL: Record<EffectId, string> = {
  lens: "Линза",
  caustics: "Каустики",
  volume: "Объём",
  bloom: "Свечение",
  dof: "Фокус",
  flagella: "Жгутики",
  tracers: "Течения",
};

const RANK: Record<QualityLevel, number> = { low: 0, medium: 1, high: 2 };

/** Lowest quality level at which each effect may run. Heavy ones (raymarching, post-processing) are High only. */
export const EFFECT_MIN: Record<EffectId, QualityLevel> = {
  lens: "medium",
  caustics: "medium",
  volume: "high",
  bloom: "high",
  dof: "high",
  flagella: "medium",
  tracers: "low",
};

export type EffectToggles = Record<EffectId, boolean>;

/** What the user wants. The flow tracers and the camera focus (it draws the drop several times) start off; the quality level decides what actually runs. */
export function defaultToggles(): EffectToggles {
  const t = {} as EffectToggles;
  for (const e of EFFECTS) t[e] = e !== "tracers" && e !== "dof";
  return t;
}

export function effectAvailable(effect: EffectId, level: QualityLevel): boolean {
  return RANK[level] >= RANK[EFFECT_MIN[effect]];
}

export function effectActive(effect: EffectId, level: QualityLevel, toggles: EffectToggles): boolean {
  return toggles[effect] && effectAvailable(effect, level);
}

/** Tracer count per level. */
export const TRACERS: Record<QualityLevel, number> = { low: 80, medium: 220, high: 420 };
/** Raymarch step count per level (volume runs on High only; Medium value is for tests and future use). */
export const VOLUME_STEPS: Record<QualityLevel, number> = { low: 0, medium: 20, high: 44 };
/** Share of cells that get a flagella and the draw distance in scene units. */
export const FLAGELLA_MAX = 480;

/** Display scale of cells: ×1 is the real size, higher is magnified so the drop does not look empty. */
export const CELL_SCALES = [1, 2, 3, 4] as const;
export type CellScale = (typeof CELL_SCALES)[number];
export const DEFAULT_CELL_SCALE: CellScale = 2;

const KEY = "kaplya-view3d-fx";
/** Number of the look for which the settings were saved. */
const LOOK = 3;

export type Settings = { toggles: EffectToggles; cellScale: CellScale; fieldMode: "slice" | "volume"; microscope: string; /** Measuring grid under the drop; the playful screen never shows it. */ grid?: boolean };

export function loadSettings(): Settings {
  const s: Settings = { toggles: defaultToggles(), cellScale: DEFAULT_CELL_SCALE, fieldMode: "slice", microscope: "sky" };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as (Partial<Settings> & { look?: number }) | null;
    if (raw) {
      for (const e of EFFECTS) if (typeof raw.toggles?.[e] === "boolean") s.toggles[e] = raw.toggles[e];
      if (raw.cellScale && (CELL_SCALES as readonly number[]).includes(raw.cellScale)) s.cellScale = raw.cellScale;
      if (raw.fieldMode === "volume" || raw.fieldMode === "slice") s.fieldMode = raw.fieldMode;
      if (typeof raw.microscope === "string") s.microscope = raw.microscope;
      if (raw.grid === true) s.grid = true;
      // the focus used to be on for everybody and was saved with the first change of any setting
      if (raw.look !== LOOK) s.toggles.dof = false;
    }
  } catch {
    /* defaults */
  }
  return s;
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, look: LOOK }));
  } catch {
    /* not remembered */
  }
}
