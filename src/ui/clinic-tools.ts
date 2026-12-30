import type { IconId } from "../components/easy/icons.tsx";
import type { AllergyId, BiotechId, ClinicId, DiseaseId, DrugId, ProcedureId } from "../sim/blood/clinic.ts";
import type { BloodGroup } from "../sim/blood/vessel.ts";
import type { Rgb, SplashLook } from "./drop-fx.ts";
import type { Cue } from "./sound.ts";

/** Shelves of the blood dock in the «Чайник» mode. The model of every tool lives in `sim/blood/clinic.ts`. */
/** `donor`: the group chosen for a transfusion (A069). */
export type ClinicTool = { kind: "clinic"; id: ClinicId; donor?: BloodGroup };
/** `habit`: a few words under the name; `hint`: what to do with it, over the dock. */
type Entry<T extends string> = { id: T; name: string; habit: string; hint: string; icon: IconId; tone: string };

export const DISEASES: readonly Entry<DiseaseId>[] = [
  { id: "sepsis", name: "Бактерии", habit: "Шустрые и с ядом", hint: "посейте бактерий. Рыжие не боятся антибиотика", icon: "bacteria", tone: "#7a9a2f" },
  { id: "malaria", name: "Малярия", habit: "Рвёт красные клетки", hint: "коснитесь красных клеток: паразит войдёт внутрь", icon: "parasite", tone: "#7a4fb8" },
  { id: "spyVirus", name: "Вирус-шпион", habit: "Бьёт по помощникам", hint: "вирус ищет защитников-помощников", icon: "helperVirus", tone: "#3f6fc4" },
  { id: "stormVirus", name: "Вирус «Шторм»", habit: "Зовёт бурю тревоги", hint: "вирус ищет больших пожирателей и поднимает бурю", icon: "macrophageVirus", tone: "#c9632a" },
  { id: "blasts", name: "Раковые клетки", habit: "Делятся и кислят", hint: "посадите незрелые клетки: они съедят сахар", icon: "blast", tone: "#8a3fa8" },
  { id: "candida", name: "Грибок", habit: "Почки и нити", hint: "посадите грибок: он растёт сетью", icon: "fungus", tone: "#b98a3a" },
  { id: "clot", name: "Тромб", habit: "Липкая сеть", hint: "поставьте сгусток: он ловит красные клетки", icon: "clot", tone: "#b8404f" },
  { id: "autoimmune", name: "Сбой защиты", habit: "Свои бьют своих", hint: "защитники на время нападут на красные клетки", icon: "angry", tone: "#d1464f" },
];

/** Stage B2: on the shelf of the threats, but not one of the illnesses of the duty doctor. */
export const VESSEL: readonly Entry<"wound">[] = [{ id: "wound", name: "Микро-рана", habit: "Надрыв стенки", hint: "коснитесь самой кромки капли. Тромбоциты стянутся и закроют брешь", icon: "wound", tone: "#d9596b" }];

/** Stage B3: pollen, on the shelf of the threats too. It is no illness of the duty doctor. */
export const ALLERGEN: readonly Entry<AllergyId>[] = [{ id: "pollen", name: "Пыльца", habit: "Будит тучные клетки", hint: "Коснитесь капли. Тучные клетки выбросят гистамин, он зовёт защитников и бьёт по красным клеткам", icon: "pollen", tone: "#d9a22b" }];

export const DRUGS: readonly Entry<DrugId>[] = [
  { id: "antibiotic", name: "Антибиотик", habit: "Только от бактерий", hint: "ведите по бактериям. Разом лопнувшая густая куча отравляет кровь", icon: "pill", tone: "#d1566a" },
  { id: "antiviral", name: "От вирусов", habit: "Тормозит вирус", hint: "ведите по вирусам и больным клеткам", icon: "antiviral", tone: "#3f7fd0" },
  { id: "antiparasite", name: "От малярии", habit: "Чистит красные клетки", hint: "ведите по клеткам с паразитом", icon: "antiparasite", tone: "#c9872a" },
  { id: "antifungal", name: "От грибка", habit: "Рвёт нити грибка", hint: "ведите по грибку", icon: "antifungal", tone: "#3f9a5a" },
  { id: "chemo", name: "Химиотерапия", habit: "Бьёт быстрых", hint: "ведите по раковым клеткам. Своих задевает слегка", icon: "chemo", tone: "#8a5bd0" },
  { id: "lytic", name: "От тромбов", habit: "Растворяет сеть", hint: "ведите по сгустку", icon: "unclot", tone: "#159a92" },
  { id: "steroid", name: "Успокоитель", habit: "Гасит бурю защиты", hint: "нажмите, и буря со сбоем стихнут, а защита на время ослабнет", icon: "soothed", tone: "#5a6bc4" },
  { id: "cooler", name: "От жара", habit: "Жар и кислота вниз", hint: "нажмите, чтобы сбить жар и убрать кислоту", icon: "cooler", tone: "#3d8fd6" },
  { id: "antihistamine", name: "Антигистаминное", habit: "Гасит гистамин", hint: "Нажмите на каплю. Гистамин связывается, а защита от инфекций остаётся в силе", icon: "antihistamine", tone: "#2f9a8a" },
];

