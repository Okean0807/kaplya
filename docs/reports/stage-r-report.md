# Этап R — точное продолжение после «Сохранить и продолжить»

Исправление сохранения, не научная фаза. Ветка `stage-r-exact-resume` (от `stage-v2-visuals`, PR #4 не слит). `World.step()` и всё, что он вызывает, не тронуты; `world.ts` не менялся вообще. `src/view3d` не тронут.

## Итог

`capture → new World → applyCapture → N шагов` теперь побитово совпадает с непрерывным прогоном. Во всех 5 сценариях golden `restored === continuous`; в `persistence.test.ts` полный JSON capture совпадает через 1, 50 и 300 шагов (seed 1/7/42, песочница и лаборатория), через контрольную точку лабораторного `ExperimentRunner`, и при двойном round-trip.

Траектория непрерывного прогона не изменилась: хеш `capture()` без нового ключа `exact` равен прежнему закреплённому значению во всех 5 сценариях (и для `capture`, и для `continuous`); `snapshot`-хеши, `SCIENCE_FINGERPRINT` `d82280fe`, `VERDICT_BASELINE` `df1c396b` на месте.

| сценарий | capture без `exact` (было закреплено) | continuous без `exact` (было закреплено) | capture (новый формат) | continuous (новый формат) | restored |
|---|---|---|---|---|---|
| sandbox-1 | 34b76981 ✓ | 79f9f72c ✓ | 737782b3 | 41cc31d2 | 41cc31d2 (= continuous) |
| sandbox-7 | 5593a9e6 ✓ | cc26a0b5 ✓ | d4c0a1d3 | 6b020019 | 6b020019 |
| sandbox-42 | 6e7ab120 ✓ | 90dc2e4e ✓ | f1b5f8fc | 35c12575 | 35c12575 |
| laboratory-7 | e487e698 ✓ | 50017bbb ✓ | 2fe806b9 | d96bbce7 | d96bbce7 |
| sandbox-7-interventions | 70aa038a ✓ | c8c72e9a ✓ | 20d3fede | 0b1dba72 | 0b1dba72 |

(Прежние `restored`-хеши b2f8f0e4, f4986004, 4166a54d, 0e326323, d1ac38dd закрепляли ошибку и удалены; теперь утверждается равенство.)

## Что было потеряно: найденные несохранявшиеся состояния

Метод. `src/sim/testing/state-diff.ts` рекурсивно сравнивает все собственные поля двух `World` (массивы, Map/Set, типизированные массивы, `ScalarField`, поля химии/микробов/температуры; `meter` исключён). `scripts/diag-persistence.ts` сравнивает исходный мир и `capture → new World(999) → applyCapture` в 16 сценариях (seed 1/7/42 на 1/50/200/600 шагах, лаборатория, вмешательства) до шага и после 1 и 50 шагов. До исправления: 191 расходящийся путь. `scripts/ablate-persistence.ts` проверяет гипотезы: выбрасывает один кусок сохранённого состояния, восстанавливает, делает 100 шагов и сравнивает (6 сценариев). Колонка «влияет» = расходится capture в старом формате (то есть траектория), «только блок» = расходится лишь новый блок `exact` (учёт/журнал/затухающие переходные), «не видно» = за 100 шагов в 6 сценариях расхождения нет, но поле сохранено, потому что `step()` читает его до перезаписи или оно накапливается.

| Поле | Тип | Эффект потери | Влияет на траекторию | Решение |
|---|---|---|---|---|
| `orgs[].dormant` | bool | `revive()` ставил `false`: спящие клетки просыпались при загрузке | да, 6/6 | сохраняется (`revive`) |
| `orgs[].hostX/hostY` | number | у прикреплённых терялась позиция хозяина (0,0) | только блок (1/6) | сохраняется (`revive`) |
| `orgs[].hue`, `spores[].genome/origin.hue`, `lineages[].proto.hue` | number | нормализация `((h % 360)+360)%360` меняла последний бит значений уже в [0,360) | да (через гены/хеш) | в диапазоне хранится как есть (`exactGenome`) |
| `orgs[].radius/biomass` | number | пересчитывались из `size` | не видно | берутся из сейва, если есть |
| `rngState` | int32 | читалось через `>>> 0`: тот же поток, но другой JSON после загрузки | да (в ablation при потере 6/6) | восстанавливается как записано |
| `parcels` (посылки HGT в полёте) | GeneParcel[] | терялись | да, 6/6 | `exact.fields` |
| `toxins`, `puffs` | Toxin[] | терялись токсины и их облака | да (1/6, 3/6) | `exact.fields` |
| `sparks`, `pili` | Spark[], Pilus[] | терялись визуальные вспышки и пили | не видно (затухают за <100 шагов) | `exact.fields` (дёшево) |
| `shade` | Map | сетка затенения от последнего `rebuildGrid`, `lightAt` читает её в начале шага до перестройки | да, 6/6 | `exact.shade` |
| `bloomed` | bool | гистерезис «цветения» (>100 / <40 планктона) | да, 6/6 | `exact.fields` |
| `mineralAcc`, `skyHold`, `lastDeathNote` | числа | аккумуляторы/часы | да (5/6, 1/6, 4/6) | `exact.fields` |
| `outsideAcc`, `sampleAcc`, `lastSpec`, `flux`, `mutationLog`, `labLog`, `journal` | разное | счётчики, журналы, лабораторные потоки | только блок | `exact.fields` |
| `water` (баланс воды) | объект | `resetWaterBook()` обнулял учёт при загрузке | только блок (5/6) | `exact.fields` |
| `chemicals.books` (книги вещества) | объект | `markBooks()` переставлял точку отсчёта | только блок | `exact.books` |
| `geometry` | объект | пересчёт из `radiusScale` давал другой последний бит объёма/площади | не видно за 100 шагов (в диагностике расхождение последнего бита было в 5 из 16 сценариев) | `exact.geometry` |
| фаги: `nextId`, `lysisWindow`, `lysisTime`, `revivalWindow` | числа | часы окна лизиса | только блок (`lysisTime`, `revivalWindow` 6/6) | `exact.phage` |
| `saltMass`, `mineralMass`, `organicMass`, `siltMass`, `producers`, `lastHatch`, `stirPower`, `snowBank`, `bioAcc`, `lastFace`, `lastCross`, `planRescue`, `rescueAcc`, `floodMark`, `mineralUse`, `organicUse`, `exudate`, `alkalinityBias`, `inclineAz`, `windX/Y`, `lastVolume`, `oxygenMean`, `predation*`, `decomp*`, `rates`, `mateId`, `experimentHold`, `mineral/seepOrigin`, `performanceMode`, `phylogeny` | числа/флаги | массы растворённого, часы, гистерезисы; `producers` читается в `tickSpores` до `countProducers` | не видно (в этих 6 сценариях не доходят до порогов) | `exact.fields`: по коду `step()` читает до перезаписи или накапливает |
| `parcel.donor` / `spore.origin` вложенные `genes/phys/infection` | ссылки | поверхностная копия организма `{...o}` делит с живой клеткой вложенные объекты; JSON разрывает ссылку | только JSON (seed 1: `donor.infection.elapsed`) | `relinkAliases` возвращает ссылку, если значение равно живому |

**Не сохраняются (кэши, которые `step()` пересобирает до чтения):** `spatial`, `near`, `moteMap`, `detMap`, `planMap`, `necMap`, `foodPool`, `foodPoolN`, `occupied`, `mated`, `headcount`, `latchers`, `venoms`, `meter`; `ScalarField` `scratch/generation/meanValid/meanValue`; `history` (ряд для интерфейса, `step` его не читает). После исправления диагностика: до шага и после 1 шага остаются только эти кэши; после 50 шагов — они же и ёмкость пулов (`foodPool.length`, `spatial.buckets.length`).

Пункты 1, 2 и 3 из задания подтвердились. Отброшенные в задании причины (знак `rngState`, лишние поля `spores[].origin`) не трогались по существу: `rngState` теперь восстанавливается как записан только ради идентичного повторного JSON, а лишние поля origin сохраняются как были.

## Формат и совместимость

- Версия остаётся `v: 4`. Новый ключ `exact` добавлен **в конец** объекта `capture()`; старые ключи не менялись. Удаление `exact` даёт прежний capture побайтно (доказательство — колонки «без `exact`» в таблице выше и тест golden).
- Старые сейвы (v1–v4 без `exact`) грузятся как раньше: `applyExact` пропускает отсутствующий блок. Фикстура `src/sim/fixtures/save-v4-seed7-200.json` — `capture()` мира seed 7 после 200 шагов, снятый на коде **до** правок (коммит 1); тест загружает её, делает 300 шагов (всё конечно), затем проверяет точное продолжение уже из нового сейва. Отдельный тест грузит её как v2 без генов, химии, фагов, hgt и т. д.
- Размер сейва (seed 7, 600 шагов): **430 694 → 451 156 байт** (+20 462, +4,75 %); самое большое — `parcels` 15 089 байт.

## Коммиты

| Коммит | Содержание |
|---|---|
| `1a707f7` | шаг 1: диагностика (`state-diff.ts`, `diag-persistence.ts`) и фикстура старого формата; только тестовый/диагностический код |
| `b13c464` | шаг 2: `persistence.ts` (+ `ablate-persistence.ts`) |
| `92e85cc` | шаг 3: тесты (`world-golden.test.ts`, `persistence.test.ts`, `package.json`) |
| `9f18267` | шаг 4: `AGENTS.md`, этот отчёт |

## Проверки

- `rm -rf node_modules && npm ci` — ок
- `npm run typecheck` — чисто; `npm run lint` — чисто
- `npm run test:sim` — **198 / 198** (151 + 5 golden + 16 view3d + 14 v2 + 12 persistence)
- `npm run test:platform` — 252 / 252
- `npm run scientific-audit` — exit 0
- `npm run check:baselines` — `SCIENCE_FINGERPRINT = "d82280fe"`, `VERDICT_BASELINE = "df1c396b"` OK
- `git diff stage-v2-visuals --stat -- src/sim`: `world/persistence.ts`, `world-golden.test.ts`, `persistence.test.ts`, `testing/state-diff.ts`, фикстура. `world.ts`, `foundation.test.ts` не менялись.
- Новые тесты на старом `persistence.ts` падают (11 из 12), на новом проходят.

## Что осталось

- `history` (ряд для графиков) после загрузки начинается заново: интерфейсное, на траекторию не влияет; сейв не раздувается.
- `relinkAliases` определяет общую ссылку по равенству значений: у неподвижных во времени объектов (`phys` у спящей клетки) равенство не доказывает общность. На траекторию это не влияет (читаются только числовые гены копии), касается только JSON.
- Не доказывается формально, что в других сценариях нет состояния, до которого не доходят тесты: покрыты 16 сценариев диагностики и 6 в ablation, сохранены все поля, которые `step()` читает до перезаписи по коду. `persistence.test.ts` теперь будет ловить новое несохраняемое состояние как расхождение полного JSON.
- Лишние поля организма внутри `spores[].origin`/`parcels[].donor` по-прежнему пишутся целиком (экономия размера возможна, но поменяла бы формат старых ключей).
