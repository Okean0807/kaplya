# 02. Архитектура

## Стек

- TypeScript 5.7, React 19, TanStack Start и Router (SSR через Nitro), Vite 8, Tailwind 4, Radix UI, Recharts, Zustand.
- Рендер: Canvas 2D (`src/sim/render.ts`) по умолчанию; 3D-вид на three.js 0.187 (`src/view3d/`, WebGL2, после этапа V1) по переключателю.
- Тесты: встроенный раннер `node --test` с `--experimental-strip-types`, без Jest и Vitest. Проверки типов во время тестов нет, поэтому typecheck идёт отдельным шагом. Наборы: `test:sim` (научные), `test:platform` (скрипты и `src/lib`), `test` = оба (`scripts/run-all-tests.mjs`).
- CI: GitHub Actions (`.github/workflows/ci.yml`), job `sim` (npm ci, typecheck, lint, test:sim, scientific-audit, check:baselines) и job `platform` (test:platform), оба блокирующие, на любой push и PR.
- Деплой: Vercel (`vercel.json`), `npm run build` и опциональная миграция БД при наличии `DATABASE_URL`.

## Карта каталогов

```
src/
  sim/                     ← научное ядро (~18 тыс. строк вместе с тестами)
    world.ts               ← класс World: состояние (135 полей), конструктор, step() как список вызовов,
                             действия пользователя, лабораторные контролы; фасад (2 147 строк после 1b)
    world/                 ← подсистемы World: функции f(w: World, …), в World — делегации
      shared.ts            ←   константы, типы (Organism, Mote, Lineage, Genome), PRESETS, чистые хелперы; не импортирует world.ts
      organisms.ts         ←   think, metabolize (поведение и обмен веществ клетки за шаг)
      interactions.ts      ←   пары клеток (хищничество, торговля, контакт), кормёжка, облачко яда
      reproduction.ts      ←   размножение, споры, смерть и разложение, линии и родословные
      hgt.ts               ←   горизонтальный перенос генов: посылки, захват, конъюгация, пили
      particles.ts         ←   минералы, детрит, планктон, нектар, споры, индекс корма
      climate.ts           ←   сезон, погода, свет, небо, паводок
      water.ts             ←   водный баланс, перемешивание, оседание биологии
      microbes.ts          ←   шаг микробных процессов и фагов
      chemistry-step.ts    ←   шаг химии, память растворённых масс
      persistence.ts       ←   capture/applyCapture/revive и блок exact (этап R)
      views.ts             ←   только чтение: snapshot, виды, растры, fieldVolume, flowAtMany, lightLevelAt
    testing/state-diff.ts  ← сравнение полного состояния двух World (диагностика сохранения)
    world-golden.test.ts   ← golden master: 5 сценариев × хеши capture/snapshot/continuous/restored
    render.ts              ← отрисовка Canvas 2D, камера, зум, слежение
    physics/               ← геометрия капли, испарение, температура, вязкость,
                             броуновское движение, диффузия (ScalarField), течение,
                             осаждение, поверхность (Марангони, кофейное кольцо), RNG, единицы
    chemistry/             ← ChemicalEnvironment (поля 16×16×4), газообмен, Моно/Q10/pH,
                             assimilate() — ассимиляция, MatterBooks — бухгалтерия материи
    ecology/               ← трофические стратегии, пищевая сеть, таксисы, метрики разнообразия, возмущения
    genetics/              ← упакованный геном (23 локуса), мутация, рекомбинация,
                             экспрессия (realize), популяционная генетика, перенос генов
    microbial/             ← биоплёнка, кворум-сигналы, фаги, покой, MicrobialProcesses
    physiology/model.ts    ← Phase 10: стратегия, лимитирование по Либиху, запасы C/N/P,
                             ремонт, АФК, переключение пути, затраты
    lab/                   ← режим лаборатории: модель эксперимента, пресеты, раннер,
                             измерения, статистика, экспорт CSV/JSON
    validate/              ← научный аудит: проверки, реестр допущений, размерности, калибровка
    perf/                  ← режимы производительности, часы, LOD, пространственный индекс,
                             воркеры, отпечаток (baselines.ts)
  view3d/                  ← 3D-вид (этап V1): three.js, ленивый чанк; только читает World,
                             цикл шагов как в 2D (advancePond); readonly.test.ts доказывает неизменность модели
  components/
    droplet-app.tsx        ← основной UI (1 559 строк): инструменты, панели, метры, ползунки
    lab-panel.tsx          ← панель лаборатории и карта аудита
  routes/                  ← TanStack Router (одна страница: index)
  lib/                     ← платформенный слой: auth, app-data, og, multiplayer, db
scripts/                   ← scientific-audit.ts, check-baselines.mjs, run-all-tests.mjs, сборка, превью, PWA, проверки платформы
.github/workflows/ci.yml   ← CI (этап 0)
docs/reports/              ← отчёты агентов по этапам
migrations/, server/, .grok/  ← обвязка генератора приложений
```

## Модель мира

- Координаты мира: квадрат `WORLD = 1000`, центр `(500, 500)`, базовый радиус капли 392. `UM_PER_WORLD` переводит в микрометры.
- Вертикаль: у организмов есть `z`, химические поля имеют 4 слоя по глубине. Модель фактически 2.5D/3D, а изображение 2D (вид сверху).
- Время: `SIM_SECONDS_PER_DAY = 48` (сутки модели — 48 с), квант часов `SIM_QUANTUM = 1/30`. Скорости ×1…×100.
- Сущности в `World`: `orgs` (организмы с геномом и физиологией), `motes` (минералы), `detritus`, `plankton`, `nectar`, `spores`, `toxins`, `parcels` (ДНК, фаги, везикулы для переноса генов), `pili`, родословные (`Lineage`).
- Лимиты: техническая шапка 520 организмов, отдельные шапки на частицы.

