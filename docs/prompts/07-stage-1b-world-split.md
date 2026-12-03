# Промпт 7. Этап 1b: завершение разделения world.ts

```
Репозиторий Okean0807/kaplya. Приняты этапы 0/0b, 1a, V1, V2, R (цепочка PR #1 ← #2 ← #3 ← #4 ← #5, последняя ветка stage-r-exact-resume). Начинай от main, если PR #5 уже слит; иначе от stage-r-exact-resume. Новая ветка: stage-1b-world-split. Прочитай AGENTS.md: это НЕ-научная задача (перенос кода).

ЦЕЛЬ
Закончить разделение src/sim/world.ts (сейчас 4 485 строк) по той же технике, что в 1a: функции f(w: World, …) в src/sim/world/*.ts, в World — однострочные делегации, перенос скриптом без ручной переписи тел. После 1b World — фасад: состояние, конструктор, step() как список вызовов, публичные действия.

ОГРАНИЧЕНИЯ (все из 1a плюс этап R)
- SCIENCE_FINGERPRINT d82280fe, VERDICT_BASELINE df1c396b, check:baselines зелёный.
- world-golden.test.ts: snapshot-, capture- и continuous-хеши не меняются ни в одном коммите; restored === continuous.
- persistence.test.ts зелёный после каждого коммита (точное продолжение после сохранения не должно сломаться). Если переносимый код добавляет или переименовывает поле состояния — его обязан продолжать сохранять persistence.ts; переименования полей запрещены.
- Порядок вызовов в step() и порядок обращений к ГСЧ не меняется. Порядок обхода массивов не меняется. Публичный API World и формат capture() не меняются.
- src/view3d и 2D-рендер не трогать, кроме импортов, если что-то переехало.

ШАГИ (каждый — отдельный коммит; после каждого: typecheck, lint, test:sim, scientific-audit, check:baselines)
1. world/hgt.ts — tickParcels, tryUptake, integrate, maybeConjugate, shedGenes, spawnParcel, competence, announceHgt, fadePili.
2. world/reproduction.ts — reproduce, pickMate, placeChild, birthFrom, launchSpore, foundLineage, reline, pruneLineages, ancestryOf, kill, releaseBody, deathCause, reap.
3. world/interactions.ts — resolvePairs, trade, forage, puff (и связанные хелперы хищничества и торговли).
4. world/organisms.ts — think, metabolize (самые большие: переносить целиком, без разбиения тел на части в этом этапе).
5. world/water.ts, world/microbes.ts, world/chemistry-step.ts — integrateWater*, mixMedium, settleBiology, tickMicrobes, tickChemistry, rememberSolutes.
6. world/shared.ts — вынести из world.ts константы, типы и чистые хелперы, которые импортируют модули (BASE_R, CELL, MAX_*, TRAITS, finishGenome, clamp, radiusOf, bodyStores, behaviorsOf, типы Organism/Mote/Lineage и т. п.), чтобы модули импортировали shared.ts, а не world.ts. Цель — убрать циклический импорт world.ts ↔ world/*. world.ts реэкспортирует перенесённое, чтобы внешние импорты (UI, lab, validate, view3d, тесты) не менялись.
7. Уборка: вернуть private всем членам, которые больше не нужны модулям; оставшиеся @internal перечислить в отчёте.
Если какой-то перенос невозможен без изменения порядка случайности или поведения — пропусти его, опиши причину и иди дальше.

ПРОВЕРКА (приложи вывод)
- npm ci; typecheck; lint; test:sim (198); test:platform; scientific-audit; check:baselines; npm run build.
- git diff <база> -- src/sim/world-golden.test.ts src/sim/persistence.test.ts src/sim/perf/baselines.ts src/sim/validate/baselines.ts — пусто.
- Сверка тел перенесённых функций с исходными на уровне токенов (как в 1a): единственное допустимое отличие — this → w и вызовы f(w, …).
- Циклы импорта: вывод madge --circular (или аналога) по src/sim до и после.
- wc -l world.ts и всех world/*.ts до/после; время test:sim до/после (не хуже +10 %).
- CI зелёный.

ОТЧЁТ docs/reports/stage-1b-report.md (и приложи сюда): таблица шагов (статус, коммит, строк), итоговая карта модулей с одной строкой назначения, список оставшихся @internal и почему, циклы импорта до/после, что осталось в world.ts, предложения по узким интерфейсам состояния (без реализации), наблюдения по научному коду без правок. Открой PR, не мёржь.
```
