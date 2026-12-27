export type MicroscopeMode = "sky" | "bright" | "dark" | "phase";

export type ModeParams = {
  label: string;
  /** Background gradient (near centre, far edge). `null` keeps the sky of the weather. */
  bg: [string, string] | null;
  exposure: number;
  /** Multipliers on the model's lights. */
  lamp: number;
  hemi: number;
  /** CSS filter on the canvas: the colour correction. */
  filter: string;
  /** How strongly the drop shell shows its rim (dark field lights only edges). */
  rim: number;
  /** Shell body opacity multiplier. Low under the lens: the water between the eye and the cell must not veil it. */
  body: number;
  /** Colour of grid lines under the drop (dark on a light field). */
  ink: [number, number, number];
};

export const MODES: Record<MicroscopeMode, ModeParams> = {
  sky: { label: "Обычный", bg: null, exposure: 1.05, lamp: 1, hemi: 1, filter: "none", rim: 1, body: 1, ink: [0.75, 0.95, 1] },
  bright: { label: "Светлое поле", bg: ["#b9ccd3", "#5f7782"], exposure: 0.9, lamp: 0.6, hemi: 1.7, filter: "contrast(1.08) saturate(1.2)", rim: 0.5, body: 0.4, ink: [0.1, 0.28, 0.38] },
  dark: { label: "Тёмное поле", bg: ["#02060a", "#000000"], exposure: 1.25, lamp: 1.7, hemi: 0.08, filter: "contrast(1.2) brightness(1.08)", rim: 2.4, body: 0.35, ink: [0.6, 0.85, 1] },
  phase: { label: "Фазовый контраст", bg: ["#6b7a70", "#2f3a34"], exposure: 0.95, lamp: 1.1, hemi: 1.5, filter: "grayscale(0.8) sepia(0.25) hue-rotate(70deg) contrast(1.35)", rim: 1.8, body: 0.5, ink: [0.85, 0.95, 0.9] },
};

/** Plasma keeps its ruby light: the green tint of the phase view and the grey of the bright field belong to water. */
const BLOOD_MODES: Record<MicroscopeMode, ModeParams> = {
  sky: MODES.sky,
  bright: { ...MODES.bright, bg: ["#b04458", "#561826"], filter: "contrast(1.08) saturate(1.3)" },
  dark: { ...MODES.dark, bg: ["#16040a", "#000000"] },
  phase: { ...MODES.phase, bg: ["#8c3348", "#30101b"], filter: "contrast(1.35) saturate(0.9)" },
};

export const opticsOf = (mode: MicroscopeMode, blood: boolean): ModeParams => (blood ? BLOOD_MODES : MODES)[mode];

export function isMode(v: string): v is MicroscopeMode {
  return v === "sky" || v === "bright" || v === "dark" || v === "phase";
}
