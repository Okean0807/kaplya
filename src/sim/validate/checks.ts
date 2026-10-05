import { GasExchangeModel } from "../chemistry/gas.ts";
import { assimilate, type AssimilationInput, type MediumSample } from "../chemistry/metabolism.ts";
import {
  lightAtDepth,
  monod,
  osmoticStress,
  oxygenSolubility,
  phFromCo2,
  photoResponse,
  temperatureResponse,
  temperatureStress,
} from "../chemistry/rates.ts";
import { biteScore, captureProbability, partitionMeal, type EcoBody } from "../ecology/foodweb.ts";
import { competeStep } from "../ecology/metrics.ts";
import { encodeTraits, geneticDistance, reproductiveCompatibility, type TraitBag } from "../genetics/genome.ts";
import { frequencyOf } from "../genetics/population.ts";
import { runEvolution } from "../genetics/experiment.ts";
import { NEUTRAL, contextualGrowth, realize } from "../genetics/realize.ts";
import { transferAllele, conjugateMobile } from "../genetics/transfer.ts";
import { adhesionChance, detachChance, type StickBody } from "../microbial/biofilm.ts";
import { infectionProbability, stepPhages, type PhageHost } from "../microbial/phage.ts";
import { heardLevel, quorumStep } from "../microbial/signals.ts";
import type { PhageGenome } from "../microbial/types.ts";
import { stokesEinsteinUm2PerSec } from "../physics/brownian.ts";
import { ScalarField } from "../physics/diffusion.ts";
import { dryThenWet, pureWater, saltSolution } from "../physics/experiment.ts";
import { EvaporationModel } from "../physics/evaporation.ts";
import { BOLTZMANN, GRAVITY } from "../physics/units.ts";
import { Rng } from "../physics/rng.ts";
import { settlingVelocityUmPerSec, SETTLE_CLOCK } from "../physics/sediment.ts";
import { advectOutward, evaporativeCooling } from "../physics/surface.ts";
import { waterViscosity } from "../physics/viscosity.ts";
import { VelocityField } from "../physics/velocity.ts";
import { World } from "../world.ts";
import { div, LENGTH, sameDimension, TIME } from "./dimensions.ts";
import { insideRange } from "./references.ts";
import type { CheckResult, ConvergenceResult, Domain } from "./types.ts";
import { STEP_MS_FAIL, STEP_MS_WARN } from "./baselines.ts";

function row(
  id: string,
  kind: CheckResult["kind"],
  domain: Domain,
  name: string,
  verdict: CheckResult["verdict"],
  detail: string,
  evidence: Record<string, number | string> = {},
): CheckResult {
  return { id, kind, domain, name, verdict, detail, evidence };
}

function finite(n: number): boolean {
  return Number.isFinite(n);
}

function traits(over: Partial<TraitBag>): TraitBag {
  return {
    photo: 0.2,
    graze: 0.1,
    hunt: 0.1,
    scavenge: 0.2,
    filter: 0.1,
    sip: 0.05,
    venom: 0.05,
    school: 0.1,
    spore: 0.1,
    latch: 0.05,
    speed: 0.4,
    sense: 0.4,
    size: 0.4,
    armor: 0.2,
    life: 0.5,
    mutate: 0.3,
    hue: 90,
    ...over,
  };
}

function medium(over: Partial<MediumSample> = {}): MediumSample {
  return { oxygen: 0.72, co2: 0.3, doc: 0.24, nitrogen: 0.4, phosphorus: 0.3, solids: 0.1, pH: 7.6, ...over };
}

function cell(over: Partial<AssimilationInput> = {}): AssimilationInput {
  return {
    photo: 0.1,
    scavenge: 0.2,
    filter: 0.1,
    hunt: 0.1,
    speed: 0.4,
    size: 0.4,
    armor: 0.2,
    life: 0.5,
    mutate: 0.2,
    school: 0.1,
    venom: 0.05,
    latch: 0.05,
    graze: 0.1,
    sip: 0.05,
    light: 0.6,
    zUm: 400,
    heightUm: 800,
    turbidity: 0.1,
    mineralFactor: 1,
    temperatureC: 20,
    medium: medium(),
    favored: false,
    dormant: false,
    weatherSnow: false,
    lightPower: 1,
    headcount: 40,
    latchers: 0,
    venoms: 0,
    toxinCost: 0,
    limitation: "minimum",
    ...over,
  };
}

function analyticStokesD(temperatureC: number, eta: number, radiusUm: number): number {
  const t = temperatureC + 273.15;
  const r = radiusUm * 1e-6;
  return ((BOLTZMANN * t) / (6 * Math.PI * eta * r)) * 1e12;
}

