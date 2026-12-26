import { num } from "../ui/num.ts";
import type { CellDetails } from "../ui/inspect.ts";
import type { XrayState } from "../ui/xray-state.ts";
import { organelleOf, type OrganelleId } from "./genes.ts";
import type { CellLab, LabGene } from "./sim.ts";

type Card = { title: string; text: string };

const COMMON: Record<OrganelleId, Card> = {
  dna: { title: "Хромосомы в ядре", text: "Хранят гены. Точка на нити: ген. Крестик: разрыв, дуга вокруг него: идёт ремонт. С разорванного гена мРНК не читается." },
  plasmid: { title: "Плазмида", text: "Маленькое кольцо ДНК с мобильными элементами." },
  pores: { title: "Ядерная оболочка и поры", text: "мРНК строится внутри ядра и выходит к рибосомам через поры." },
  ribosomes: { title: "Свободные рибосомы 80S", text: "Читают мРНК и собирают белок. Две красные чёрточки: рибосома остановлена." },
  er: { title: "Эндоплазматическая сеть", text: "На ней сидит большая часть рибосом. Белки сразу попадают внутрь сети." },
  golgi: { title: "Аппарат Гольджи", text: "Сортирует готовые белки и отправляет их наружу или в вакуоль." },
  power: { title: "Митохондрии", text: "Дыхание: дают АТФ. Тускнеют, когда не хватает белков дыхательной цепи." },
  plastid: { title: "Хлоропласты", text: "Ловят свет. Есть только у клеток с сильным локусом фотосинтеза." },
  peroxisome: { title: "Пероксисомы", text: "Здесь каталаза разлагает H₂O₂ на воду и кислород." },
  vacuole: { title: "Вакуоль", text: "Переваривает пищу и хранит запасы." },
  membrane: { title: "Мембрана", text: "Граница клетки: каналы, насосы и рецепторы." },
  wall: { title: "Клеточная стенка", text: "Прочный слой снаружи. Мешает вирусу попасть внутрь." },
  flagellum: { title: "Жгутик", text: "Двигатель клетки. Нарисован, если локус подвижности достаточно силён." },
  eps: { title: "Слой слизи (ЭПС)", text: "Клей биоплёнки вокруг клетки." },
};

const BACTERIAL: Partial<Record<OrganelleId, Card>> = {
  dna: { title: "Нуклеоид", text: "Кольцо ДНК без ядра. Точка: ген. Крестик: разрыв, дуга вокруг него: идёт ремонт. Рибосомы садятся на мРНК прямо у нуклеоида." },
  ribosomes: { title: "Рибосомы 70S", text: "Читают мРНК, пока она ещё строится. Две красные чёрточки: рибосома остановлена." },
  power: { title: "Дыхательная цепь в мембране", text: "Митохондрий у бактерий нет: АТФ даёт сама мембрана. Тускнеет, когда не хватает белков дыхания." },
  plastid: { title: "Тилакоиды", text: "Мембраны, которые ловят свет. Есть при сильном локусе фотосинтеза." },
};

export function organelleCard(id: OrganelleId, domain: CellDetails["domain"]): Card {
  return (domain === "prokaryote" ? BACTERIAL[id] : undefined) ?? COMMON[id];
}

export function genesOf(lab: CellLab, id: OrganelleId): LabGene[] {
  return lab.genes.filter((g) => organelleOf(g.locus, lab.domain) === id);
}

const pct = (v: number) => `${Math.round(v * 100)} %`;

/** What the droplet model really knows about the cell and has to do with this part. */
export function dropletFacts(id: OrganelleId, d: CellDetails, x: XrayState | null = null): { label: string; value: string }[] {
  const conc = (v: number | null) => (v === null ? "нет в капле" : num(v, 3));
  if (id === "dna" || id === "pores") return [{ label: "Локусов есть", value: `${d.activeLociCount} из ${d.loci.length}` }, { label: "Повреждение клетки", value: num(d.physiology.damage, 2) }, ...(x ? [{ label: "Разрывов ДНК", value: num(x.breaks, 1) }] : [])];
  if (id === "plasmid") return [{ label: "Мобильных элементов", value: String(d.mobileCount) }];
  if (id === "power") return [{ label: "Энергия", value: num(d.energy, 1) }, { label: "O₂ вокруг", value: num(d.medium.oxygen, 3) }, { label: "АФК", value: num(d.physiology.ros, 2) }];
  if (id === "plastid") return [{ label: "Свет у клетки", value: pct(d.medium.light) }, { label: "Фотосинтез", value: pct(d.traits.find((t) => t.key === "photo")?.value ?? 0) }];
  if (id === "peroxisome") return [{ label: "H₂O₂ вокруг", value: conc(d.medium.peroxide) }, ...(x ? [{ label: "Каталаза, аллель", value: x.catalase > 0 ? num(x.catalase, 2) : "гена ещё нет" }] : [])];
  if (id === "ribosomes" || id === "er" || id === "golgi") return [{ label: "Скорость синтеза", value: `×${num(d.physiology.growthMult, 2)}` }, { label: "Антибиотик вокруг", value: conc(d.medium.antibiotic) }, ...(x ? [{ label: "Трансляция", value: pct(x.translation) }] : [])];
  if (id === "vacuole") return [{ label: "Запас C / N / P", value: [d.reserveC, d.reserveN, d.reserveP].map((v) => v.toExponential(1)).join(" / ") }];
  if (id === "eps") return [{ label: "ЭПС вокруг", value: num(d.medium.eps, 3) }];
  if (id === "flagellum") return [{ label: "Скорость сейчас", value: num(d.position.speed, 1) }];
  if (id === "wall") return [{ label: "Тело C", value: `${d.structuralCPercent.toFixed(0)} % взрослого` }];
  return [{ label: "pH вокруг", value: num(d.medium.pH, 2) }, { label: "Осмо-стресс", value: pct(d.stresses.osmotic) }];
}