export const BIOTECH: readonly Entry<BiotechId>[] = [
  { id: "serum", name: "Антитела", habit: "Метки на врагов", hint: "ведите по врагам: меченых съедают быстрее", icon: "antibody", tone: "#c9971c" },
  { id: "cart", name: "Спецназ", habit: "Охотится на рак", hint: "высадите бойцов: они сами найдут раковые клетки", icon: "shield", tone: "#2b86a8" },
  { id: "phage", name: "Бактериофаги", habit: "Живые охотники", hint: "выпустите их: они найдут любых бактерий", icon: "phage", tone: "#1f9a8a" },
  { id: "vaccine", name: "Вакцина", habit: "Учит защиту", hint: "нажмите: защитники проснутся и запомнят врага", icon: "vaccine", tone: "#4f9a2f" },
  { id: "transfusion", name: "Переливание", habit: "Свежие красные клетки", hint: "Выберите группу донора и коснитесь капли. Резус в модели не учитывается", icon: "redcell", tone: "#c4473c" },
  { id: "macrophage", name: "Большой пожиратель", habit: "Глотает чужих", hint: "высадите одного", icon: "macrophage", tone: "#b8743a" },
  { id: "neutrophil", name: "Быстрый пожиратель", habit: "Первым у врага", hint: "высадите одного", icon: "neutrophil", tone: "#3f6fc4" },
  { id: "killer", name: "Защитник-убийца", habit: "Бьёт больные клетки", hint: "высадите одного", icon: "lymph", tone: "#b8404f" },
  { id: "platelet", name: "Клетка-заплатка", habit: "Липнет к тромбу", hint: "высадите одну", icon: "platelet", tone: "#c4447f" },
];

/** The stream and the laser are the toys of the water: the same hands, the same pictures. */
export type ProcedureEntry = Entry<ProcedureId | "whirl" | "laser">;
export const PROCEDURES: readonly ProcedureEntry[] = [
  { id: "filter", name: "Фильтр крови", habit: "Вымывает яд и кислоту", hint: "ведите там, где яд, кислота и буря", icon: "filterWash", tone: "#2b86a8" },
  { id: "ultrasound", name: "Ультразвук", habit: "Разбивает сгустки", hint: "нажимайте на тромб или кучу бактерий", icon: "sonic", tone: "#7a5bd0" },
  { id: "drip", name: "Капельница", habit: "Кислород и сахар", hint: "ведите по слабым клеткам", icon: "dripBag", tone: "#2f8fd0" },
  { id: "whirl", name: "Поток", habit: "Кружит кровь", hint: "держите палец и кружите кровь", icon: "whirl", tone: "#2b86c4" },
  { id: "laser", name: "Лазер", habit: "Прижигает точку", hint: "нажмите на клетку, чтобы её прижечь", icon: "laser", tone: "#d9592b" },
];

const ALL: readonly Entry<string>[] = [...DISEASES, ...VESSEL, ...ALLERGEN, ...DRUGS, ...BIOTECH, ...PROCEDURES];
export const clinicEntry = (id: ClinicId) => ALL.find((e) => e.id === id)!;

/** Splash under the finger; everything that lasts is drawn from the model by `blood-fx.ts`. */
export const CLINIC_SPLASH: Record<ClinicId, readonly [SplashLook, Rgb]> = {
  sepsis: ["seed", [190, 240, 110]],
  malaria: ["seed", [200, 140, 255]],
  spyVirus: ["seed", [150, 150, 255]],
  stormVirus: ["seed", [255, 146, 60]],
  blasts: ["seed", [216, 150, 255]],
  candida: ["seed", [246, 222, 150]],
  clot: ["seed", [255, 150, 160]],
  autoimmune: ["flash", [255, 80, 70]],
  wound: ["flash", [255, 150, 140]],
  pollen: ["seed", [255, 214, 90]],
  antihistamine: ["mist", [160, 236, 220]],
  antibiotic: ["cloud", [255, 120, 140]],
  antiviral: ["cloud", [120, 196, 255]],
  antiparasite: ["cloud", [255, 196, 92]],
  antifungal: ["cloud", [150, 240, 170]],
  chemo: ["cloud", [190, 120, 255]],
  lytic: ["fizz", [120, 246, 230]],
  steroid: ["mist", [150, 176, 255]],
  cooler: ["freeze", [176, 232, 255]],
  serum: ["cloud", [255, 236, 150]],
  cart: ["flash", [255, 214, 90]],
  phage: ["seed", [120, 246, 220]],
  vaccine: ["mist", [190, 255, 150]],
  transfusion: ["seed", [255, 120, 120]],
  macrophage: ["seed", [255, 196, 138]],
  neutrophil: ["seed", [190, 214, 255]],
  killer: ["seed", [255, 150, 160]],
  platelet: ["seed", [255, 170, 220]],
  filter: ["seed", [226, 250, 255]],
  ultrasound: ["sonic", [196, 180, 255]],
  drip: ["fizz", [150, 230, 255]],
};

export const clinicCue = (id: ClinicId): Cue => (id === "ultrasound" ? "zap" : id === "filter" ? "swish" : DRUGS.some((d) => d.id === id) || id === "serum" || id === "drip" ? "fizz" : id === "cart" || id === "vaccine" ? "chime" : "pop");