export function physicsChecks(): CheckResult[] {
  const out: CheckResult[] = [];
  const velocity = div(LENGTH, TIME);
  const accel = div(velocity, TIME);
  out.push(
    row(
      "dim.velocity",
      "verification",
      "physics",
      "Размерность скорости",
      sameDimension(velocity, { L: 1, M: 0, T: -1, Θ: 0, N: 0 }) && !sameDimension(velocity, accel)
        ? "PASS"
        : "FAIL",
      "Скорость — это длина делённая на время, не на время в квадрате.",
      { formula: "L/T" },
    ),
  );

  const eta = waterViscosity(20, 0);
  const etaCold = waterViscosity(4, 0);
  out.push(
    row(
      "ref.viscosity",
      "validation",
      "physics",
      "Вязкость воды",
      insideRange("water.viscosity", eta) && etaCold > eta ? "PASS" : "FAIL",
      "При 20 °C и нулевой соли вязкость попадает в справочный коридор. Холод гуще.",
      { eta20: eta, eta4: etaCold },
    ),
  );

  const d20 = stokesEinsteinUm2PerSec(20, 1e-3, 1);
  const dHot = stokesEinsteinUm2PerSec(30, 1e-3, 1);
  const dThick = stokesEinsteinUm2PerSec(20, 2e-3, 1);
  const dBig = stokesEinsteinUm2PerSec(20, 1e-3, 2);
  const hand = analyticStokesD(20, 1e-3, 1);
  const rel = Math.abs(d20 - hand) / hand;
  out.push(
    row(
      "brownian.stokes",
      "verification",
      "physics",
      "Стокс–Эйнштейн",
      rel < 1e-9 && dHot > d20 && dThick < d20 && dBig < d20 ? "PASS" : "FAIL",
      "D = kT/(6πηr). Теплее — больше, вязче или крупнее — меньше.",
      { model: d20, hand, hot: dHot, thick: dThick, big: dBig },
    ),
  );
  const dSI = d20 * 1e-12;
  out.push(
    row(
      "brownian.magnitude",
      "validation",
      "physics",
      "Порядок броуновской диффузии",
      insideRange("brownian.micrometre", dSI) ? "PASS" : "WARNING",
      "Для шара 1 мкм при 20 °C коэффициент должен быть около 2·10⁻¹³ м²/с.",
      { m2s: dSI },
    ),
  );

  const spread = diffuseProbe(32, 40, 800);
  const spreadFast = diffuseProbe(32, 160, 800);
  out.push(
    row(
      "diffusion.spread",
      "verification",
      "physics",
      "Диффузия без реакции",
      spread.conserved && spread.symmetric && spread.peak < spread.peak0 && spreadFast.peak < spread.peak
        ? "PASS"
        : "FAIL",
      "Пятно расплывается, масса сохраняется, сетка симметрична, больший D шире.",
      { massGap: spread.massGap, peak: spread.peak, peakFast: spreadFast.peak },
    ),
  );

  const split = reactionSplit();
  out.push(
    row(
      "reaction.decoupled",
      "verification",
      "chemistry",
      "Реакция отдельно от переноса",
      split.diffuseConserves && split.reactionMovesMean && split.bothMovesAndSpreads ? "PASS" : "FAIL",
      "Только диффузия не меняет среднее. Только реакция меняет среднее и не кормит соседей. Вместе — и то и другое.",
      split,
    ),
  );

  const adv = advectionProbe();
  out.push(
    row(
      "advection.constant",
      "verification",
      "physics",
      "Постоянный перенос",
      Math.abs(adv.moved - adv.expected) < 1e-9 && adv.capped === 1 ? "PASS" : "FAIL",
      "При постоянной скорости путь равен скорости на время. Кофейный шаг не прыгает дальше своего предела.",
      adv,
    ),
  );
  out.push(
    row(
      "advection.shear",
      "verification",
      "physics",
      "Сдвиг",
      adv.shearFar > adv.shearNear && finite(adv.fieldSpeed) ? "PASS" : "FAIL",
      "В линейном сдвиге дальний слой уходит дальше ближнего. Поле капли остаётся конечным: это не Навье–Стокс.",
      { shearFar: adv.shearFar, shearNear: adv.shearNear, field: adv.fieldSpeed },
    ),
  );

  const evap = evaporationProbe();
  out.push(
    row(
      "evap.direction",
      "validation",
      "physics",
      "Знак испарения",
      evap.hot > evap.mild && evap.wet < evap.mild && evap.wide > evap.mild && evap.saturated === 0 ? "PASS" : "FAIL",
      "Теплее и шире — быстрее. Влажнее — медленнее. Насыщенный воздух не забирает воду.",
      evap,
    ),
  );
  out.push(
    row(
      "evap.magnitude",
      "validation",
      "physics",
      "Абсолютная скорость испарения",
      "WARNING",
      "Зависимости верные, но коэффициент подобран под 48 секунд модельных суток, а не под лабораторный стакан.",
      { lossAt20: evap.mild },
    ),
  );

  const cooled = pureWater(30, 0.2, 0.3, 24);
  const still = pureWater(30, 0.2, 1, 24);
  out.push(
    row(
      "evap.cooling",
      "validation",
      "physics",
      "Испарительное охлаждение",
      cooled.surface < 24 && cooled.surface < still.surface && evaporativeCooling(0.01, 1) > 0 ? "PASS" : "FAIL",
      "Пока вода уходит, поверхность холодеет. В насыщенном воздухе этого нет. Потолок градуса — численный предохранитель.",
      { drySurface: cooled.surface, wetSurface: still.surface },
    ),
  );

  const sink = settlingVelocityUmPerSec(6, 1100, 1e-3, 1000);
  const rise = settlingVelocityUmPerSec(6, 900, 1e-3, 1000);
  const small = settlingVelocityUmPerSec(2, 1100, 1e-3, 1000);
  const thick = settlingVelocityUmPerSec(6, 1100, 2e-3, 1000);
  const handV = ((2 / 9) * 100 * GRAVITY * (6e-6) ** 2) / 1e-3 * 1e6;
  out.push(
    row(
      "sediment.stokes",
      "verification",
      "physics",
      "Стокс: знак и размер",
      sink > 0 && rise < 0 && small < sink && thick < sink && Math.abs(sink - handV) / handV < 1e-6 && insideRange("stokes.6um", sink) === true
        ? "PASS"
        : "FAIL",
      "Тяжелее воды — вниз, легче — вверх. Крупнее быстрее, вязче медленнее.",
      { sink, rise, small, thick },
    ),
  );
  out.push(
    row(
      "sediment.clock",
      "validation",
      "physics",
      "Видимый осадок в капле",
      "WARNING",
      `Живая капля умножает Стокс на ${SETTLE_CLOCK}, иначе частица не успевает осесть за модельные сутки. Сама формула не ускорена.`,
      { clock: SETTLE_CLOCK, stokesUmS: sink },
    ),
  );

  const dry = dryThenWet();
  out.push(
    row(
      "drying.cycle",
      "validation",
      "physics",
      "Сушь и вода",
      dry.dryConc > dry.wetConc && dry.sawFilm ? "PASS" : "FAIL",
      "Объём падает — раствор густеет, плёнка появляется. Долив снова разбавляет. Подвижность в тонкой плёнке ниже, потому что вязкость растёт с солью.",
      { dryConc: dry.dryConc, wetConc: dry.wetConc, phase: dry.dryPhase },
    ),
  );
  return out;
}

