import {
  Droplets,
  Eye,
  FlaskConical,
  Heart,
  Pipette,
  Sprout,
  Star,
  Sun,
} from "lucide-react";
import { PRESETS, type FieldView, type Genome, type Role } from "@/sim/world";
import { temperatureCFromLegacy } from "@/sim/physics/units";
import { substanceByView } from "@/sim/chemistry/substances";

export type Tool =
  | "watch"
  | "light"
  | "nutrient"
  | "pipette"
  | "toxin"
  | "seed"
  | "favor"
  | "cross";

export type DrawerId = "env" | "species" | "genes" | "events" | "droplet" | null;

export type EnvTab = "medium" | "droplet" | "fields" | "lab";

export const TOOLS: { id: Tool; label: string; hint: string; icon: typeof Eye }[] = [
  {
    id: "watch",
    label: "Смотреть",
    hint: "Коснитесь существа. Колёсико или два пальца приближают каплю, «Следить» держит клетку или род в центре.",
    icon: Eye,
  },
  { id: "light", label: "Свет", hint: "Перетащите луч. Зелёные потянутся за ним.", icon: Sun },
  {
    id: "nutrient",
    label: "Корм",
    hint: "Минералы для зелёных. Планктон и нектар живут сами.",
    icon: Droplets,
  },
  {
    id: "pipette",
    label: "Пипетка",
    hint: "Выберите вещество и дозу, коснитесь капли: оно мгновенно появится в нескольких ячейках сетки вокруг точки.",
    icon: Pipette,
  },
  {
    id: "toxin",
    label: "Яд",
    hint: "Ядовитое пятно. Броня и циста спасают не всех.",
    icon: FlaskConical,
  },
  {
    id: "seed",
    label: "Посев",
    hint: "Тринадцать форм: сито, медуза, стая, споры, паразит.",
    icon: Sprout,
  },
  {
    id: "favor",
    label: "Отбор",
    hint: "Избранные сытее, и их реже едят. Это ваш отбор.",
    icon: Star,
  },
  {
    id: "cross",
    label: "Крест",
    hint: "Коснитесь первой клетки, затем второй. Потомок получит гены обоих.",
    icon: Heart,
  },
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

export const FIELD_GROUPS: { title: string; items: readonly { id: FieldView; label: string }[] }[] =
  [
    {
      title: "Газы и кислотность",
      items: [
        { id: "oxygen", label: "O₂" },
        { id: "co2", label: "CO₂" },
        { id: "ph", label: "pH" },
      ],
    },
    {
      title: "Питание и вещества",
      items: [
        { id: "doc", label: "DOC" },
        { id: "nutrient", label: "N/P" },
        ...(
          [
            "phosphate",
            "ammonium",
            "nitrate",
            "glucose",
            "salt",
            "antibiotic",
            "copper",
          ] as const
        ).map((id) => ({
          id,
          label: substanceByView(id)?.display.menu ?? id,
        })),
      ],
    },
    {
      title: "Физика и микробиом",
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
