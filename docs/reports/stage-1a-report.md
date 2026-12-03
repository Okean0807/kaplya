# Этап 1a: разделение `world.ts` (страховка и 4 подсистемы)

Ветка `stage-1a-world-split` (от `ccr-19d56557-77oij9`, PR #1 на момент старта не слит). Это не-научная задача:
`SCIENCE_FINGERPRINT` `d82280fe` и `VERDICT_BASELINE` `df1c396b` не менялись, `check:baselines` зелёный,
golden-хеши не менялись ни в одном коммите после шага 0.

## 1. Шаги

| Шаг | Статус | Коммит | Строк перенесено (тел методов) |
|---|---|---|---|
| 0. golden master | готово | `2d14112` | — (новый `src/sim/world-golden.test.ts`, 5 тестов, подключён в `test:sim`) |
| 1. `world/views.ts` | готово | `5c4aa39` | 403 (snapshot 115, ecologyView 91, pedigreeView 32, fieldRaster 32, physicsRaster 25, geneticsView 22, numerics 21, physicsView 21, conservation 18, mediumView 17, hgtView 9) |
| 2. `world/persistence.ts` | готово | `66ddecd` | 343 (applyCapture 192, capture 72, revive 61, restore 13, persist 5) |
| 3. `world/climate.ts` | готово | `8ab40f9` | 148 в методах + константы `SEASON_BASE`, `WEATHER_SHIFT`, `WEATHER_WEIGHTS` |
| 4. `world/particles.ts` | готово | `0063f84` | 273 (все 15 методов из списка) |
| уборка | готово | `4d57d15` | прямые вызовы между модулями вместо обходов через `World`; возвращён исходный формат импортов в `world.ts`; 5 членов снова `private` |
| 5. `AGENTS.md` | готово | `acbed6c` | 156 тестов (151 + 5 golden), строка про golden master |

Размеры (`wc -l`): `world.ts` 5 582 → 4 485; новые файлы: `views.ts` 447, `persistence.ts` 368, `particles.ts` 329, `climate.ts` 235.
Все переносы выполнены без пропусков. Для каждого метода в `World` осталась однострочная делегация
(`return views.snapshot(this)` и т. п.), публичный API не менялся.
Константы `SEASON_LABEL`, `WEATHER_LABEL` остались в `world.ts` (экспортируются в UI); `SEASON_ORDER`, `SEASON_DAYS` остались
рядом с `seasonOf`; `SAVE_KEY*` остались (их использует `reset()`).

Как делался перенос: скриптом, который вырезает метод по имени, заменяет `this` на `w` и оставляет делегацию; тела методов
не переписывались вручную. Порядок вызовов в `step()` и обращения к ГСЧ не затронуты: переставлено ничего не было,
методы вызываются теми же вызовами в том же порядке.

Проверка переноса (скриптом, после всех шагов): в классе `World` нет дублей методов (`temp` и `volume` встречаются дважды как getter+setter,
так было и в `ac3ad3c`); все 42 делегации совпадают с перенесёнными функциями по имени, списку и порядку аргументов и по типу результата;
тела всех 42 функций сверены с оригиналом из `ac3ad3c` на уровне токенов: единственное отличие — вызовы перенесённых методов записаны как
`f(w, ...)` / `module.f(w, ...)` вместо `w.f(...)` (`this` везде заменён на `w`).

## 2. Golden-сценарии

Шаг `dt = 1/30`, 600 шагов. Хеши: FNV-1a от `JSON.stringify` (порядок ключей учитывается, то есть порядок полей `capture()`
закреплён); `snapshot()` хешируется без `pace` (единственное поле, зависящее от времени выполнения). Прогон каждого сценария
вместе с 100 шагами после round-trip занимает 1,3–1,8 с; весь файл ≈ 7,4 с.

| Сценарий | capture | snapshot | continuous (700 шагов) | restored (round-trip + 100 шагов) |
|---|---|---|---|---|
| sandbox-1 | `34b76981` | `7a8d5351` | `79f9f72c` | `b2f8f0e4` |
| sandbox-7 | `5593a9e6` | `bc639224` | `cc26a0b5` | `f4986004` |
| sandbox-42 | `6e7ab120` | `083dced7` | `90dc2e4e` | `4166a54d` |
| laboratory-7 | `e487e698` | `b8cfe3fb` | `50017bbb` | `0e326323` |
| sandbox-7-interventions | `70aa038a` | `2168d14c` | `c8c72e9a` | `d1ac38dd` |

Вмешательства (шаги): sow hunter(20), parasite(40), symbiont(60), spore(80), scavenger(480); dropNutrients(120), dropToxin(160),
stir(200), disturb первого и последнего вида (240, 280), beginDrying(320), pourFresh(420).

Стабильность: три прогона подряд, каждый в отдельном процессе, дали одинаковые хеши; один сценарий отдельно
(`--test-name-pattern`) совпал с прогоном всего файла. Источников недетерминизма не найдено.

**Важное отклонение от задания: round-trip не бит-в-бит.** Хеш после `capture → новый World → applyCapture → 100 шагов`
не совпадает с непрерывным прогоном ни в одном сценарии. Расхождение есть сразу после `applyCapture`: `capture()` восстановленного
мира отличается от исходного полями `orgs` и `spores` (а далее расходятся ГСЧ и остальное). Это существующее свойство формата
сохранения, исправление — научная/форматная задача, я его не трогал. Поэтому в golden закреплены обе траектории (`continuous` и
`restored`); перенос `persistence.ts` их не сдвинул. См. также раздел 5.

## 3. Открытые `private`-поля

Всего 82 члена `World` помечены `/** @internal world module */` (с них снят `private`). Причина одна: новым модулям нужен доступ
к состоянию, а классы-обёртки и копии состояния запрещены. По модулям:

- **views** (чтение): `geometry, temperature, substrate, incline, dryLock, lastLossRate, netWaterRate, water, labHumidity, birthCap, journal,
  predationRate, decompositionRate, rates, lineages, events, history, hgtCounts, stirPower`; методы `stores, trophicBucket, ancestryOf,
  tensionAt, find, living`.
- **persistence** (запись при восстановлении): поля климата и воды (`contactAngle, evapBoost, airflow*, labEvaporate, weatherLeft,
  lastVolume, arriveClock, microClock`), счётчики и ряды (`photoSum, respSum, birthSum, deathSum, rateClock, nextOrg, nextLineage,
  nameSerial, eventSeq, lastHgt, hgtClock`), методы `markBooks, resetWaterBook, recount, sample`.
- **climate**: `windX, windY, outsideAcc, skyHold, snowBank, floodMark, shade`; методы `integrateWater, mixMedium, settleBiology, pushEvent`.
- **particles**: `mineralMoteOrigin, seepOrigin, lastHatch, mineralAcc, pending, moteMap, detMap, planMap, necMap, foodPool, foodPoolN,
  bloomed, producers`; методы `markBirth, reline, makeOrg, contain, viscosityNow, flowAt, rimInside, burst, bury`.

Верхнеуровневые константы и функции, которые нужны модулям, получили `export` в `world.ts` (`BASE_R, CELL, MAX_MOTES, MAX_DET, MAX_PLANK, SAVE_KEY, SAVE_KEY_V1, VOL_MIN,
TRAITS, finishGenome, nearestSpeed, seasonOf, clamp, columnMeanOf, radiusOf, bodyStores, emptyHist, emptyHgt, behaviorsOf`, типы `Mote`, `Lineage`). Модули импортируют значения из `world.ts`, а он — модули: цикл только по функциям (на верхнем уровне
модулей эти значения не используются), `typecheck`, тесты и `vite build --mode development` проходят.

## 4. Что осталось в `world.ts` и порядок для этапа 1b

Остались в `world.ts` (4 485 строк): состояние и конструктор, `step()`, `genesis/reset`, действия пользователя (`sow, stir, disturb, ...`),
лабораторные контролы, организмы (`think` ≈ 300 строк, `metabolize` ≈ 310), взаимодействия, перенос генов, размножение/смерть/родословные,
вода/микробы/химия.

Предлагаемый порядок (от меньшего риска к большему):
1. **Перенос генов:** `tickParcels, tryUptake, integrate, maybeConjugate, shedGenes, spawnParcel, competence, announceHgt, fadePili`. Почти замкнут на
   `parcels/pili/hgtCounts`.
2. **Размножение и родословные:** `reproduce, pickMate, placeChild, birthFrom, launchSpore, foundLineage, reline, pruneLineages, ancestryOf`, `kill/releaseBody/deathCause`.
   Здесь много обращений к ГСЧ и к `pending`; переносить, не меняя порядка.
3. **Взаимодействия:** `resolvePairs, trade, forage, puff`.
4. **Организмы:** `think, metabolize` (самые большие, самые связанные; последними).
5. **Вода/микробы/химия:** `integrateWater*, tickMicrobes, tickChemistry, settleBiology`.

Для каждого шага сохраняется то же правило: golden и отпечаток не двигаются. После 1b стоит убрать лишние `@internal` и, возможно, ввести узкие
интерфейсы состояния вместо `w: World`.

## 5. Наблюдения по научному коду (без правок)

- **Сохранение неточное** (см. раздел 2): `applyCapture` не воспроизводит `orgs` и `spores` бит в бит, поэтому «сохранить и продолжить» даёт другую
  траекторию, чем «не останавливаться». Для науки это значит, что воспроизводимость через сохранение не гарантируется. Источник не исследован;
  первым кандидатом стоит проверить `revive()` (значения по умолчанию и пересчёт производных полей) и сериализацию `spores`.
- Тест на строке `phase10.test.ts:426` по-прежнему содержит проверку тайминга рядом с отпечатком (CI зелёный).
- `World` — по-прежнему «бог-объект» с ≈ 100 полями состояния; часть полей раньше была `private` лишь формально, и на этом этапе
  открыта для модулей. Это нужно учесть при проектировании интерфейсов в 1b.
- `capture()` формирует массивы `orgs/spores` в порядке обхода; golden закрепляет и этот порядок.