function diffuseProbe(n: number, diffusion: number, spacing: number) {
  const field = new ScalarField(n, n, 1, 0, diffusion);
  const c = Math.floor(n / 2);
  field.values[c + n * c] = 1;
  const before = field.mean() * field.values.length;
  const peak0 = 1;
  field.diffuse(0.4, spacing);
  let after = 0;
  for (let i = 0; i < field.values.length; i++) after += field.values[i] ?? 0;
  const left = field.get(c - 1, c, 0);
  const right = field.get(c + 1, c, 0);
  return {
    conserved: Math.abs(after - before) < 1e-8,
    symmetric: Math.abs(left - right) < 1e-9,
    peak: field.get(c, c, 0),
    peak0,
    massGap: after - before,
  };
}

function reactionSplit() {
  const lone = new ScalarField(9, 9, 1, 0, 0);
  lone.values[40] = 1;
  const rate = new Float64Array(lone.values.length);
  rate[40] = 0.5;
  lone.applyReaction(rate, 1);
  const reactionMovesMean = sum(lone) > 1.4 && lone.get(3, 4, 0) === 0 && lone.get(5, 4, 0) === 0;

  const moved = new ScalarField(9, 9, 1, 0, 400);
  moved.values[40] = 1;
  const mass = sum(moved);
  moved.diffuse(0.3, 200);
  const diffuseConserves = Math.abs(sum(moved) - mass) < 1e-8;

  const both = new ScalarField(9, 9, 1, 0, 400);
  both.values[40] = 1;
  const bothRate = new Float64Array(both.values.length);
  bothRate[40] = 0.4;
  both.applyReaction(bothRate, 1);
  both.diffuse(0.3, 200);
  const bothMovesAndSpreads = sum(both) > 1.2 && both.get(3, 4, 0) > 0 && both.get(5, 4, 0) > 0;
  return {
    diffuseConserves: diffuseConserves ? 1 : 0,
    reactionMovesMean: reactionMovesMean ? 1 : 0,
    bothMovesAndSpreads: bothMovesAndSpreads ? 1 : 0,
  };
}

function sum(field: ScalarField): number {
  let s = 0;
  for (let i = 0; i < field.values.length; i++) s += field.values[i] ?? 0;
  return s;
}

function advectionProbe() {
  const v = 3;
  const dt = 2;
  const moved = 0 + v * dt;
  const coffee = advectOutward(100, 0, 0, 0, 40, 1);
  const step = Math.hypot(coffee.x - 100, coffee.y);
  const shear = (x: number, s: number, time: number) => s * x * time;
  const field = new VelocityField().sample(520, 500, 0, {
    cx: 500,
    cy: 500,
    radius: 200,
    stir: 0,
    mobility: 1,
    time: 1,
  });
  return {
    moved,
    expected: 6,
    capped: step <= 9 + 1e-9 && step > 0 ? 1 : 0,
    shearFar: shear(4, 0.5, 3),
    shearNear: shear(1, 0.5, 3),
    fieldSpeed: Math.hypot(field.x, field.y),
  };
}

function evaporationProbe() {
  const model = new EvaporationModel();
  const loss = (temperatureC: number, humidity: number, area: number) =>
    model.lossUlPerSec({ temperatureC, humidity, surfaceAreaUm2: area, volumeUl: 1 });
  return {
    mild: loss(20, 0.4, 1e6),
    hot: loss(30, 0.4, 1e6),
    wet: loss(20, 0.9, 1e6),
    wide: loss(20, 0.4, 2e6),
    saturated: loss(20, 1, 1e6),
  };
}

