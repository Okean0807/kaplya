# Этап 1b: завершение разделения `world.ts`

Ветка `stage-1b-world-split` (от `stage-r-exact-resume`, PR #5 не слит). Не-научная задача: перенос кода. `SCIENCE_FINGERPRINT` `d82280fe`,
`VERDICT_BASELINE` `df1c396b`, `check:baselines` не двигались; `world-golden.test.ts`, `persistence.test.ts`, `perf/baselines.ts`,
`validate/baselines.ts` не менялись ни в одном коммите (`git diff <база> -- …` пуст). `src/view3d` и 2D-рендер не тронуты.

## 1. Шаги

Техника та же, что в 1a: скрипт вырезает метод по имени, заменяет `this` на `w`, оставляет в `World` однострочную делегацию; тела вручную не правились.

| Шаг | Статус | Коммит | Строк в телах функций |
|---|---|---|---|
| 1. `world/hgt.ts` (tickParcels, tryUptake, integrate, maybeConjugate, shedGenes, spawnParcel, competence, announceHgt, fadePili) | готово | `842969a` | 157 |
| 2. `world/reproduction.ts` (reproduce, pickMate, placeChild, birthFrom, launchSpore, foundLineage, reline, pruneLineages, ancestryOf, kill, releaseBody, deathCause, reap) | готово | `bf4794b` | 355 |
| 3. `world/interactions.ts` (resolvePairs, trade, puff, forage) | готово | `93ba8ac` | 199 |
| 4. `world/organisms.ts` (think, metabolize + stealGene, toxinLoad, cloudCost) | готово | `d254549` | 549 |
| 5a. `world/water.ts` (integrateWater, integrateWaterSlice, mixMedium, mediumRecipe, settleBiology) | готово | `9c0da7a` | 149 |
| 5b. `world/microbes.ts` (tickMicrobes, microSay, containPhage) | готово | `71a2928` | 64 |
| 5c. `world/chemistry-step.ts` (tickChemistry, rememberSolutes, projectSolutes) | готово | `8fe8c3f` | 75 |
| 6. `world/shared.ts` (всё, что стояло над `class World`) | готово | `91eca6a` | 874 (константы, типы, чистые функции, `PRESETS`) |
| 7. Возврат `private` | выполнено, нечего возвращать (см. п. 4) | — | — |

Дополнительные функции в шагах 4 и 5 (не из списка задания, но замкнутые на тот же код): `stealGene`, `toxinLoad`, `cloudCost` (вызываются только из `think`/`metabolize`), `integrateWaterSlice`, `mediumRecipe`, `microSay`, `containPhage`, `projectSolutes`. `settleBiology` отнесена к `water.ts`.
Пропущенных переносов нет.

## 2. Проверка переноса

- `scripts`-проверка (токены): для всех 42 перенесённых функций тело и сигнатура сравнены с исходным методом из базового коммита; единственное допустимое отличие — `this` → `w` и вызовы `f(w, …)` для функций того же модуля. Результат: 42 функции, 0 различий. Делегации в `World` совпадают с исходными сигнатурами (имя, параметры, тип результата).
- Одно осознанное отличие: в `tickChemistry` была локальная переменная `w` (временное окно `rateClock`); она переименована в `span`, чтобы `w` оставалось миром (расхождение токенов только этой переменной, проверка учитывает её явно).
- Ещё три локальных `w` (одна в блоке `think` — `const w = 1.65 * …`, `const w = o.energy < 28 …`, параметр стрелки `seek`) затеняют мир внутри своих узких областей. Ни в одной из них нет обращения к состоянию мира (иначе `tsc` дал бы ошибку: `w` — число); оставлено без переименования, чтобы не трогать тело.
- Область над классом (`shared.ts`) сверена с оригиналом токенами: совпадает, если не считать добавленного `export`.
- `typecheck`, `lint` — чисто на каждом коммите; после каждого шага `test:sim` 198/198, `scientific-audit` 0, `check:baselines` OK.

## 3. Проверки (итог, `rm -rf node_modules && npm ci`)

- `npm run typecheck` — чисто; `npm run lint` — чисто
- `npm run test:sim` — **198 / 198**; `npm run test:platform` — 252 / 252
- `npm run scientific-audit` — exit 0; `npm run check:baselines` — OK (`d82280fe`, `df1c396b`)
- `npm run build` — ок; основной бандл не изменился (`index` 135,93 КБ gzip, как до этапа), `scene` 157,62 КБ gzip (было 157,61)
- Время `test:sim`: до 17,4 с (wall), после 16,4–17,2 с (два прогона), то есть не хуже
- Golden: `restored === continuous`, snapshot/capture/continuous-хеши прежние; `persistence.test.ts` зелёный после каждого коммита

## 4. Размеры

| Файл | до | после |
|---|---|---|
| `world.ts` | 4 485 | **2 147** |
| `world/shared.ts` | — | 893 |
| `world/organisms.ts` | — | 588 |
| `world/views.ts` | 525 | 526 |
| `world/persistence.ts` | 468 | 469 |
| `world/reproduction.ts` | — | 405 |
| `world/particles.ts` | 329 | 330 |
| `world/climate.ts` | 235 | 236 |
| `world/interactions.ts` | — | 220 |
| `world/hgt.ts` | — | 196 |
| `world/water.ts` | — | 179 |
| `world/chemistry-step.ts` | — | 88 |
| `world/microbes.ts` | — | 76 |
| всего | 6 042 | 6 353 (+311: заголовки импортов и делегации) |

## 5. Карта модулей (`src/sim/world/`)

| Модуль | Назначение |
|---|---|
| `shared.ts` | константы, типы (`Organism`, `Mote`, `Lineage`, `Genome`…), `PRESETS`, чистые хелперы (`finishGenome`, `clamp`, `radiusOf`, `bodyStores`, `behaviorsOf`…); не импортирует `world.ts` |
| `organisms.ts` | поведение и обмен веществ клетки за шаг: `think`, `metabolize`, кража гена, токсинная нагрузка |
| `interactions.ts` | пары клеток (хищничество, торговля, контакт), кормёжка, облачко яда |
| `reproduction.ts` | размножение, споры, смерть и разложение тела, линии и родословные |
| `hgt.ts` | горизонтальный перенос генов: посылки, захват, конъюгация, пили |
| `particles.ts` | минералы, детрит, планктон, нектар, споры в воде, индекс корма |
| `climate.ts` | сезон, погода, свет, небо, паводок |
| `water.ts` | водный баланс капли, перемешивание, оседание биологии |
| `microbes.ts` | шаг микробных процессов и фагов, события |
| `chemistry-step.ts` | шаг химии, память растворённых масс |
| `persistence.ts` | `capture`/`applyCapture`/`restore`/`revive` и блок `exact` (этап R) |
| `views.ts` | только чтение: `snapshot` и виды, растры, числовые проверки |

## 6. Циклы импорта (`madge --circular src/sim`, значения без `import type`)

| | до | после |
|---|---|---|
| значения | 5: `world ↔ climate`, `world ↔ climate ↔ particles`, `climate ↔ particles`, `world ↔ persistence`, `world ↔ views` | **1**: `climate ↔ particles` |
| с типами (`import type { World }`) | 5 | 12 (все `world.ts ↔ world/*`, только `import type`, стираются при компиляции) |

Оставшийся цикл `climate.ts ↔ particles.ts` существовал с 1a (`climate` вызывает `particles.seedPlankton…`, `particles` читает `lightAt`); его разрыв требует перенести одну из функций и в этот этап не входил. Модули импортируют значения только из `shared.ts`; из `world.ts` остался один `import type { World }`. Внешние импорты (UI, lab, validate, view3d, тесты) не менялись: `world.ts` делает `export * from "./world/shared.ts"`.

## 7. Что осталось в `world.ts` (2 147 строк)

186 методов: 84 делегации и 102 собственных (≈ 1 340 строк). Крупнейшие: `genesis` 130, `applyLabControls` 83, `step` 68 (список вызовов с несколькими циклами по организмам), `disturb` 45, `stick` 43, `makeOrg` 42, `flowAt` 42, `forceCross` 38, `chemotaxis` 37, `contain` 29, `paintPhenotype` 28. Состояние ≈ 190 полей, конструктор, действия пользователя (`sow`, `stir`, `introduce`…), лабораторные контролы, геометрия капли, хелперы организма (`stick`, `chemotaxis`, `shedEps`, `makeOrg`, `contain`, `inherit`, `paintPhenotype`) — кандидаты на следующий этап.

## 8. Оставшиеся `@internal` (133 члена: 81 поле и 52 метода)

Шаг 7: каждый из 133 членов пробно возвращён в `private`; `tsc` отверг все 133 (каждый используется хотя бы одним модулем), поэтому `private` вернуть нельзя — в коммит ничего не вошло. Причина одна: модули обращаются к состоянию мира как `w.поле`, а класс-обёрток и копий состояния этап не вводит. Из 133 членов 63 используются ≥ 2 модулями, остальные одним:

| Модуль | члены, нужные только ему (кандидаты на передачу владения) |
|---|---|
| reproduction | lastDeathNote, lastFace, phylogeny, lastSpec, lastCross, mated, inherit, shedGenes, extinctionCause, deathLine, maybeBank, mutAmp |
| organisms | mineralUse, latchers, venoms, headcount, occupied, chemotaxis, stick, shedEps, toxinConcentration, spawnParcel |
| climate | windX, windY, outsideAcc, skyHold, snowBank, floodMark, integrateWater, mixMedium, settleBiology |
| chemistry-step | saltMass, mineralMass, organicMass, siltMass, oxygenMean, decompSum, alkalinityBias, mediumRecipe |
| particles | mineralMoteOrigin, seepOrigin, lastHatch, mineralAcc, foodPool, foodPoolN, bloomed, reline |
| water | evaporation, bioAcc, commitGeometry, inoculate, foundLineage, volumeGoal |
| persistence | resetWaterBook, nextOrg, eventSeq, markBooks, recount, sample |
| views | water, journal, stores, trophicBucket, ancestryOf, tensionAt |
| hgt | geneRng, touchingToxin |
| microbes | integrate, kill |
| interactions | maybeConjugate |

(Отнесение «только ему» — по обращениям `w.имя` из модулей; часть этих членов использует и сам класс.)

## 9. Предложения по узким интерфейсам состояния (без реализации)

1. Заменить `w: World` на узкие типы по модулям: `ClimateState` (`windX/Y, outsideAcc, skyHold, snowBank, floodMark, weather, season…`), `WaterState` (`geometry, water, evaporation, saltMass…, bioAcc`), `LineageState` (`lineages, phylogeny, nextLineage, events…`), `HgtState` (`parcels, pili, hgtCounts, hgtClock`). `World implements` всех; модуль получает только свою часть — это превращает таблицу из п. 8 в проверяемый контракт.
2. Состояние-одиночка выносить в объект модуля (`w.lineageBook`, `w.waterBook`), но только вместе с правкой `persistence.ts`: блок `exact` и тест `persistence.test.ts` должны продолжать сохранять каждое поле; переименования полей запрещены, поэтому это отдельный формат-этап.
3. Разорвать `climate ↔ particles`, вынеся `lightAt`/`shadeAt` в `light.ts`.
4. Хелперы организма из `world.ts` (`stick`, `chemotaxis`, `shedEps`, `makeOrg`, `contain`, `inherit`, `paintPhenotype`) — в `organisms.ts`.
5. Для делегаций `World` → модуль ввести прямые вызовы между модулями только там, где не появляются новые циклы.

## 10. Наблюдения по научному коду (без правок)

- Механическая замена `this` → `w` опасна при локальных переменных с именем `w`: таких мест четыре (`tickChemistry` и три в `think`); `tsc` их ловит только пока затенение не совпадает по типу. Стоит переименовать локальные `w` в науке отдельным не-научным коммитом.
- `hostX`/`hostY` организма записываются, но `step()` на траекторию не использует (этап R: потеря обнуляла их без последствий для хеша траектории).
- `producers` читается в `tickSpores` (порог `< 8`) до `countProducers` в том же шаге, то есть с запозданием на шаг; это поведение сохранено как есть.
- Стыковка имён: `integrate` (перенос генов) и `integrateWater` — разные вещи; `stealGene` по смыслу относится к HGT, но вызывается из `think`, поэтому лежит в `organisms.ts`.
- `phase10.test.ts:426`: проверка тайминга рядом с отпечатком (замечено в 1a) по-прежнему есть.
