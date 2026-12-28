import { getLang, pluralOf, tr } from "@/i18n/lang";
import { Droplets, Eye, FlaskConical, Heart, Pipette, Sprout, Star, Sun } from "lucide-react";
import { PRESETS, type FieldView, type Genome, type Role } from "@/sim/world";
import { temperatureCFromLegacy } from "@/sim/physics/units";
import { PLAY_SPECIES } from "@/sim/world/species-play";
import { substanceByView } from "@/sim/chemistry/substances";
import type { SectionDrawer, SectionEnvTab } from "@/ui/sections";

export type Tool =
  "watch" | /** a bubble of the «Чайник» dock */ "easy" | "light" | "nutrient" | "pipette" | "toxin" | "seed" | "favor" | "cross";

export type DrawerId = SectionDrawer | null;

export type EnvTab = SectionEnvTab;

export const TOOLS: { id: Tool; label: string; hint: string; icon: typeof Eye }[] = [
  { id: "watch", label: "Смотреть", hint: "коснитесь клетки", icon: Eye },
  { id: "light", label: "Свет", hint: "ведите луч, зелёные потянутся за ним", icon: Sun },
  { id: "nutrient", label: "Корм", hint: "коснитесь капли", icon: Droplets },
  { id: "pipette", label: "Пипетка", hint: "коснитесь капли", icon: Pipette },
  { id: "toxin", label: "Яд", hint: "коснитесь капли", icon: FlaskConical },
  { id: "seed", label: "Посев", hint: "коснитесь капли", icon: Sprout },
  { id: "favor", label: "Отбор лучших", hint: "коснитесь клетки, она станет избранной", icon: Star },
  { id: "cross", label: "Скрестить", hint: "коснитесь первой клетки", icon: Heart },
];

export const PRESET_LIST: { id: string; label: string; gene: Genome }[] = [
  { id: "algae", label: "Водоросль", gene: PRESETS.algae },
  { id: "spore", label: "Споры", gene: PRESETS.spore },
  { id: "grazer", label: "Пастух", gene: PRESETS.grazer },
  { id: "school", label: "Стая", gene: PRESETS.school },
  { id: "filter", label: "Сито", gene: PRESETS.filter },
  { id: "sip", label: "Сосун", gene: PRESETS.sip },
  { id: "symbiont", label: "Симбионт", gene: PRESETS.symbiont },
  { id: "scavenger", label: "Падаль", gene: PRESETS.scavenger },
  { id: "cleaner", label: "Санитар", gene: PLAY_SPECIES.cleaner.genome },
  { id: "hunter", label: "Охотник", gene: PRESETS.hunter },
  { id: "ambush", label: "Засада", gene: PRESETS.ambush },
  { id: "jelly", label: "Медуза", gene: PRESETS.jelly },
  { id: "parasite", label: "Паразит", gene: PRESETS.parasite },
  { id: "omnivore", label: "Всеядный", gene: PRESETS.omnivore },
];

export const ROLE_SWATCH: { id: Role; label: string; className: string }[] = [
  { id: "photo", label: "свет", className: "bg-role-photo" },
  { id: "graze", label: "выпас", className: "bg-role-graze" },
  { id: "hunt", label: "охота", className: "bg-role-hunt" },
  { id: "scavenge", label: "падаль", className: "bg-role-scavenge" },
  { id: "filter", label: "сито", className: "bg-role-filter" },
  { id: "sip", label: "нектар", className: "bg-role-sip" },
  { id: "latch", label: "паразит", className: "bg-role-latch" },
  { id: "venom", label: "яд", className: "bg-role-venom" },
];

export const FIELD_GROUPS: { title: string; plainTitle: string; items: readonly { id: FieldView; label: string }[] }[] =
  [
    {
      title: "Газы и кислотность",
      plainTitle: "Газы и кислотность",
      items: [
        { id: "oxygen", label: "O₂" },
        { id: "co2", label: "CO₂" },
        { id: "ph", label: "pH" },
      ],
    },
    {
      title: "Питание и вещества",
      plainTitle: "Еда и вещества",
      items: [
        { id: "doc", label: "DOC" },
        { id: "nutrient", label: "N/P" },
        ...(
          ["phosphate", "ammonium", "nitrate", "glucose", "salt", "antibiotic", "copper", "acid", "base", "bicarbonate", "peroxide", "chelator", "hardness"] as const
        ).map((id) => ({
          id,
          label: substanceByView(id)?.display.menu ?? id,
        })),
      ],
    },
    {
      title: "Физика и микробиом",
      plainTitle: "Вода и невидимая жизнь",
      items: [
        { id: "flow", label: "ток" },
        { id: "eps", label: "EPS" },
        { id: "signal", label: "сигнал" },
        { id: "phage", label: "фаги" },
        { id: "temp", label: "тепло" },
        { id: "evap", label: "пар" },
        { id: "tension", label: "γ" },
        { id: "deposit", label: "край" },
      ],
    },
  ];

export function ru(n: number, one: string, few: string, many: string) {
  if (getLang() !== "ru") return tr(pluralOf(n) === "one" ? one : many);
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

export function wordTemp(t: number) {
  const c = Math.round(temperatureCFromLegacy(t));
  if (t < 0.85) return `холод ${c}°`;
  if (t > 1.18) return `жар ${c}°`;
  return `мягко ${c}°`;
}

export function wordChem(c: number) {
  if (c < -0.2) return "светлая";
  if (c > 0.2) return "органика";
  return "равновесие";
}

export function wordMut(m: number) {
  if (m < 0.7) return "тихо";
  if (m > 1.4) return "бурно";
  return "обычно";
}

export function wordLight(v: number) {
  if (v < 0.55) return "сумрак";
  if (v > 1.05) return "полдень";
  return "день";
}

export function wordExposure(v: number) {
  if (v < 0.28) return "укрытие";
  if (v > 0.72) return "настежь";
  return "щель";
}