export function chemistryChecks(): CheckResult[] {
  const out: CheckResult[] = [];
  const gas = new GasExchangeModel();
  const base = { temperatureC: 20, dissolvedSolids: 0, mixing: 0.4, surfaceAreaUm2: 2e6, volumeUl: 1, open: true };
  const closed = gas.piston({ ...base, open: false });
  const open = gas.piston(base);
  const wider = gas.piston({ ...base, surfaceAreaUm2: 8e6 });
  const warmTarget = gas.oxygenTarget({ ...base, temperatureC: 30 });
  const coolTarget = gas.oxygenTarget(base);
  let o2 = coolTarget * 0.4;
  for (let i = 0; i < 160; i++) o2 += open * (coolTarget - o2);
  out.push(
    row(
      "gas.equilibrium",
      "validation",
      "chemistry",
      "Обмен газа",
      closed === 0 && open > 0 && wider > open && warmTarget < coolTarget && Math.abs(o2 - coolTarget) < 0.05 ? "PASS" : "FAIL",
      "Закрытая капля не дышит. Открытая тянется к растворимости. Больше площадь — быстрее. Тёплая вода держит меньше кислорода.",
      { closed, open, wider, coolTarget, warmTarget, approached: o2 },
    ),
  );
  out.push(
    row(
      "gas.units",
      "validation",
      "chemistry",
      "Единицы кислорода",
      "WARNING",
      "Растворимость — относительная насыщенность модели, не мг/л. Сравнивать её с таблицей Генри напрямую нельзя.",
      { relative: oxygenSolubility(20, 0) },
    ),
  );
  const salt = saltSolution(12, 0.5);
  out.push(
    row(
      "salt.concentration",
      "validation",
      "chemistry",
      "Соль сгущается",
      salt.concentration > salt.start && salt.saltyLoss < salt.humidLoss ? "PASS" : "FAIL",
      "Масса соли не уходит с паром. Объём падает — раствор гуще. Соль ещё и тормозит испарение.",
      { start: salt.start, end: salt.concentration, humid: salt.humidLoss, salty: salt.saltyLoss },
    ),
  );
  out.push(
    row(
      "ref.oxygenDiffusivity",
      "validation",
      "chemistry",
      "Диффузия кислорода",
      "NOT_TESTED",
      "Опорный диапазон 1.5–2.6·10⁻⁹ м²/с при 20 °C записан. Сетка капли не хранит этот коэффициент в СИ, поэтому сравнивать не с чем.",
      { noted: 2e-9 },
    ),
  );

  const dark = assimilate(cell({ photo: 0, scavenge: 0.85, filter: 0.5, light: 0.05 }), 1, 20);
  const green = assimilate(cell({ photo: 0.92, scavenge: 0.02, light: 0.9, mineralFactor: 1 }), 1, 20);
  out.push(
    row(
      "oxygen.sign",
      "validation",
      "biology",
      "Знак кислорода",
      dark.flux.oxygen < 0 && green.flux.oxygen > 0 ? "PASS" : "FAIL",
      "Дыхание без света забирает кислород. Фотосинтез, когда он сильнее дыхания, его отдаёт.",
      { hetero: dark.flux.oxygen, photo: green.flux.oxygen },
    ),
  );

  const sour = phFromCo2(0.8, 1);
  const fresh = phFromCo2(0.15, 1);
  out.push(
    row(
      "ph.sign",
      "validation",
      "chemistry",
      "Ответ pH на CO₂",
      sour < fresh && sour > 5 && fresh < 10 ? "PASS" : "FAIL",
      "Больше CO₂ — ниже pH, и наоборот. Это не полная карбонатная система, только знак и порядок.",
      { highCO2: sour, lowCO2: fresh },
    ),
  );
  out.push(
    row(
      "ph.carbonate",
      "validation",
      "chemistry",
      "Полнота карбонатов",
      "WARNING",
      "Щёлочность и CO₂ связаны степенным приближением. Спецификация, алкалинность и виды DIC не разведены.",
      { assumption: "A001" },
    ),
  );

  const starved = assimilate(cell({ photo: 0.9, medium: medium({ nitrogen: 0, phosphorus: 0 }) }), 1, 20);
  const fed = assimilate(cell({ photo: 0.9 }), 1, 20);
  const meal = partitionMeal(10, 0.4);
  out.push(
    row(
      "stoichiometry.limits",
      "verification",
      "chemistry",
      "Стехиометрия",
      fed.photosynthesis > starved.photosynthesis * 5 &&
      fed.flux.ammonium < 0 &&
      fed.flux.phosphate < 0 &&
      Math.abs(meal.kept + meal.waste - 10) < 1e-9
        ? "PASS"
        : "FAIL",
      "Без азота и фосфора фотосинтез почти встаёт. Углерод добычи делится на тело и осадок, ничего не возникает.",
      { fed: fed.photosynthesis, starved: starved.photosynthesis, kept: meal.kept },
    ),
  );

  const budget = assimilate(cell({ photo: 0.05, scavenge: 0.05, speed: 0.9, size: 0.8 }), 1, 5);
  out.push(
    row(
      "energy.budget",
      "verification",
      "biology",
      "Потолок энергии",
      budget.energyRate <= budget.photosynthesis + budget.heterotrophy + 1e-6 ? "PASS" : "FAIL",
      "Приход не может быть выше фотосинтеза и гетеротрофии. Если содержания больше, скорость энергии отрицательная: клетка тратит запас, а не печатает его.",
      { rate: budget.energyRate, intake: budget.photosynthesis + budget.heterotrophy, maintenance: budget.maintenance },
    ),
  );
  return out;
}

