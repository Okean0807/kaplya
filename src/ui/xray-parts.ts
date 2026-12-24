type Pair = readonly [plain: string, science: string];

/** Parts of a cell that can be picked, in the order of the list on the screen. */
const CELL_PART = {
  cystWall: ["Броня спящей клетки", "Оболочка цисты"],
  biofilm: ["Общая слизь", "Матрикс биоплёнки"],
  mates: ["Соседи по слизи", "Соседние клетки биоплёнки"],
  slime: ["Слизь снаружи", "Капсула (ЭПС)"],
  wall: ["Прочная стенка", "Клеточная стенка"],
  pellicle: ["Защитная плёнка", "Пелликула"],
  membrane: ["Оболочка клетки", "Плазматическая мембрана"],
  pumps: ["Дыхательные белки", "Дыхательная цепь мембраны"],
  frustule: ["Стеклянный домик", "Панцирь (фрустула)"],
  pseudopods: ["Ложные ножки", "Псевдоподии"],
  stingers: ["Капсулы с ядом", "Экструсомы"],
  cilia: ["Реснички", "Реснички (цилии)"],
  mouth: ["Рот", "Клеточный рот (цитостом)"],
  flagellum: ["Хвостик для движения", "Жгутик"],
  hooks: ["Крючки", "Адгезины (крючья)"],
  enzymes: ["Капли, растворяющие еду", "Внеклеточные ферменты"],
  pili: ["Короткие волоски", "Пили"],
  nucleus: ["Ядро", "Ядро"],
  macronucleus: ["Большое ядро", "Макронуклеус"],
  micronucleus: ["Малое ядро", "Микронуклеус"],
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
  carboxysome: ["Ящички для углекислого газа", "Карбоксисомы"],
  foodVacuole: ["Пузырёк с едой", "Пищеварительная вакуоль"],
  contractile: ["Водяной насос", "Сократительная вакуоль"],
  oil: ["Капли масла", "Липидные капли"],
  peroxisome: ["Защита от перекиси", "Пероксисома"],
  granules: ["Запасы", "Запасные гранулы"],
  skeleton: ["Опорные нити", "Цитоскелет"],
  plasm: ["Жидкость клетки", "Цитоплазма"],
} as const satisfies Record<string, Pair>;

/** Parts of a virus, a spore, a piece of DNA and a vesicle. */
const THING_PART = {
  capsid: ["Коробка для ДНК", "Капсид"],
  phageDna: ["ДНК вируса", "Геном фага"],
  donorDna: ["Чужая ДНК внутри", "ДНК прежнего хозяина"],
  sheath: ["Стержень-шприц", "Сократимый хвостовой чехол"],
  baseplate: ["Подошва с шипами", "Базальная пластинка"],
  fibres: ["Ножки-щупальца", "Хвостовые нити"],
  sporeCoat: ["Наружная броня", "Экзоспорий и белковая оболочка"],
  cortex: ["Толстый защитный слой", "Кора (кортекс)"],
  sporeCore: ["Сухая сердцевина", "Сердцевина споры"],
  sporeNucleus: ["Спящее ядро", "Ядро в покое"],
  sporeDna: ["Спящая ДНК", "Уплотнённая ДНК"],
  sporeStore: ["Запас еды", "Запасные вещества"],
  helix: ["Нить ДНК", "Двойная спираль"],
  gene: ["Целый ген", "Фрагмент с геном"],
  bubble: ["Плёнка пузырька", "Липидный бислой везикулы"],
  cargo: ["Груз: кусочек ДНК", "ДНК-груз"],
} as const satisfies Record<string, Pair>;

export type CellPart = keyof typeof CELL_PART;
export type ThingPart = keyof typeof THING_PART;
export type PartId = CellPart | ThingPart;

export const PART_NAME: Record<PartId, Pair> = { ...CELL_PART, ...THING_PART };
export const CELL_PARTS = Object.keys(CELL_PART) as CellPart[];
export const THING_PARTS = Object.keys(THING_PART) as ThingPart[];
export const isCellPart = (id: PartId): id is CellPart => id in CELL_PART;
export const PART_IDS = Object.keys(PART_NAME) as PartId[];

export const partName = (id: PartId, science: boolean): string => PART_NAME[id][science ? 1 : 0];
