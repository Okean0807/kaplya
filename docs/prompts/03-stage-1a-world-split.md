# Промпт 3. Этап 1a: страховочные тесты и первые выносы из world.ts

```
Репозиторий Okean0807/kaplya. Этапы 0 и 0b приняты (PR #1). Начинай от актуального main, если PR #1 уже слит; иначе от ветки ccr-19d56557-77oij9. Новая ветка: stage-1a-world-split. Прочитай AGENTS.md: это НЕ-научная задача.

ЦЕЛЬ
src/sim/world.ts — 5 582 строки, класс World делает всё. Нужно начать разделять его на модули так, чтобы поведение модели не изменилось ни на бит. Этап 1a: сначала страховка, потом 4 наименее рискованные подсистемы. Остальное — этап 1b.

ОГРАНИЧЕНИЯ
- Все правила AGENTS.md для не-научных задач. SCIENCE_FINGERPRINT "d82280fe" и VERDICT_BASELINE "df1c396b" не двигаются, check:baselines зелёный.
- Порядок вызовов в World.step() и порядок обращений к ГСЧ (simRandom, simGauss, Rng, geneRng) не меняется. Любая перестановка вызовов, потребляющих случайность, меняет траекторию — это провал.
- Порядок обхода массивов (orgs, motes и т. д.) и порядок полей в capture() не меняются.
- Публичный API World (методы, которые вызывают droplet-app.tsx, lab-panel.tsx, render.ts, lab/*, validate/*) остаётся прежним: World — фасад.
- Никаких правок формул и констант, никаких «попутных улучшений». Перенос кода — только перенос.

ШАГ 0. Страховочные тесты (отдельный коммит, до любого переноса)
Отпечаток покрывает только 8 шагов лаборатории; погода, споры, перенос генов, фаги, размножение и сохранение там почти не участвуют. Добавь src/sim/world-golden.test.ts и подключи его в test:sim:
- сценарии: песочница seed 1, 7, 42 — по 600 шагов dt 1/30; лаборатория seed 7 — 600 шагов; песочница seed 7 с вмешательствами (sow нескольких пресетов, dropNutrients, dropToxin, stir, disturb, beginDrying/pourFresh) в фиксированные шаги;
- для каждого сценария записать хеш от World.capture() и от snapshot() (без полей, зависящих от времени выполнения: perf/pace/meter), а также round-trip: capture → новый World → applyCapture → ещё 100 шагов → хеш совпадает с непрерывным прогоном;
- хеши вычисли на текущем коде и зафиксируй константами в тесте с комментарием «golden master перед этапом 1; менять только в научной фазе».
Перед фиксацией прогони тест 3 раза подряд и в отдельном процессе: хеши должны совпасть (если нет — найди источник недетерминизма, опиши в отчёте и не фиксируй нестабильный сценарий).
Если сценарий не проходит за разумное время (> 20 с), уменьши число шагов и укажи это.

ШАГ 1–4. Вынос подсистем (каждая — отдельный коммит, после каждой: typecheck, lint, test:sim включая golden, scientific-audit, check:baselines)
Новые файлы в src/sim/world/. Техника: функции, принимающие экземпляр World (или узкий интерфейс состояния), а метод World остаётся однострочной делегацией. Если нужен доступ к private-полям — сними private только у нужных полей и пометь их комментарием `/** @internal world module */`. Не плодить классы-обёртки и копии состояния.
1. world/views.ts — snapshot(), ecologyView, physicsView, mediumView, geneticsView, hgtView, pedigreeView, fieldRaster, physicsRaster, numerics, conservation (только чтение состояния — самый безопасный перенос).
2. world/persistence.ts — capture, persist, restore, applyCapture, revive (включая миграцию с kaplya-world-v1). Формат сохранения не меняется ни на символ.
3. world/climate.ts — tickClimate, rollWeather, climateGoal, floodGoal, volumeGoal, announceSky, narrateFlood, seepFromSky, tickLight, lightAt, shadeAt, константы SEASON_*/WEATHER_*.
4. world/particles.ts — moveMotes, spawnMinerals, seepMinerals, seepDetritus, seepHaze, seedPlankton, dropNectarNearLight, tickPlankton, tickSpores, fadeToxins, fadePuffs, fadeSparks, indexFood, fillFood, nearestIn.
Если какой-то перенос невозможен без изменения порядка случайности — пропусти его, опиши причину в отчёте и иди дальше.

ШАГ 5. Обнови в AGENTS.md ожидаемое число научных тестов (сейчас «151 pass expected») и добавь строку: «world-golden.test.ts — golden master; в не-научной задаче его хеши не меняются».
Папку docs/ с документами проекта в этом этапе не создавай и заглушек не делай: её добавят отдельно.

ПРОВЕРКА В КОНЦЕ (приложи вывод)
- npm ci; typecheck; lint; test:sim (151 + новые golden); test:platform; scientific-audit; check:baselines
- wc -l src/sim/world.ts и src/sim/world/*.ts (до/после)
- git diff --stat <база> -- src/sim (ожидаемо: world.ts уменьшился, новые world/*.ts, новый world-golden.test.ts, package.json)
- golden-хеши в последнем коммите совпадают с хешами из коммита шага 0 (git diff того файла пустой)
- время test:sim до и после (не должно вырасти больше чем на 10 %)
- CI на ветке зелёный

ОТЧЁТ docs/reports/stage-1a-report.md (и приложи сюда):
1. таблица шагов 0–4: статус, коммит, строк перенесено;
2. список сценариев golden и их хеши;
3. какие private-поля пришлось открыть и почему;
4. что осталось в world.ts и предлагаемый порядок для этапа 1b (организмы: think/metabolize; взаимодействия: resolvePairs/forage/trade; перенос генов: parcels/pili/uptake; размножение и родословные);
5. наблюдения по научному коду без правок.
Открой PR в main, не мёржь.
```