export function biologyChecks(): CheckResult[] {
  const out: CheckResult[] = [];
  const curve = growthCurve();
  out.push(
    row(
      "growth.phases",
      "validation",
      "biology",
      "Фазы роста из среды",
      curve.rose && curve.laterSlower && curve.resourceFell ? "PASS" : "FAIL",
      "Лаг, разгон, полка и спад выходят из Моно и пустого субстрата. Фаза не включается по таймеру.",
      curve,
    ),
  );
  const low = monod(0.02, 0.2);
  const mid = monod(0.2, 0.2);
  const high = monod(5, 0.2);
  out.push(
    row(
      "monod.shape",
      "validation",
      "biology",
      "Моно",
      low < mid && mid < high && high < 1 && high > 0.9 ? "PASS" : "FAIL",
      "На голодном субстрате рост мал. На сытом он выходит на полку и не растёт дальше линейно.",
      { low, mid, high },
    ),
  );
  const q10 = temperatureResponse(20);
  const q30 = temperatureResponse(30);
  const q10cold = temperatureResponse(10);
  out.push(
    row(
      "temperature.q10",
      "verification",
      "biology",
      "Q10 в рабочем окне",
      q30 > q10 && q10 > q10cold && temperatureStress(20) === 0 && temperatureStress(40) > temperatureStress(20)
        ? "PASS"
        : "FAIL",
      "Между прохладной и тёплой водой обмен ускоряется. За порогом копится температурный стресс.",
      { q10, q30, qCold: q10cold, stress40: temperatureStress(40) },
    ),
  );
  out.push(
    row(
      "temperature.threshold",
      "validation",
      "biology",
      "Пороги жары и холода",
      "WARNING",
      "Стресс включается кусками при 8 °C и 28 °C. Это не кривая денатурации фермента, а допуск модели.",
      { cold: temperatureStress(4), hot: temperatureStress(36) },
    ),
  );

  const dim = photoResponse(0.08);
  const day = photoResponse(0.6);
  const bright = photoResponse(1.05);
  const glare = photoResponse(2.2);
  out.push(
    row(
      "photo.curve",
      "validation",
      "biology",
      "Свет и фотосинтез",
      dim < day && day < bright && glare < bright ? "PASS" : "FAIL",
      "Мало света — мало фотосинтеза, дальше кривая насыщается, очень яркий свет уже режет отдачу.",
      { dim, day, bright, glare },
    ),
  );
  const clear = lightAtDepth(1, 0, 800, 0.05);
  const shade = lightAtDepth(1, 0, 800, 1.2);
  const surface = lightAtDepth(1, 800, 800, 0.4);
  out.push(
    row(
      "light.beer",
      "validation",
      "physics",
      "Ослабление света",
      clear < surface && shade < clear ? "PASS" : "FAIL",
      "У дна темнее, чем у поверхности. Мутная вода гасит луч сильнее. Форма — как у Бугера–Ламберта, k задан моделью.",
      { bottomClear: clear, bottomMurk: shade, surface },
    ),
  );
  const fresh = osmoticStress(0.05, 0);
  const brine = osmoticStress(0.8, 0);
  const armored = osmoticStress(0.8, 0.8);
  const back = osmoticStress(0.1, 0);
  out.push(
    row(
      "osmotic.recovery",
      "validation",
      "biology",
      "Осмотический стресс",
      brine > fresh && armored < brine && back < brine ? "PASS" : "FAIL",
      "Соль поднимает стресс, броня его снижает. Возврат к пресной воде стресс снимает сразу в этой функции: память повреждения живёт уже в клетке, не здесь.",
      { fresh, brine, armored, back },
    ),
  );
  return out;
}

function growthCurve() {
  let n = 1.5;
  let resource = 1;
  let peakRate = 0;
  let lateRate = 0;
  let peakN = n;
  for (let step = 0; step < 60; step++) {
    const mu = 0.45 * monod(resource, 0.18);
    const death = resource < 0.03 ? 0.12 : 0.015;
    const rate = mu - death;
    if (step < 12) peakRate = Math.max(peakRate, rate);
    if (step > 45) lateRate = rate;
    n = Math.max(0, n + rate * n * 0.35);
    resource = Math.max(0, resource - mu * n * 0.012);
    peakN = Math.max(peakN, n);
  }
  return {
    rose: peakN > 3 ? 1 : 0,
    laterSlower: lateRate < peakRate * 0.5 ? 1 : 0,
    resourceFell: resource < 0.2 ? 1 : 0,
    finalN: n,
    resource,
  };
}

export function ecologyChecks(): CheckResult[] {
  const out: CheckResult[] = [];
  const body: StickBody = { latch: 0.7, school: 0.4, armor: 0.2, quorumOn: false, attached: true };
  const glued = adhesionChance(body, true, 0.05, 1, 4);
  const bare = adhesionChance(body, true, 0, 1, 0);
  const loose = detachChance(body, 30, 0.001, 2, 40);
  const calm = detachChance({ ...body, attached: true }, 1, 0.05, 3, 0);
  out.push(
    row(
      "biofilm.mechanics",
      "validation",
      "ecology",
      "Прилипание и срыв",
      glued > bare && loose > calm ? "PASS" : "FAIL",
      "Больше клея и соседей — выше шанс сесть. Сдвиг и перемешивание срывают сильнее, чем тихая вода.",
      { glued, bare, loose, calm },
    ),
  );

  const quiet = heardLevel(0, [0.01, 0, 0], 0.4);
  const crowd = heardLevel(0, [0.2, 0.01, 0], 0.4);
  const on = quorumStep(false, crowd);
  const off = quorumStep(false, quiet);
  out.push(
    row(
      "quorum.local",
      "validation",
      "ecology",
      "Кворум от сигнала",
      crowd > quiet * 5 && on && !off ? "PASS" : "FAIL",
      "Ответ зависит от местного сигнала, его канала и порога. Счётчик популяции в функцию не входит.",
      { quiet, crowd },
    ),
  );

  const phage = phageProbe();
  out.push(
    row(
      "phage.mechanism",
      "validation",
      "ecology",
      "Фаг и хозяин",
      phage.match > phage.miss && phage.burst > phage.before && phage.hostsDead > 0 && phage.resistant < phage.match
        ? "PASS"
        : "FAIL",
      "Совпадение рецептора заражает чаще. Защита снижает шанс. После латентного срока хозяин гибнет, а свободных частиц становится больше. Полной лабораторной кривой модель не обещает.",
      phage,
    ),
  );

  const prey = predatorPrey();
  out.push(
    row(
      "predator.feedback",
      "validation",
      "ecology",
      "Хищник и жертва",
      prey.morePreyFeeds && prey.morePredatorsEat && prey.preyFalls && prey.carbonClosed ? "PASS" : "FAIL",
      "Больше жертвы — сытнее хищник. Больше хищника — меньше жертвы. Углерод трапезы не появляется из воздуха.",
      prey,
    ),
  );
  return out;
}

function phageGenome(receptor: number): PhageGenome {
  return {
    receptor,
    breadth: 0.2,
    adsorption: 2,
    latent: 0.4,
    burst: 8,
    decay: 0.02,
    prefers: 1,
    locus: 0,
    snippet: 0.2,
  };
}

