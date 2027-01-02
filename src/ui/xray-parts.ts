type Pair = readonly [plain: string, science: string];

/** Parts of a cell that can be picked, in the order of the list on the screen. */
const CELL_PART = {
  cystWall: ["Броня спящей клетки", "Оболочка цисты"],
  biofilm: ["Общая слизь", "Матрикс биоплёнки"],
  mates: ["Соседи по слизи", "Соседние клетки биоплёнки"],
  slime: ["Слизь снаружи", "Капсула (ЭПС)"],
  wall: ["Прочная стенка", "Клеточная стенка"],
  sLayer: ["Броня из плиток", "S-слой (белковая решётка)"],
  chitinWall: ["Стенка из хитина", "Клеточная стенка (хитин и глюканы)"],
  budScars: ["Следы от почек", "Почечные рубцы"],
  pellicle: ["Защитная плёнка", "Пелликула"],
  membrane: ["Оболочка клетки", "Плазматическая мембрана"],
  etherMembrane: ["Прочная оболочка клетки", "Мембрана из эфирных липидов"],
  gasVesicles: ["Пузырьки с газом", "Газовые везикулы"],
  rhodopsin: ["Розовые пятна, что ловят свет", "Бактериородопсин (пурпурная мембрана)"],
  potassium: ["Запас калия против соли", "Запас ионов K⁺"],
  pumps: ["Дыхательные белки", "Дыхательная цепь мембраны"],
  frustule: ["Стеклянный домик", "Панцирь (фрустула)"],
  pseudopods: ["Ложные ножки", "Псевдоподии"],
  stingers: ["Капсулы с ядом", "Экструсомы"],
  cilia: ["Реснички", "Реснички (цилии)"],
  mouth: ["Рот", "Клеточный рот (цитостом)"],
  flagellum: ["Хвостик для движения", "Жгутик"],
  archaellum: ["Тонкие хвостики", "Архаеллумы"],
  bud: ["Почка: будущая дочь", "Почка"],
  hooks: ["Крючки", "Адгезины (крючья)"],
  enzymes: ["Капли, растворяющие еду", "Внеклеточные ферменты"],
  pili: ["Короткие волоски", "Пили"],
  nucleus: ["Ядро", "Ядро"],
  macronucleus: ["Большое ядро", "Макронуклеус"],
  micronucleus: ["Малое ядро", "Микронуклеус"],
  chromatin: ["ДНК", "Хроматин"],
  nucleoid: ["ДНК", "Нуклеоид"],
  plasmid: ["Кольцо с лишними генами", "Плазмида"],
  viruses: ["Вирусы внутри", "Вирусные частицы в клетке"],
  nucleolus: ["Ядрышко", "Ядрышко"],
  ribosomes: ["Сборщики белков", "Рибосомы"],
  reticulum: ["Складчатая сеть", "Шероховатый ЭПР"],
  golgi: ["Склад и упаковка", "Аппарат Гольджи"],
  mitochondria: ["Энергостанции", "Митохондрии"],
  chloroplast: ["Зелёные тельца", "Хлоропласты"],
  thylakoids: ["Зелёные слои", "Тилакоиды"],
  carboxysome: ["Ящички для углекислого газа", "Карбоксисомы"],
  foodVacuole: ["Пузырёк с едой", "Пищеварительная вакуоль"],
  sapVacuole: ["Большой пузырь с запасами", "Центральная вакуоль"],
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
  spikes: ["Шипы", "Гликопротеины оболочки"],
  viralEnvelope: ["Жирная оболочка", "Суперкапсид (липидная оболочка)"],
  coreShell: ["Коробка внутри", "Нуклеокапсид"],
  viralGenome: ["Инструкция вируса", "Геном с белками"],
  fibrils: ["Мохнатая шуба", "Поверхностные фибриллы"],
  giantShell: ["Большая коробка", "Капсид гигантского вируса"],
  stargate: ["Ворота-звезда", "Звёздные врата (stargate)"],
  innerMembrane: ["Внутренняя плёнка", "Внутренняя мембрана"],
  giantGenome: ["Очень длинная ДНК", "Геном (двухцепочечная ДНК)"],
  helix: ["Нить ДНК", "Двойная спираль"],
  gene: ["Целый ген", "Фрагмент с геном"],
  bubble: ["Плёнка пузырька", "Липидный бислой везикулы"],
  cargo: ["Груз: кусочек ДНК", "ДНК-груз"],
  antibodyMarks: ["Метки на шипах", "Антитела на гликопротеинах"],
} as const satisfies Record<string, Pair>;

/** Parts that only the plasma cells have (PR 22E). Kept apart from `CELL_PARTS`: a water cell never draws them. */
const BLOOD_PART = {
  hemoglobin: ["Красный носитель кислорода", "Гемоглобин"],
  parasite: ["Паразит внутри", "Малярийный паразит (по стадиям)"],
  weapons: ["Капли с защитным оружием", "Защитные гранулы"],
  receptors: ["Щупики-датчики", "Рецепторы на поверхности"],
  antibodies: ["Метки против врага", "Антитела"],
  markerTags: ["Метки на поверхности", "Поверхностный маркер"],
  shieldCoat: ["Щит от защитников", "Защита от лизиса (щит)"],
  acidCloud: ["Кислое облако вокруг", "Закисление среды (pH)"],
} as const satisfies Record<string, Pair>;

export type BloodPart = keyof typeof BLOOD_PART;
export type CellPart = keyof typeof CELL_PART | BloodPart;
export type ThingPart = keyof typeof THING_PART;
export type PartId = CellPart | ThingPart;

export const PART_NAME: Record<PartId, Pair> = { ...CELL_PART, ...BLOOD_PART, ...THING_PART };
export const CELL_PARTS = Object.keys(CELL_PART) as CellPart[];
export const BLOOD_PARTS = Object.keys(BLOOD_PART) as BloodPart[];
export const THING_PARTS = Object.keys(THING_PART) as ThingPart[];
export const isCellPart = (id: PartId): id is CellPart => id in CELL_PART || id in BLOOD_PART;
export const PART_IDS = Object.keys(PART_NAME) as PartId[];

/** A platelet does not fight in the model: what is drawn as granules in it is named for what they do in life. */
export const isClotGranules = (id: PartId, form: string | undefined): boolean => id === "weapons" && form === "platelet";
const CLOT_NAME: Pair = ["Капли для свёртывания", "Гранулы тромбоцита"];

/** `form`: the blood form of the cell that is shown, where the name depends on it. */
export const partName = (id: PartId, science: boolean, form?: string): string => (isClotGranules(id, form) ? CLOT_NAME : PART_NAME[id])[science ? 1 : 0];
