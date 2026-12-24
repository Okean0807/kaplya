type Pair = readonly [plain: string, science: string];

/** Parts of a section that can be picked, in the order of the list on the screen. */
export const PART_NAME = {
  slime: ["Слизь снаружи", "Капсула (ЭПС)"],
  wall: ["Прочная стенка", "Клеточная стенка"],
  membrane: ["Оболочка клетки", "Плазматическая мембрана"],
  pumps: ["Дыхательные белки", "Дыхательная цепь мембраны"],
  flagellum: ["Хвостик для движения", "Жгутик"],
  pili: ["Короткие волоски", "Пили"],
  nucleus: ["Ядро", "Ядро"],
  chromatin: ["ДНК", "Хроматин"],
  nucleoid: ["ДНК", "Нуклеоид"],
  plasmid: ["Кольцо с лишними генами", "Плазмида"],
  nucleolus: ["Ядрышко", "Ядрышко"],
  ribosomes: ["Сборщики белков", "Рибосомы"],
  reticulum: ["Складчатая сеть", "Шероховатый ЭПР"],
  golgi: ["Склад и упаковка", "Аппарат Гольджи"],
  mitochondria: ["Энергостанции", "Митохондрии"],
  chloroplast: ["Зелёные тельца", "Хлоропласты"],
  thylakoids: ["Зелёные слои", "Тилакоиды"],
  foodVacuole: ["Пузырёк с едой", "Пищеварительная вакуоль"],
  peroxisome: ["Защита от перекиси", "Пероксисома"],
  granules: ["Запасы", "Запасные гранулы"],
  skeleton: ["Опорные нити", "Цитоскелет"],
  plasm: ["Жидкость клетки", "Цитоплазма"],
} as const satisfies Record<string, Pair>;

export type PartId = keyof typeof PART_NAME;
export const PART_IDS = Object.keys(PART_NAME) as PartId[];

export const partName = (id: PartId, science: boolean): string => PART_NAME[id][science ? 1 : 0];