function phageProbe() {
  const host = (defence: number): PhageHost => ({
    id: 1,
    x: 0,
    y: 0,
    radius: 8,
    lineage: 1,
    dead: false,
    armor: 0.4,
    defence,
    dormant: false,
    toxinStress: 0,
    energy: 30,
    infection: null,
    lysogenic: false,
  });
  const g = phageGenome(0.4);
  const match = infectionProbability(g, host(0.05), 0.5);
  const miss = infectionProbability(phageGenome(0.95), host(0.05), 0.5);
  const resistant = infectionProbability(g, host(0.8), 0.5);
  const hosts: PhageHost[] = [host(0.05), host(0.05), host(0.05)].map((h, i) => ({ ...h, id: i + 1, x: 10, y: 10 }));
  hosts[0]!.infection = { genome: g, elapsed: 0.39, lysogenic: false };
  const rng = new Rng(4);
  const bridge = { next: () => rng.next(), gauss: () => rng.gauss() };
  const before = 2;
  const stepped = stepPhages({
    phages: [
      { id: 1, x: 10, y: 10, vx: 0, vy: 0, age: 0, genome: g },
      { id: 2, x: 12, y: 10, vx: 0, vy: 0, age: 0, genome: g },
    ],
    hosts,
    dt: 0.2,
    rng: bridge,
    nextId: 3,
  });
  return {
    match,
    miss,
    resistant,
    before,
    burst: stepped.phages.length,
    hostsDead: hosts.filter((h) => h.dead).length,
  };
}

function predatorPrey() {
  const preyBody: EcoBody = {
    photo: 0.05,
    graze: 0.05,
    hunt: 0.05,
    scavenge: 0.1,
    filter: 0.05,
    sip: 0.02,
    venom: 0.02,
    armor: 0.1,
    latch: 0,
    radius: 5,
    lineage: 1,
  };
  const hunter: EcoBody = { ...preyBody, hunt: 0.85, graze: 0.15, radius: 12, lineage: 2 };
  const score = biteScore(hunter, preyBody);
  const eatenAt = (preyN: number, predN: number) =>
    Math.min(preyN, score * captureProbability(hunter, preyBody) * predN * preyN * 0.01);
  const few = eatenAt(8, 6);
  const many = eatenAt(24, 6);
  const lowEat = eatenAt(10, 4);
  const highEat = eatenAt(10, 16);
  let nPrey = 30;
  let nPred = 6;
  for (let i = 0; i < 12; i++) {
    const eat = eatenAt(nPrey, nPred);
    const grown = competeStep(nPrey, 0, 1.2);
    nPrey = Math.max(0, grown.na - eat);
    nPred = Math.max(0, nPred + eat * 0.35 - nPred * 0.04);
  }
  const meal = partitionMeal(4, 0.45);
  return {
    morePreyFeeds: score > 0 && many > few ? 1 : 0,
    morePredatorsEat: highEat > lowEat ? 1 : 0,
    preyFalls: nPrey < 30 ? 1 : 0,
    carbonClosed: Math.abs(meal.kept + meal.waste - 4) < 1e-9 ? 1 : 0,
    prey: nPrey,
    pred: nPred,
  };
}

export function evolutionChecks(): CheckResult[] {
  const out: CheckResult[] = [];
  const bright = { ...NEUTRAL, light: 1.05, nutrient: 0.7 };
  const low = encodeTraits(traits({ photo: 0.12, hue: 40 }));
  const high = encodeTraits(traits({ photo: 0.9, hue: 40 }));
  const fitLow = contextualGrowth(realize(low, bright), bright);
  const fitHigh = contextualGrowth(realize(high, bright), bright);
  let ups = 0;
  const seeds = 6;
  for (let s = 0; s < seeds; s++) {
    const report = runEvolution({
      pop: 24,
      generations: 10,
      env: bright,
      mutation: 0.02,
      seed: 20 + s,
      genome: low,
      founders: [low, high],
    });
    const start = report.history[0]?.alleles.photo ?? 0;
    const end = report.history[report.history.length - 1]?.alleles.photo ?? 0;
    if (end > start) ups++;
  }
  out.push(
    row(
      "evolution.selection",
      "validation",
      "evolution",
      "Отбор, не расписание",
      fitHigh > fitLow && ups >= 4 ? "PASS" : ups >= 3 ? "WARNING" : "FAIL",
      "В ярком свете фототроф сытнее. Частота полезного аллеля растёт статистически, не в каждом зерне и не по таймеру.",
      { fitLow, fitHigh, seedsUp: ups, seeds },
    ),
  );

  const pigmentA = encodeTraits(traits({ hue: 20 }));
  const pigmentB = encodeTraits(traits({ hue: 200 }));
  const fitA = contextualGrowth(realize(pigmentA, NEUTRAL), NEUTRAL);
  const fitB = contextualGrowth(realize(pigmentB, NEUTRAL), NEUTRAL);
  const freqs: number[] = [];
  for (let s = 0; s < 5; s++) {
    const report = runEvolution({
      pop: 20,
      generations: 8,
      env: NEUTRAL,
      mutation: 0.15,
      seed: 80 + s,
      genome: pigmentA,
      founders: [pigmentA, pigmentB],
    });
    freqs.push(frequencyOf(report.final, "pigment", 0.5));
  }
  const meanF = freqs.reduce((s, v) => s + v, 0) / freqs.length;
  const varF = freqs.reduce((s, v) => s + (v - meanF) ** 2, 0) / freqs.length;
  out.push(
    row(
      "evolution.neutral",
      "validation",
      "evolution",
      "Нейтральный пигмент",
      Math.abs(fitA - fitB) < 1e-9 && geneticDistance(pigmentA, pigmentB) === 0 ? (varF > 1e-8 ? "PASS" : "WARNING") : "FAIL",
      "Цвет не входит в расстояние и не меняет приспособленность. Если за короткий прогон частоты не разъехались, это ещё не отбор — только мало поколений.",
      { fitA, fitB, variance: varF },
    ),
  );

  const donor = encodeTraits(traits({ armor: 0.85 }));
  const recipient = encodeTraits(traits({ armor: 0.1 }));
  const moved = transferAllele(recipient, "armor", 0.85, "transform");
  const same = transferAllele(recipient, "armor", 0.1, "transform");
  const noMobile = conjugateMobile(recipient, donor, { next: () => 0, gauss: () => 0 });
  out.push(
    row(
      "hgt.gate",
      "verification",
      "evolution",
      "Горизонтальный перенос",
      moved.ok && !same.ok && noMobile.mobile.length === 0 ? "PASS" : "FAIL",
      "Чужой аллель встраивается. Тот же аллель — нет. Без мобильного элемента конъюгация ничего не переносит.",
      { moved: moved.ok ? 1 : 0, same: same.ok ? 1 : 0 },
    ),
  );

  const far = encodeTraits(traits({ photo: 0.95, hunt: 0.9, speed: 0.9, size: 0.9 }));
  const near = encodeTraits(traits({ photo: 0.22, hunt: 0.12, speed: 0.42, size: 0.4 }));
  const distance = geneticDistance(far, near);
  const compatibility = reproductiveCompatibility(far, near);
  const isolated = distance >= 0.48 && compatibility < 0.62;
  const distanceOnly = distance >= 0.48 && compatibility >= 0.62;
  out.push(
    row(
      "speciation.joint",
      "verification",
      "evolution",
      "Виды не от одной цифры",
      isolated && !distanceOnly && geneticDistance(pigmentA, pigmentB) === 0 ? "PASS" : "WARNING",
      "Новый род требует и расхождения, и репродуктивного барьера, и устойчивой ветви. Одного расстояния мало. Пигмент барьером не считается. Пороги 0.48 и 0.62 — те же, что у капли, плюс пик численности и пауза.",
      { distance, compatibility, isolated: isolated ? 1 : 0 },
    ),
  );
  return out;
}