## Конвейер `World.step(dt)`

(Стадии вызываются из `world.ts`, тела — в модулях `world/*`.)

Порядок важен: он входит в научный отпечаток.

1. **physics**: `tickClimate` (сезон, погода, объём), затухание перемешивания, `tickLight`, `spawnMinerals`, `moveMotes` для всех видов частиц, `tickPlankton`, `tickSpores`, затухание токсинов и облаков, индекс корма.
2. **biology**: подсчёт прикреплённых и ядовитых, перестройка сетки, затем для каждого живого организма `think` (поведение, таксисы) → `metabolize` (ассимиляция и физиология) → `contain` (удержание в капле). Остаётся известная особенность: `producers` читается в `tickSpores` до `countProducers` того же шага, то есть с запаздыванием на шаг.
3. **ecology**: `countProducers`, `resolvePairs` (контакты, хищничество, торговля, конъюгация), `forage`, `reap` (смерти), `tickParcels` (перенос генов), `fadePili`.
4. **evolution**: `reproduce`, `compact`, `recount`, `sample` (история), `tickBudget`.
5. **microbes**: `tickMicrobes` (биоплёнка, кворум, фаги, покой).
6. **chemistry**: `tickChemistry` (диффузия, газообмен, реакции полей), `rememberSolutes`.

`StepMeter` замеряет время каждой стадии; результат виден в панели производительности.

## Химическая среда

`ChemicalEnvironment` (`chemistry/environment.ts`) — 12 скалярных полей `ScalarField` 16×16×4 с явной диффузией и непроницаемыми (Неймана) границами: `oxygen`, `carbonDioxide`, `doc`, `ammonium`, `nitrate`, `phosphate`, `dissolvedSolids`, `eps`, `signalA/B/C`. Коэффициенты диффузии заданы в мкм²/с.

Обмен клетки со средой идёт только через `commit(...)`: на вход скорости фото- и гетеротрофии, содержание, запасы `reduced/reducedN/reducedP`; на выход новые запасы и фактические потоки. `audit(...)` сверяет бухгалтерию. `pack()/unpack()` сериализуют поля для сохранения.

## Режимы

- `SimMode`: `sandbox` (свободная игра, погода, вмешательства) и `laboratory` (протокол, фиксированный seed, блокировка протокола).
- `PerformanceMode`: `full | balanced | fast`. Лаборатория принудительно работает в `full`, а любое расписание, где химия или метаболизм не на каждом шаге, считается другой моделью.
- LOD рендера: `individual | simple | density`. Он меняет только картинку, не состояние.

## Лаборатория

- `lab/model.ts`: `ExperimentDefinition` (параметры, начальное состояние, вмешательства, гипотеза, измерения, повторы), `ENGINE = "kaplya-10"`, `SCHEMA_VERSION = 1`.
- `lab/presets.ts`: готовые эксперименты (испарение, температура, азот, фаги, высыхание, цикл «сушь и вода», биоплёнка, соль, броуновское движение, осаждение, кофейное кольцо, Марангони, «Сутки: 5 мкл, 1000 бактерий», градиент кислорода, импульс корма, цена движения, цена слизи, цена устойчивости к фагу).
- `lab/runner.ts`: `ExperimentRunner`, `parameterSweep`, `localSensitivity`, `compareGroups`, экспорт `toCSV/toJSON`, `experimentHash`. Хеш эксперимента меняется только при изменении того, что влияет на результат.

## Сохранение

> После этапа R продолжение после `applyCapture` побитово совпадает с непрерывным прогоном. Формат v4 + блок `exact` в конце `capture()`; старые сейвы без него грузятся как раньше. Фикстура старого формата: `src/sim/fixtures/save-v4-seed7-200.json`.

- `World.capture()/applyCapture()` и `persist()/restore()` в `localStorage` с ключом `kaplya-world-v2`; есть миграция с `v1`.
- При загрузке отсутствующие поля (гены, химия, фаги, EPS, счётчики) восстанавливаются без изобретения новых видов и без нарушения баланса углерода; это закреплено тестами.

## UI

- `droplet-app.tsx`: инструменты по клику на капле (`selectAt`, `sow`, `dropNutrients`, `dropToxin`, `moveLight`, `favorAt`, `crossAt`), ползунки «неба» (свет, тепло, химия, объём, открытость, мутации), метры среды, карточка выбранной клетки, легенда ролей, скорость, пауза, камера.
- `lab-panel.tsx`: запуск экспериментов, графики, карта аудита.
- Виды полей (`FieldView`): кислород, CO₂, pH, DOC, нутриенты, течение, EPS, сигнал, фаги, температура, испарение, натяжение, отложения.

## Платформенный слой (не наука)

`src/lib/auth` (better-auth, выключен), `src/lib/app-data` и `migrations/` (PGlite/Postgres), `src/lib/og` (метатеги), `src/lib/multiplayer` (P2P-заготовка), PWA и превью-скрипты, `.grok/`. С научным ядром почти не связан; именно здесь падают 10 тестов скриптов.