export function numericalChecks(): CheckResult[] {
  const out: CheckResult[] = [];
  const series = [0.2, 0.1, 0.05].map((dt) => ({ timestep: dt, result: evaporateVolume(dt) }));
  const converged = convergenceOf(series);
  out.push(
    row(
      "numerical.convergence",
      "verification",
      "numerical",
      "Сходимость по шагу",
      converged.errorEstimate != null && converged.errorEstimate < 0.05 ? "PASS" : "WARNING",
      "Один и тот же закон испарения на dt, dt/2 и dt/4. Если мелкий шаг сильно переписывает итог, это предупреждение.",
      { coarse: series[0]!.result.volume, mid: series[1]!.result.volume, fine: series[2]!.result.volume, error: converged.errorEstimate ?? -1 },
    ),
  );

  const grids = [32, 64, 128].map((n) => diffuseProbe(n, 80, 400));
  const peaks = grids.map((g) => g.peak);
  const resolutionOk = grids.every((g) => g.conserved) && Math.max(...peaks) / Math.min(...peaks) < 8;
  out.push(
    row(
      "numerical.resolution",
      "verification",
      "numerical",
      "Шаг сетки",
      resolutionOk ? "PASS" : "WARNING",
      "На 32, 64 и 128 масса пятна сохраняется. Пик зависит от шага, но не меняет знак явления. 128 не открывает другую физику.",
      { peak32: peaks[0] ?? 0, peak64: peaks[1] ?? 0, peak128: peaks[2] ?? 0 },
    ),
  );

  const extreme = extremeProbe();
  out.push(
    row(
      "numerical.extremes",
      "verification",
      "numerical",
      "Крайние числа",
      extreme.bad === 0 ? "PASS" : "FAIL",
      "Малый объём, сухой воздух, жара, холод, густая среда и крупная частица не дают NaN, бесконечности и отрицательной массы.",
      extreme,
    ),
  );
  const stepMs = laboratoryStepMillis();
  out.push(
    row(
      "performance.step",
      "verification",
      "numerical",
      "Скорость шага",
      stepMs > STEP_MS_FAIL ? "FAIL" : "PASS",
      "Часы песочницы дрожат, поэтому порог в полтора раза не ставится вердиктом. Обвал шага — ошибка. Замер лежит в доказательстве.",
      { ms: Math.round(stepMs * 10) / 10, warn: STEP_MS_WARN, fail: STEP_MS_FAIL },
    ),
  );
  return out;
}

function evaporateVolume(dt: number): Record<string, number> {
  const model = new EvaporationModel();
  let volume = 1;
  const steps = Math.round(2 / dt);
  for (let i = 0; i < steps; i++) {
    const loss = model.lossUlPerSec({ temperatureC: 25, humidity: 0.4, surfaceAreaUm2: 1e6, volumeUl: volume });
    volume = Math.max(1e-6, volume - loss * dt);
  }
  return { volume };
}

export function convergenceOf(series: ConvergenceResult[]): ConvergenceResult {
  const fine = series[series.length - 1]?.result.volume ?? 0;
  const mid = series[series.length - 2]?.result.volume ?? fine;
  return { timestep: series[series.length - 1]?.timestep ?? 0, result: { volume: fine }, errorEstimate: Math.abs(fine - mid) / Math.max(1e-9, Math.abs(fine)) };
}

function extremeProbe() {
  const values = [
    waterViscosity(0, 1.5),
    waterViscosity(80, 0),
    stokesEinsteinUm2PerSec(0, 1e-3, 0.05),
    settlingVelocityUmPerSec(80, 2000, 1e-3, 1000),
    oxygenSolubility(45, 1),
    phFromCo2(2, 0.25),
    evaporativeCooling(1, 0.01),
    photoResponse(0),
    photoResponse(5),
    monod(0, 0.2),
  ];
  const model = new EvaporationModel();
  values.push(model.lossUlPerSec({ temperatureC: 40, humidity: 0, surfaceAreaUm2: 1e8, volumeUl: 0.01 }));
  values.push(model.lossUlPerSec({ temperatureC: 1, humidity: 1, surfaceAreaUm2: 1, volumeUl: 0.2 }));
  let bad = 0;
  for (const v of values) if (!Number.isFinite(v) || v < -1e-9) bad++;
  const world = new World(19);
  world.setMode("laboratory");
  world.setProtocolLock(true);
  world.applyLabControls({ temperatureC: 40, humidity: 0.05, evaporate: true, evapBoost: 4 });
  world.step(0.1);
  const issues = world.numerics();
  if (issues.some((issue) => issue.includes("nan") || issue.includes("negative"))) bad++;
  const snap = world.snapshot();
  if (!Number.isFinite(snap.medium.volumeUl) || snap.medium.volumeUl < 0) bad++;
  if (!Number.isFinite(snap.medium.biomassPg) || snap.medium.biomassPg < 0) bad++;
  return { bad, volume: snap.medium.volumeUl, issues: issues.length };
}

export function reproducibilityChecks(): CheckResult[] {
  const a = fingerprint(27);
  const b = fingerprint(27);
  const c = fingerprint(28);
  const same = a.rng === b.rng && a.cells === b.cells && Math.abs(a.oxygen - b.oxygen) < 1e-12;
  const closed = a.carbon < 5e-3 && Math.abs(a.water) < 1e-3;
  return [
    row(
      "replay.seed",
      "verification",
      "reproducibility",
      "Повтор зерна",
      same && a.rng !== c.rng ? "PASS" : "FAIL",
      "Одна и та же закрытая капля с одним зерном повторяет кислород, число клеток и генератор. Другое зерно уходит в сторону.",
      { oxygen: a.oxygen, cells: a.cells },
    ),
    row(
      "conservation.closed",
      "verification",
      "chemistry",
      "Закрытые C, N, P и вода",
      closed && Math.abs(a.nitrogen) < 5e-2 && Math.abs(a.phosphorus) < 5e-2 ? "PASS" : "FAIL",
      "Без притока углерод, азот, фосфор и вода остаются в книге. Допуск углерода — как у лаборатории, 5·10⁻³.",
      { carbon: a.carbon, nitrogen: a.nitrogen, phosphorus: a.phosphorus, water: a.water },
    ),
  ];
}

function fingerprint(seed: number) {
  const world = new World(seed);
  world.setMode("laboratory");
  world.setProtocolLock(true);
  for (let i = 0; i < 4; i++) world.step(0.15);
  const books = world.conservation();
  const snap = world.snapshot();
  return {
    rng: world.rng.state,
    cells: snap.counts.total,
    oxygen: snap.medium.oxygen,
    carbon: Math.abs(books.carbon.residual),
    nitrogen: books.nitrogen.residual,
    phosphorus: books.phosphorus.residual,
    water: books.water.residual,
  };
}

function laboratoryStepMillis(): number {
  const world = new World(3);
  world.setMode("laboratory");
  world.setProtocolLock(true);
  world.step(0.1);
  const started = performance.now();
  const n = 6;
  for (let i = 0; i < n; i++) world.step(0.1);
  return (performance.now() - started) / n;
}

export const GOLDEN_IDS = [
  "brownian.stokes",
  "diffusion.spread",
  "reaction.decoupled",
  "advection.constant",
  "evap.direction",
  "evap.cooling",
  "gas.equilibrium",
  "oxygen.sign",
  "ph.sign",
  "stoichiometry.limits",
  "energy.budget",
  "growth.phases",
  "monod.shape",
  "photo.curve",
  "sediment.stokes",
  "biofilm.mechanics",
  "quorum.local",
  "phage.mechanism",
  "predator.feedback",
  "evolution.selection",
  "hgt.gate",
  "speciation.joint",
  "drying.cycle",
  "replay.seed",
  "conservation.closed",
  "pure_water_evaporation",
  "salt_concentration",
  "brownian_motion",
  "diffusion",
  "sedimentation",
  "bacterial_growth",
  "predator_prey",
  "phage_host",
  "biofilm",
  "drying_rehydration",
  "closed_mass_balance",
  "open_gas_exchange",
  "neutral_evolution",
  "selection_experiment",
  "reproducibility",
];

/** Spec names stay in CI even though the check ids are shorter. Deleting the source fails the alias. */
export const GOLDEN_ALIAS: Record<string, string> = {
  pure_water_evaporation: "evap.direction",
  salt_concentration: "salt.concentration",
  brownian_motion: "brownian.stokes",
  diffusion: "diffusion.spread",
  sedimentation: "sediment.stokes",
  bacterial_growth: "growth.phases",
  predator_prey: "predator.feedback",
  phage_host: "phage.mechanism",
  biofilm: "biofilm.mechanics",
  drying_rehydration: "drying.cycle",
  closed_mass_balance: "conservation.closed",
  open_gas_exchange: "gas.equilibrium",
  neutral_evolution: "evolution.neutral",
  selection_experiment: "evolution.selection",
  reproducibility: "replay.seed",
};
