# 08. Журнал изменений

Сюда записывается каждый этап: что сделано, где, чем проверено, что осталось. Новые записи добавляются сверху.

## Текущее состояние (на 2026-12-24)

| | |
|---|---|
| main | `v1.3.0` + Phase 16–20 + Phase 21A (PR #34), 21B (PR #35) и 21C (PR #36) |
| Сайт | https://kaplya.vercel.app (бенчмарк: `?bench=1`) |
| Открытые PR | нет |
| Научная фаза | Phase 12–15, **Phase 16** (`35b4b337`), **Phase 17 / v2.0**, **Phase 18**, **Phase 19** (PR #27), **Phase 20A** (PR #28); интерфейсная **Phase 20B** (PR #31); **Phase 21A** (PR #34), **Phase 21B** (PR #35); вердикт `0694e5b4` |
| Отпечаток / вердикт | **`4aad15a1`** / **`0694e5b4`** (сдвиг Phase 21A `35b4b337` → `4aad15a1`: фаг заражает только бактерий; ранее сдвиг отпечатка Phase 15 `91cf7c6d` → Phase 16 `35b4b337` за счёт анизотропной вертикальной диффузии `XY explicit + Z TDMA`, `dz = H_eff / nz`, `nz`-инвариантных `exchangeGases`/пипетки и `GRID_NZ = 6`; вердикт аудита не менялся) |
| Тесты | `test:sim` **392/392**, `test:platform` **519/519**, `typecheck` / `lint` / `scientific-audit` / `check:baselines` / `vite build` **OK** |
| world.ts | ~2 150 строк + 12 модулей в `src/sim/world/` |
| Вещества | 11 базовых полей + 9 «ленивых» (глюкоза, антибиотик, Cu²⁺, кислота, щёлочь, HCO₃⁻, H₂O₂, ЭДТА, жёсткость); сетка **`16×16×6`**; допущения A001–A035; 74 пресета (57 прежних + 17 Phase 18); `DROP_RADIUS_MAX = √20` (~52,7 µL), `FLOOD_RADIUS_MAX = √10` |
| Следующий шаг | Замер скорости «Рентгена» на устройствах (`?bench=1&xray=1`); предел `takeCell` или объём капли (раздел «После Phase 19» в `07-roadmap.md`) |
| Открытые вопросы | 1) Предел `takeCell` 50 % и рост поглощения с объёмом капли (`A029`). 2) React #418 на `?bench=1`, некритично. 3) Гены резистентности к антибиотику, сульфат/нитрат и единицы в µM — бэклог. 4) Отдельный пресет для `jelly` по желанию позже. |

---

## 2026-12-25 · Стабильная камера (не-научная, Kap-028, PR 1)

- **Толчки при касании больше не дёргают картинку.** Модель раздвигает соприкоснувшиеся клетки за один шаг, иногда на много радиусов. `src/view3d/glide.ts` показывает обычное плавание без задержки, а лишнюю часть толчка отдаёт примерно за 0,3 с. Работает в 2D, 3D и «Рентгене»; в модель ничего не пишется.
- **Цель слежения стоит в центре экрана.** Плавным остаётся только переход к новой цели. Если клетка исчезла, камера остаётся на месте. Ограничение у края капли во время слежения снято.
- **Панель сдвигает кадр плавно** и не сбрасывает увеличение, выбранное человеком.
- **3D-капля при открытии помещается на экран** и подстраивается под дождь и открытый ящик, пока камеру не двигали.
- Детализация открытого разреза не меняется вместе с автокачеством.
- Тесты: `src/view3d/glide.test.ts` (8), в том числе «цель не дальше 2 % от центра» при скоростях ×1, ×5 и ×20.

## 2026-12-25 · Замер скорости в `phase10` (протокол теста, §8a)

- Берётся лучший из трёх повторов, предел снижен с 20 до 10 мс. Раньше измерялся один холодный запуск, и на медленных машинах CI он давал 21–27 мс без замедления кода.
- Запас относительно обычного времени стал больше: замер ловит замедление примерно от 2,2 раза вместо 1,5.
- Модель, `4aad15a1` и `0694e5b4` не менялись.

## 2026-12-24 · «Атлас капли» и четыре новые 3D-модели (не-научная, Phase 21C)

- **Модели:** архея, дрожжи, вирус в оболочке, гигантский вирус. Все части нажимаются и есть в списке.
- **«Атлас капли»** в «Клетки» → «Виды»: живые, спящие, полуживые, неживые, вещества. Образец «Из учебника» открывается в 3D, посев одной кнопкой, вещество ведёт на полку реагентов. Если посев невозможен, рядом написана причина. Прион — только карточка.
- **Кнопка «Вирусы»** у сложной клетки выпускает её вирусы; у археи и дрожжей закрыта с объяснением.
- **Проверено** на 375, 768 и 1280 px, с клавиатуры, при уменьшенном движении и без WebGL2.
- **Не сдвинулись:** `src/sim/`, `4aad15a1`, `0694e5b4`.

## 2026-12-24 · Археи и дрожжи (научная, Phase 21B)

- Архея — отдельный домен (`A034`), дрожжи — сложная клетка с меткой `form: "yeast"` (`A035`). Шесть лабораторных пресетов.
- Оба вида вне `PRESETS`, поэтому базовые линии и старые сохранения не изменились. `phase21b.test.ts`: 16 тестов.

## 2026-12-24 · Круг хозяев вирусов (научная, Phase 21A)

- Фаг заражает только бактерий (`A032`), у сложных клеток два своих вируса (`A033`). `phase21a.test.ts`: 14 тестов.
- Отпечаток `35b4b337` → `4aad15a1` и golden-хеши сдвинуты отдельным коммитом; вердикт `0694e5b4` прежний.
- Протоколы двух старых опытов (медь в `phase11`, антибиотик в `phase13`) изменены по §8a.

## 2026-12-24 · «Рентген» как учебное пособие (не-научная)

- **Объекты капли:** двойной клик открывает вирус, частицу с геном, спору, пузырёк и нить ДНК. Заражение показано уколом, это рисунок: такой стадии в модели нет.
- **13 видов клеток** вместо двух общих шаблонов. Вид выбирают роль и гены (`src/ui/xray-kind.ts`), подпись говорит, почему он такой. У амёбы, инфузории, жгутиконосца и клетки с ядом ген брони нарисован тонкой плёнкой.
- **Биоплёнка:** клетка на стекле лежит в общей слизи; соседей нарисовано столько, сколько их в модели рядом, но не больше шести.
- **Карточки частей:** нажатие на рисунок или выбор из списка. Метки «Из капли», «Так в капле» и «Из учебника».
- **Без WebGL2** «Рентген» теперь открывается поверх плоской капли с теми же карточками; раньше открывался только «Учебный стенд».
- **Проверено** на 375, 768 и 1280 px, с клавиатуры и при уменьшенном движении.
- **Находка записана на Phase 21:** фаги модели заражают и сложные клетки (`07-roadmap.md`).
- **Не сдвинулись:** `src/sim/`, `35b4b337`, `0694e5b4`.

## 2026-12-24 · Без внешнего скрипта Grok (не-научная, GDPR)

- Страница больше не загружает `https://grok.com/grok-app-builder/extensions.js`. Правка в `scripts/grok-pwa-shared.mjs`; переменная `VITE_GROK_EXTENSIONS` больше ни на что не влияет.
- Манифест, иконки, карточка для ссылок и остальной платформенный код остались.
- Тест проверяет, что скрипт не добавляется и убирается из готового HTML. Три теста включения и повтора скрипта заменены одним, поэтому `test:platform` теперь 398.

## 2026-12-24 · «Рентген» клетки, шаги 9–11 (не-научная, Phase 20B)

- **Рисунок следует за моделью:** `src/ui/xray-state.ts` читает состояние, `src/view3d/xray/visual.ts` переводит его в число и яркость частей, `live.ts` их двигает. На паузе и после гибели движение стоит; при `prefers-reduced-motion` части стоят всегда. Подпись: «Форма условная, состояние из модели».
- **Показания и действия:** `src/components/hud/xray-panel.tsx`. От 1024 px панель слева, уже — кнопки «Показатели» и «Действия». Цвет точки совпадает с цветом на рисунке. Дозы УФ 0,3 / 1 / 3 по калибровке Phase 20A; сильная убивает часть клеток.
- **«Учебный стенд»:** так теперь называется `Cell Lab`. Исправлены подписи, что в капле нет УФ, разрывов ДНК и мРНК; УФ и антибиотик можно вернуть в каплю. Без WebGL2 стенд открывают кнопка «Рентгена» и клавиша `X`.
- **Скорость:** капля за разрезом рисуется в уменьшенную картинку раз в 4 кадра. На программной отрисовке (без видеокарты) кадр с «Рентгеном» примерно вдвое дольше обычного; цель «не хуже −20 %» не подтверждена. Замер на своём устройстве: `?bench=1` и `?bench=1&xray=1`.
- **Не сдвинулись:** `src/sim/` не менялся, `35b4b337`, `0694e5b4`.

## 2026-12-24 · «Рентген» клетки, шаги 7–8 (не-научная, Phase 20B)

- **Вход:** кнопка в шапке, клавиша `X` или двойной клик по клетке. Из 2D экран сам переходит в 3D, после выхода возвращается. Капля не останавливается, камера следует за клеткой. Без WebGL2 двойной клик, как раньше, только приближает.
- **Гибель клетки:** рисунок сереет, строка сверху называет причину и предлагает соседнюю клетку. Причина названа, только если модель даёт её однозначно (`src/ui/xray.ts`).
- **Рисунок:** `src/view3d/xray/`, грузится отдельно при первом входе, без новых библиотек и файлов. Сложная клетка и бактерия построены по-разному; хлоропласты, жгутик, стенка, слизь и плазмиды зависят от генов клетки.
- **Граница:** ядра, Гольджи, крист и отдельных рибосом в модели нет. Подпись на экране: «Рисунок условный: по типу и генам клетки». Состояние клетки на рисунок пока не влияет (шаг 9).

## 2026-12-24 · Шрифты внутри проекта (не-научная, GDPR)

- Fraunces и Outfit лежат в `src/assets/fonts/` вместе с лицензиями OFL, подключает их `src/fonts.css`. Браузер больше не обращается к `fonts.googleapis.com` и `fonts.gstatic.com`.
- Файлы те же, что отдавал Google; вьетнамский набор не перенесён.
- Кириллицы в этих шрифтах нет и раньше не было: русский текст рисуется системным шрифтом.
- `src/ui/local-assets.test.ts` не даёт вернуть внешнюю загрузку.

## 2026-12-24 · Простой интерфейс и простые слова (не-научная)

- **Экран:** сверху день, пауза, 2D/3D, «Слои» и «?». Внизу четыре раздела: «Вещества», «Капля», «Клетки», «Опыты». Окна открываются вкладками раздела. Последнее событие видно только в «Опыты» → «Хроника».
- **Карточка клетки:** энергия, здоровье, состояние, «Следить». Остальное по кнопке «Подробнее».
- **Простые слова по умолчанию.** Формулы, термины, точные единицы и FPS возвращает «Научный вид» в меню «?». Правила: `05-dev-rules.md`, п. 11.
- **Остаются научными и в простом виде:** названия и описания лабораторных протоколов (они лежат в `src/sim/`), скачанная карточка и отчёт опыта, `Cell Lab`.
- **Тур** (`TOUR_VERSION` 2, покажется ещё раз) и справка по клавишам описывают новое меню.
- **Касание:** кнопки не меньше 40 px на узком и сенсорном экране.
- **Код:** новые `plain-language.ts`, `plain-text.ts`, `sections.ts`, `species-drawer.tsx`, `gene-study.tsx`, `layers-panel.tsx`, `settings-panel.tsx`, `drop-summary.tsx`, `cell-card.tsx`; удалены `lens-bar.tsx`, `sheet3d.tsx`.
- **Не сдвинулись:** `src/sim/` не менялся, `35b4b337`, `0694e5b4`.

## 2026-12-23 · Phase 20A (научная): ДНК, мРНК и трансляция в клетке, УФ-луч

- **Профиль клетки (`A030`):** `chemistry/phase20.ts`, `world/molecular.ts`. Появляется после первого стресса. Ремонт разрывов тратит энергию, неисправленные усиливают мутации. мРНК и трансляция только для показа.
- **УФ (`A031`):** `World.uvPulse`. Гибель через прежний порог `A026`.
- **Сохранение:** необязательный ключ `mol`; старые сейвы читаются, продолжение точное.
- **Не сдвинулись:** `35b4b337`, `0694e5b4`, golden 5/5. Старые тесты не менялись. Опыты с перекисью и медью дают немного другие числа.
- **Отклонено:** прямое повреждение клетки от разрывов. Оно убивало персистеров после перекиси и роняло тест отбора каталазы в `phase18`.
- **Тесты:** `phase20.test.ts` (18).
- Отчёт: `docs/reports/phase-20a-report.md`.

---

## 2026-12-23 · Phase 19 (научная): поглощение клеткой не зависит от числа слоёв

- **Модель:** `bindDrug`, `uptakeCopper` и `catalase` берут долю ячейки × `nz / 4` (`chemistry/phase19.ts`, `A029`). На 6 слоях клетка брала в 1,5 раза меньше, чем на 4, для которых заданы константы.
- **Не сдвинулись:** `35b4b337`, `0694e5b4`, golden 5/5. В этих мирах нет антибиотика, меди и перекиси. Опыты с ними дают немного другие числа.
- **Реестр:** `A016` (вред слабого стресса виден по рождениям), `A026` (порог достигается в медных пресетах; прежнее «не больше 1,78» было верно для одного seed), новое `A029`.
- **Тесты:** `phase19.test.ts` (11). По правилу 8a: серия доз антибиотика в `phase13` на 24 seed и строгая проверка `drugGrowth`; `glucose-vs-doc` в `phase11` дополнен 36 seed, `p < 0,01`.
- **Не исправлено:** предел `takeCell` и зависимость от объёма капли, см. `07-roadmap.md`.
- Отчёт: `docs/reports/phase-19-report.md`.

---

## 2026-12-23 · «Живой разрез клетки» (`Cell Lab`, не-научная)

- **`src/cell-lab/`:** движок «ДНК → мРНК → белок → функция» с фиксированным шагом 1/30 с и своим ГПСЧ. Старт из копии `readCellDetails`: домен, 23 локуса, энергия, АФК, заражение. Каталаза добавлена условно, если капля ещё не встречала H₂O₂.
- **Разрез:** крестики разрывов и дуги ремонта на ДНК; частицы мРНК идут через поры к ЭПР и рибосомам 80S, у прокариот рибосомы 70S садятся на мРНК у нуклеоида. Под блоком транскрипции поток иссякает, под блоком трансляции рибосомы замирают, а мРНК остаётся. С `prefers-reduced-motion` нет дрейфа и движения частиц, кадр раз в 0,5 с.
- **Возврат в каплю:** H₂O₂ и Cu²⁺ (доза задана концентрацией у клетки), фаг для прокариот, случайная мутация, корм, выброс ДНК. Только песочница без протокола, опыта и сценария. УФ, блокаторы, переключатели генов и вирус эукариот остаются в лаборатории.
- **Капля:** на паузе, пока окно открыто; прежнее состояние возвращается при закрытии и при уходе со страницы.
- **Честность:** скорости и пороги движка подобраны для наглядности, а не измерены. Единицы условные.
- **Проверки:** `test:sim` 333/333, `test:platform` 348/348 (24 новых), `typecheck`, `lint`, `scientific-audit`, `check:baselines`, `vite build`: OK. `src/sim/` не менялся, `35b4b337` / `0694e5b4` прежние. Окно проверено в Chromium на 375, 768 и 1280 px.

---

## 2026-12-23 · План Phase 19 и бэклог интерфейса (только документация)

- **Phase 19 (научная, не начата):** поглощение веществ клеткой не должно зависеть от числа слоёв сетки. Подробно в `07-roadmap.md`.
  1. `bindDrug` и `uptakeCopper`: на 6 слоях поглощение ниже примерно на 33 %.
  2. `catalase` (`A024`, `A027`): та же формула, перепроверить разложение перекиси и отбор каталазы.
  3. Проверить остальные обмены клетки с сеткой.
  4. `A016`: персистеры стареют медленнее, поэтому слабый стресс не уменьшает число живых.
  5. `A026`: перепроверить порог гибели 2, сейчас повреждение в медных пресетах доходит до 1,78.
  6. `glucose-vs-doc`: порог 9 из 12 пройден впритык, проверить возврат к 10 из 12.
  - Готово, когда поглощение одинаково на 4 и 6 слоях, балансы сходятся и прежние тесты не ослаблены. Сдвиг отпечатка идёт отдельным коммитом.
- **Бэклог интерфейса:** ошибка React #418 на `?bench=1`; режим «Живой разрез клетки» (`Cell Lab`).
- `src/` не менялся, `35b4b337` / `0694e5b4` прежние.

---

## 2026-12-23 · Объединение Phase 16, 17 и 18 в `main`

- Комплексы Cu-ЭДТА и Ca-ЭДТА тоже диффундируют по новой схеме с `dz`.
- **Отпечаток не сдвинулся:** `35b4b337`. Состояние всех 51 пресета с живой каплей побитово равно чистой Phase 16 (медь и антибиотик до 400 с, остальные первые 40 с, `headline` 20 с). Наибольшее повреждение в медных пресетах 1,78 при пороге гибели 2 (`A026`).
- **Кислотный дождь:** через 5 с у дна 0,248 отн. ед. при 6 слоях против 0,246 при 4; со старой диффузией при 6 слоях было 0,036.
- Записи Phase 17 и 18 ниже сделаны до объединения, их числа и отпечаток относятся к 4 слоям.

---

## 2026-12-22 · Phase 16 (научная): анизотропная вертикальная диффузия (`XY explicit + Z TDMA`, `H_eff`, `A021`) и `GRID_NZ = 6` — ветка `phase-16-anisotropic-nz`

- **Шаг 1 (`978d635`, Stop-Gate A пройден):**
  - `src/sim/physics/droplet.ts`: добавлена объёмно-взвешенная геометрическая высота сферического сегмента `effectiveColumnHeightUm(g)` = H·(3 + cos θ) / (2·(2 + cos θ)) с безопасной обработкой пределов.
  - `src/sim/physics/diffusion.ts`, `src/sim/chemistry/environment.ts`, `src/sim/chemistry/lazy.ts`, `src/sim/world/chemistry-step.ts`: реализовано расщепление Lie (`XY explicit` + `Z implicit Backward-Euler TDMA` с переиспользуемыми `Float64Array`-буферами) в `ScalarField.diffuse(dt, spacingUm, resistance?, dzUm?)`, шаг `dz = Math.max(1, effectiveColumnHeightUm(geometry) / nz)`.
  - `src/sim/validate/registry.ts`: добавлено допущение `A021`.
- **Шаг 2 (`e26b61b`, Stop-Gate B пройден по варианту A, правило 8a):**
  - `src/sim/chemistry/environment.ts`: `GRID_NZ` поднят `4 → 6`; `exchangeGases` масштабирует скорость поверхностного слоя как `k·(nz/4)`; ядро пипетки `addSubstance` масштабирует вертикальный охват (`zScale = nz/4`, `rz = ceil(2·zScale)`, `dz = (k - ck)/zScale`).
  - `src/sim/validate/registry.ts`, `src/view3d/fx/volume.ts`, `src/components/hud/tool-dock.tsx`, `src/sim/chemistry/phase15.test.ts`: обновлены `A010`/`A021`, 3D-объём и подписи сетки `16×16×${GRID_NZ}`.
  - По правилу 8a усилены 3 протокола тестов без ослабления утверждений (`src/sim/chemistry/phase11.test.ts`, `src/sim/chemistry/phase13.test.ts`): `antibiotic-dose-uniform` (6 повторов, строгая монотонность среднего), медь/EPS (`bareCuEps < slimyCuEps·1e-3 && < 1e-5`), `glucose-vs-doc` (12 сидов, `winsC ≥ 10`, `winsPop ≥ 9`, среднее G > D).
- **Шаг 3 (`6768c5b`):**
  - Добавлен `src/sim/chemistry/phase16.test.ts` (`8/8 PASS`) и подключён в `package.json` (`test:sim`): релаксация косинусной моды при `dz = H/nz`, масса/неотрицательность/принцип максимума TDMA при экстремальной анизотропии, `nz`-инвариантность `exchangeGases`, работа пипетки на `GRID_NZ = 6` (`k = 0` и верхний слой), консервативная миграция сейва `16×16×4 → 16×16×6` с точным продолжением, `fieldVolume.nz === 6` / `H_eff` / `A021` и бюджет времени шага.
- **Шаг 4 (отдельный финальный коммит базовых линий и документации):**
  - `SCIENCE_FINGERPRINT` обновлён `"91cf7c6d"` → `"35b4b337"` (`src/sim/perf/baselines.ts`, `scripts/check-baselines.mjs`, `src/sim/chemistry/phase11.test.ts`); `VERDICT_BASELINE = "0694e5b4"` (`ПРИБЛИЖЕНИЕ`) не изменился.
  - Обновлены 5 golden-хешей в `src/sim/world-golden.test.ts` (все `5/5` `restored === continuous`, `legacy*` сохранены; все `57` лабораторных пресетов сохранили свои `experimentHash`).
  - Обновлены комментарии `16×16×4` → `16×16×GRID_NZ` (`src/sim/world.ts`, `src/sim/chemistry/substances.ts`, `src/sim/world/views.ts`, `src/ui/tool-preview.ts`, `src/view3d/fields.ts`) и документация (`AGENTS.md`, `README.md`, `docs/00-INDEX.md`, `docs/05-dev-rules.md`, `docs/07-roadmap.md`, `docs/08-changelog.md`).

---

## 2026-12-22 · Phase 18: каталаза, жёсткость и пресеты реагентов, ветка `ccr-19d56557-77oij9`

- **Phase 16 не слита:** ветки `phase-16-anisotropic-nz` на GitHub нет. Во временной копии с `GRID_NZ = 6` тесты Phase 17 и 18 проходят. Прежний изотропный решатель при 6 слоях доносит кислоту до дна медленнее: через 5 с там 0,036 против 0,246 отн. ед. при 4 слоях.
- **Наука:** `A027` (ген каталазы), `A028` (жёсткость), реагент `hardness`, поле комплекса Ca-ЭДТА.
- **Лаборатория:** 17 пресетов в `lab/presets-phase18.ts`, 8 новых измерений. Хеши прежних 57 пресетов закреплены в `preset-hashes-57.fixture.json`.
- **Изменённые прежние тесты:** проверки «57 пресетов» считают пресеты без новых; списки веществ дополнены жёсткостью.
- **Наблюдение, не исправлено:** при слабом стрессе (H₂O₂ 0,1; половинная ЭДТА) живых не меньше, чем в контроле: часть клеток уходит в персистеры и стареет медленнее (`A016`).
- **Проверки:** `test:sim` 325/325, `test:platform` 324/324, `typecheck`, `lint`, `scientific-audit`, `check:baselines` (`91cf7c6d`/`0694e5b4`), `vite build`: OK.

---

## 2026-12-22 · Phase 17 / v2.0: «Живая капля и Лаборатория реагентов», ветка `ccr-19d56557-77oij9`

- **Phase 16:** ветки `phase-16-anisotropic-nz` нет в репозитории на GitHub, работа идёт от `main` (`c8985f9`). Код Phase 17 не зависит от `GRID_NZ`.
- **Химия:** `chemistry/phase17.ts` (кинетика и единицы), пять новых «ленивых» полей в `lazy.ts`, `World.addSubstanceSurface`, `World.releasePhages`, `World.reagentBalance`, необязательная высота в `World.sow`. Допущения `A022`–`A026`.
- **Порог гибели `A026`:** раньше повреждение росло без предела, и отравленные клетки уходили в персистеры и жили дольше здоровых. Порог 2 выбран так, чтобы траектории прежних пресетов не изменились (в медных пресетах клетки набирают до 1,96).
- **Интерфейс:** ящики «Реагенты» и «Рекорды», закладки времени в «Хронике», «Рентген капли», звук (по умолчанию выключен), облако дозы в 2D и 3D. Логика без DOM: `src/ui/{reagents,moments,bookmarks,records,lenses,sound}.ts`.
- **Изменённый прежний тест:** список пипетки в `substances.test.ts` дополнен пятью реагентами, старые проверки не ослаблены.
- **Сверка пресетов с `main`:** `capture` всех 51 пресета с живой каплей совпал побитово. Пресеты с медью и антибиотиком: до 400 с; остальные: первые 40 с; `headline`: 20 с.
- **Проверки:** `test:sim` 309/309, `test:platform` 324/324, `typecheck`, `lint`, `scientific-audit`, `check:baselines` (`91cf7c6d`/`0694e5b4`), `vite build`: OK.

---

## 2026-12-08 · Phase 15 (Track B, научная): C/N/P обмен `parasite`/`sip` (`A020`), порядок `isolate`/`sow`, `DROP_RADIUS_MAX = √20` и инфраструктура `GRID_NZ` — ветка `phase-15-track-b`

- **Шаги 1–2 (`e0a5a5d`):**
  - `src/sim/world/organisms.ts`, `src/sim/world/interactions.ts`, `src/sim/validate/registry.ts`: материальный перенос `reduced/N/P` от хозяина к прикреплённому `parasite` и от фототрофа к `sip`-гостю через `partitionMeal` + `w.chemicals.bury(...)` (допущение `A020`, строгое закрытие баланса элементов `< 1e-9` и `MatterBooks < 1e-12`).
  - `src/sim/world.ts`: очистка `c.isolate` перенесена строго **после** `replacePopulations(c.populations)` в `applyLabControls` (сохраняя споры генезиса без `setup.isolate = 1`, `antibiotic-dose-uniform` остаётся монотонным); в `World.sow()` добавлена привязка `bindSimRng(this.rng)`.
- **Шаги 3–4 (`795068a`, `c832a17`):**
  - `src/sim/world/shared.ts`, `src/sim/world/climate.ts`, `src/view3d/substrate-visuals.ts`: разделены `FLOOD_RADIUS_MAX = √10` (естественный предел дождя) и `DROP_RADIUS_MAX = √20` (~52,7 µL на стекле `68°`); `SLIDE_SPAN_3D` расширен до `96`.
  - `src/sim/physics/diffusion.ts`, `src/sim/chemistry/environment.ts`, `src/sim/chemistry/lazy.ts`, `src/view3d/fx/volume.ts`, `src/components/view3d-bar.tsx`: экспортирована константа `GRID_NZ`, добавлена консервативная вертикальная проекция `ScalarField.loadPacked(data)` при загрузке сейвов с другим `nz`, динамическое пересоздание `Data3DTexture` в `VolumeFx` и слайдер среза `max={GRID_NZ}`.
  - **Stop-Gate B (научная находка, `c832a17`):** при проверке `GRID_NZ = 6` изотропный решатель `ScalarField.diffuse(dt, spacingUm)` замедлил вертикальный транспорт `O₂`/меди в `(6/4)² = 2.25×`, нарушив 5 калиброванных биологических тестов `phase11`/`phase12`. В соответствии с запретом на ослабление ранних научных тестов живой `GRID_NZ` оставлен `4`, инфраструктура `GRID_NZ`/`loadPacked`/`VolumeFx` сохранена, а анизотропная вертикальная диффузия (`dz = heightUm / nz`) вынесена в **Phase 16**.
  - Добавлен набор `src/sim/chemistry/phase15.test.ts` (`6/6 PASS`) и зарегистрирован в `package.json` (`test:sim`).
- **Шаг 5 (выделенный коммит базовых линий и документации):**
  - `SCIENCE_FINGERPRINT` обновлён `"7dd09c49"` → `"91cf7c6d"` (`src/sim/perf/baselines.ts`, `scripts/check-baselines.mjs`, `src/sim/chemistry/phase11.test.ts`); `VERDICT_BASELINE = "0694e5b4"` не изменился.
  - Обновлены 5 golden-хешей в `src/sim/world-golden.test.ts` (все `5/5` `restored === continuous` и `13/13` в `persistence.test.ts`; все `57` лабораторных пресетов сохранили свои `experimentHash`).
- **Проверки на `phase-15-track-b`:** `typecheck`, `lint`, `check:baselines` (`91cf7c6d`/`0694e5b4`), `scientific-audit`, `build` **OK**; `test:sim` **287/287 PASS** (229 + 58); `test:platform` **301/301 PASS**.

---

## 2026-12-07 · v1.2 Track A+: тур 30 с, сценарии-вызовы и экспорт карточек — ветка `v1.2-tour-scenarios-share`

- **Шаг 1 (`4d915f3`):** интерактивный тур за 30 с (`src/ui/tour.ts`, `src/components/hud/tour-overlay.tsx`, якоря `scale`/`dock`/`microscope`/`help`, пропуск по `Esc`, повтор из `?`, `prefers-reduced-motion`, учёт стартовых карточек/импорта; тесты `src/ui/tour.test.ts` `7/7`).
- **Шаг 2 (`4bf12a3`):** 6 кураторских сценариев и «Что если…» (`src/ui/scenarios.ts`, `src/components/hud/scenario-panel.tsx`) поверх публичных профилей, `disturb()` и `addSubstanceUniform` с детерминированным расписанием по `world.time` и фиксацией исхода `settled`; тесты `src/ui/scenarios.test.ts` `5/5`.
- **Шаг 3 (`35f477f`):** воспроизводимые коды `kaplya-exp@1` и экспорт карточек (`src/ui/share-config.ts`, `src/ui/experiment-card.ts`, `src/components/hud/share-panel.tsx`): проверка контрольной суммы `fnv1a`, белый список ключей, проверка версии движка, модалка подтверждения `?exp=`, экспорт в PNG (`960×540`), SVG, JSON и текстовый отчёт с `7dd09c49`/`0694e5b4` и `ПРИБЛИЖЕНИЕ`; тесты `src/ui/share-config.test.ts` (`6/6`) и `src/ui/experiment-card.test.ts` (`4/4`).
- **Проверки на `v1.2-tour-scenarios-share`:** `prettier --check`, `typecheck`, `lint`, `check:baselines` (`7dd09c49`/`0694e5b4`), `scientific-audit`, `build` OK; `test:platform` **301/301 PASS**; `test:sim` **281/281 PASS** (2 пакета: 223 + 58); `git diff --name-only main -- src/sim/` пуст.
- **Не менялось:** вся директория `src/sim/`, формулы, константы, ГСЧ, `World.snapshot()`, формат `capture`/`applyCapture`, golden `5/5`, 57 пресетов.

---

## 2026-12-07 · v1.1 Track A: подложки, профили среды и «Пруд» — ветка `v1.1-env-profiles-pond`

- **Шаг 1 (`4adb83b`):** `src/ui/environment-profiles.ts` — 6 подложек, 6 профилей, `applySubstrate`/`applyEnvironmentProfile`, удержание объёма; тесты `src/ui/v11-profiles.test.ts`.
- **Шаг 2 (`c47d68e`):** read-only визуалы подложек в 2D/3D (`src/view3d/substrate-visuals.ts`, `src/sim/render.ts` — только отрисовка).
- **Шаг 3 (`2012de8`):** интеграция в UI (панель размера капли, ящик среды, HUD, `droplet-app.tsx`), камера 3D до `120`.
- **Проверки:** `typecheck`, `lint`, `check:baselines` (`7dd09c49`/`0694e5b4`), `scientific-audit`, `build` OK; `test:platform` **279/279**; `test:sim` **281/281** (2 пакета: 223 + 58; на 2-vCPU ВМ таймингный тест `phase10.test.ts:427` иногда флейкует при нагрузке, повторный прогон проходит).
- **Не менялось:** формулы, константы, ГСЧ, `World.snapshot()`, golden, 57 пресетов.

---

## 2026-12-07 · Предрелизная финализация v1.0: интеграция `release/v1.0` (PR #18), зелёный CI и документация — ветка `release/v1.0`

- **Интеграция и тестовый CI (`3b5383a`, `e51b7c8`, `6d867ae`):**
  - Ветка `release/v1.0` создана от `phase-14-ux-microscope` (`7c7f6f7`), выполнено слияние `origin/main` (`c531f68`) с безпотерьным разрешением конфликтов в `docs/{00-INDEX,07-roadmap,08-changelog}.md` (сохранены `docs/05-dev-rules.md` раздел `8a`, промпты `11..13`, записи `2026-12-04` и все секции Phases 12–14).
  - Устранены тестовые несоответствия TypeScript в `src/sim/chemistry/phase12.test.ts` и `src/sim/chemistry/phase13.test.ts` (поля `AssimilationInput`, `limitation: "multiplicative"`, `w.lightPower`, арность `relativeTo`) без изменения расчётной логики и строгости проверок; в `.github/workflows/ci.yml` добавлен шаг `npm run build`.
  - Полный прогон GitHub Actions [CI #47861873739](https://github.com/Okean0807/kaplya/actions/runs/47861873739) на `6d867ae` завершён с итоговым статусом **`success`**: `sim` (`7m 31s`: `npm ci`, `typecheck`, `lint`, `test:sim` `279/279`, `scientific-audit`, `check:baselines` `7dd09c49`/`0694e5b4`) и `platform` (`1m 7s`: `npm ci`, `test:platform` `267/267`, `npm run build`).
- **Предрелизная актуализация документации (`release/v1.0`):**
  - Обновлён `README.md` под v1.0 (модель Phases 1–13, 57 пресетов, статус модели «ПРИБЛИЖЕНИЕ», режимы 2D/3D, «Микроскоп» `M`, камера и горячие клавиши `?`/`Esc`, команды и правила базовых линий).
  - В `AGENTS.md` и `docs/05-dev-rules.md` синхронизированы ссылки на актуальный отпечаток `7dd09c49` и число тестов `279`.

---

## 2026-12-07 · Phase 14 (Шаг 5 / финализация): троттлинг React-UI 4–6 Гц, полная верификация и индексные документы — ветка `phase-14-ux-microscope`

- **Read-only граница (вся Phase 14, коммиты `764add4`..`47ef730`):** в `src/sim/` затронут только визуальный 2D-рендерер `src/sim/render.ts` (`git diff --name-only 84a0b12..47ef730 -- src/sim/` = `["src/sim/render.ts"]`); `World.snapshot()`, физика/химия/биология, 57 `experimentHash`, `SCIENCE_FINGERPRINT = "7dd09c49"`, `VERDICT_BASELINE = "0694e5b4"` и все 5 golden-хешей не менялись; платформенный слой (`.grok/`, `src/lib/`, `migrations/`, `scripts/`, `public/`) не затронут.
- **Код Шага 5 (`47ef730`):**
  - `src/ui/throttle.ts`, `src/ui/events.ts`: добавлены `UI_POLL_MS = 220` (~4,5 Гц), `UI_INTERACTION_MIN_MS = 180` (≤ 5,5 Гц), `createThrottleGate`, `cameraHudEqual` и `eventFeedEqual`.
  - `src/components/droplet-app.tsx`: фоновый опрос переведён на `220 мс`, непрерывные 60 FPS жесты (`stepKeyPan`, `onWheel`, `pinch`/`panDrag`/`watchDrag`, протяжка `light`/`nutrient`/`toxin` в `apply(p, true)`) троттлятся до `180 мс` с немедленной финализацией на `endPointer`, посторонние клавиши в `onKeyDown` не вызывают `snapshot()`/`readCellDetails()`, лента событий и состояние камеры дедуплицируются без лишних ре-рендеров React.
  - `src/ui/phase14.test.ts`: добавлены 3 теста троттлинга (симуляция 60 FPS за 1 с → `4..6` срабатываний) и дедупликации (`15/15 PASS`).
- **Проверки на `47ef730`:**
  - `npm run check:baselines` **OK** (`7dd09c49` / `0694e5b4`); `npm run scientific-audit` **exit 0** (`0694e5b4`); `PRESETS_COUNT = 57` (`src/sim/lab/` diff пуст).
  - Офлайн-набор `test:sim` (18 файлов без `three`): **265/265 PASS** (`world-golden` `5/5` с `restored === continuous` `5/5` + `readonly` `4/4` + `view3d` `15/15` = `24/24`; `foundation..phase9 + persistence + substances` = `161/161`; `phase12 + phase13` = `22/22`; `phase11` = `36/36`; `phase10` = `22/22` на холостом CPU за `670.68 мс` после срабатывания известного порога на строке 427 при пакетной нагрузке).
  - Офлайн `test:platform`: **218/218 PASS** (включая `phase14.test.ts` `15/15`); статический аудит по 24 файлам Phase 14 = `0` проблем, `0` запрещённых формулировок. (`npm ci`, `typecheck`, `lint`, `v2.test.ts`, `gate-identity.test.ts`, `app-data.test.ts`, `build` требуют `node_modules` на CI.)
- **Документация:** финализирован `docs/reports/phase-14-report.md`, обновлены `docs/00-INDEX.md`, `docs/04-phase-history.md`, `docs/07-roadmap.md` и `docs/08-changelog.md`.

---

## 2026-12-07 · Phase 14 (Шаг 4): 2D-предпросмотр инструментов, режим пипетки `uniform: 1`, справка `?` / `Esc` и контраст HUD — ветка `phase-14-ux-microscope`

- **Read-only граница:** в `src/sim/` затронут только визуальный 2D-рендерер `src/sim/render.ts` (`git diff --name-only 84a0b12..HEAD -- src/sim/` = `["src/sim/render.ts"]`); `World.snapshot()`, физика/химия/биология, `SCIENCE_FINGERPRINT = "7dd09c49"` и `VERDICT_BASELINE = "0694e5b4"` не менялись.
- **Код Шага 4 (`2847fe4`):**
  - `src/ui/tool-preview.ts`, `src/sim/render.ts`: расчёт и 2D-рендеринг визуального предпросмотра под курсором (кольцо дисперсии `spread` или общекапельное распределение `uniform: 1` и плашка вещества/дозы для пипетки, силуэт клетки для посева, пунктирная связь от первого родителя `mateId` для `cross`, контуры кистей `Свет`/`Корм`/`Яд`/`Отбор`), живой слушатель `prefers-reduced-motion` в `bindCanvas`, чистый резолвер `resolveEscapeAction` и справочник `SHORTCUT_GROUPS`.
  - `src/components/hud/shortcuts-modal.tsx`, `src/components/hud/top-hud.tsx`, `src/components/hud/tool-dock.tsx`, `src/components/microscope/microscope-overlay.tsx`, `src/styles.css`, `src/components/droplet-app.tsx`: модалка горячих клавиш `?`, приоритетный обработчик `Esc`, переключатель пипетки `Точечно` vs `Равномерно 3D` (`addSubstanceUniform`), высококонтрастный стиль `.kaplya-hud-surface` + `[data-optics="bright" | "phase"]`, расширенный `prefers-reduced-motion` и адаптация `375px`/`1280px+`; восстановлен импорт `ROLE_LABEL` в `droplet-app.tsx`.
  - `src/ui/phase14.test.ts`: добавлены тесты `buildCursorPreview2D`, `pipetteDispersionRadiusWorld`, `resolveEscapeAction` и `SHORTCUT_GROUPS` (`12/12` PASS).
- **Проверки:** `check:baselines` OK (`7dd09c49`/`0694e5b4`), `scientific-audit` exit 0 (`0694e5b4`), офлайн-набор `test:sim` `265/265 PASS` (`world-golden` `5/5` с `restored === continuous` `5/5`, `readonly` `4/4`, `view3d` `15/15`, 14 наборов `219/219`, `phase10` `22/22`; без `v2.test.ts`), офлайн `test:platform` `215/215 PASS` (включая `phase14.test.ts` `12/12`). Отчёт: `docs/reports/phase-14-report.md`.

---

## 2026-12-07 · Phase 14 (Шаг 3): сквозной режим «Микроскоп» (2D/3D), 3-вкладочный `CellInspector` и 300-шаговое доказательство неизменности — ветка `phase-14-ux-microscope`

- **Read-only граница:** в `src/sim/` затронут только визуальный 2D-рендерер `src/sim/render.ts` (`git diff --name-only 84a0b12..HEAD -- src/sim/` = `["src/sim/render.ts"]`); `World.snapshot()`, физика/химия/биология, `SCIENCE_FINGERPRINT = "7dd09c49"` и `VERDICT_BASELINE = "0694e5b4"` не менялись.
- **Код Шага 3 (`088a27f`):**
  - `src/ui/inspect.ts`: чистый read-only селектор `readCellDetails(world, cellId)` (без `simRandom`, `ensureLazy`, `ensureGenes`, `countNear`): биометрия, зона, A018 структурное созревание (`95%`), запас `C:N:P`, 6 ворот деления, лимиты Либиха, стрессы/ROS/антибиотик/Cu/фаги, 23 локуса с категориями и локальный 3D-воксель среды (`chemicals.anyField`).
  - `src/components/microscope/microscope-overlay.tsx`, `src/components/microscope/cell-inspector.tsx`, `src/components/sheet3d.tsx`, `src/components/hud/top-hud.tsx`, `src/components/droplet-app.tsx`, `src/sim/render.ts`: сквозной режим «Микроскоп» (`M` / кнопка в шапке / кнопка в карточке; оптические фильтры `sky`/`bright`/`dark`/`phase`, прицел, масштаб клеток 3D `×1..×4`, фокус на клетке) и 3-вкладочный инспектор клетки поверх кросс-режимного адаптивного контейнера `Sheet3D` (заменил прежний встроенный `Inspector`); в `render.ts` добавлен светлопольный контраст для `drawRings`.
  - `src/view3d/readonly.test.ts`, `src/ui/phase14.test.ts`: доказательство неизменности `capture`, `snapshot`, `rng.state` и отсутствия аллокации `chemicals.lazy` при 300-шаговом вызове `readCellDetails` и `readWorldEventFeed` + 60-шаговый тест с дозированными веществами + тесты порога зрелости A018.
- **Проверки:** `check:baselines` OK (`7dd09c49`/`0694e5b4`), `scientific-audit` exit 0 (`0694e5b4`), `world-golden` + `phase14` + `readonly` + `view3d` `34/34` PASS (`5/5` golden `restored === continuous`), остальные офлайн-тесты `test:sim` `219/219` PASS (`81/81 suites`; `phase10` 21/22 из-за холодного JIT `22.65 ms > 20.0` на строке 427), офлайн `test:platform` `213/213` PASS. Отчёт: `docs/reports/phase-14-report.md`.

---

## 2026-12-07 · Phase 14 (Шаг 2): камера 2D/3D (до 18×, изометрия, демпфирование), жесты панорамирования и масштабная линейка `µm` — ветка `phase-14-ux-microscope`

- **Read-only граница:** в `src/sim/` затронут только визуальный 2D-рендерер `src/sim/render.ts` (`git diff --name-only 84a0b12..HEAD -- src/sim/` = `["src/sim/render.ts"]`); `World.snapshot()`, физика/химия/биология, `SCIENCE_FINGERPRINT = "7dd09c49"` и `VERDICT_BASELINE = "0694e5b4"` не менялись.
- **Код Шага 2 (`4b9dd24`):**
  - `src/ui/camera-math.ts`, `src/ui/phase14.test.ts`, `src/view3d/view3d.test.ts`: чистые хелперы `presetPose3D` (`"top" | "iso" | "side"`), `panDeltaFromKeys` и тесты математической согласованности линейки/камеры с геометрией капли.
  - `src/sim/render.ts`: зум 2D увеличен до `18×`, добавлено плавное демпфирование (`damp`), снят жёсткий скачок у `1×`, добавлены `panByScreenSmooth`, `focusOnWorld`, задел под 2D-оптику/прицел/курсор (`setMicroscope2D`, `setReticle2D`, `setCursorPreview2D`) и `umPerPixel` в `getCamera()`.
  - `src/view3d/camera.ts`, `src/view3d/scene.ts`, `src/components/view3d-bar.tsx`: снижен `minDistance` до `0.16`, добавлен пресет `"iso"` («Изометрия»), плавные переходы с учётом `prefers-reduced-motion`, панорамирование в любом инструменте (`Space+ЛКМ` / `СКМ` / `Shift+ПКМ`), двойной клик по клетке (`onDoubleClickCell`), `focusSelected`, `umPerPixel` и `magnification` в `View3DState`.
  - `src/components/hud/camera-hud.tsx`, `src/components/hud/top-hud.tsx`, `src/components/droplet-app.tsx`: вынесен виджет `CameraHud` с масштабной линейкой `мкм`/`мм`, реальным зумом `×N` в 2D/3D, ракурсами и `Следить`; добавлены `WASD`/стрелки (через `e.code`), удержание `Пробел` для пана vs тап для паузы, `ПКМ`/`СКМ` панорамирование и синхронный `applyFollow` для родов.
- **Проверки:** `check:baselines` OK (`7dd09c49`/`0694e5b4`), `scientific-audit` exit 0 (`0694e5b4`), `phase14` + `view3d` + `readonly` + `world-golden` `30/30` PASS (`5/5` golden `restored === continuous`), остальные офлайн-тесты `test:sim` `219/219` PASS (`phase10` 21/22 из-за холодного JIT `23.89 ms > 20.0` на строке 427), офлайн `test:platform` `211/211` PASS. Отчёт: `docs/reports/phase-14-report.md`.

---

## 2026-12-07 · Phase 14 (Шаг 1): чистый слой `src/ui`, декомпозиция HUD/ящиков, «Хроника» и настройки размера капли — ветка `phase-14-ux-microscope`

- **Классификация:** не-научная задача (UI / UX / визуализация); ядро `src/sim/` и `World.snapshot()` не затрагивались (`git diff --name-only 84a0b12..HEAD -- src/sim/` пуст).
- **Чистый DOM-независимый слой (`764add4`):**
  - `src/ui/camera-math.ts`, `src/ui/scale-bar.ts`, `src/ui/events.ts` (`readWorldEventFeed`, режимы «События» и «Журнал» с группировкой и фильтрами категорий), `src/ui/droplet-presets.ts` (геометрия `µL`, логарифмический ползунок, пресеты размера капли).
  - `src/ui/phase14.test.ts`: 7/7 тестов (включая 120-шаговую read-only проверку `readWorldEventFeed`); подключён к `test:platform` в `package.json`.
- **Декомпозиция HUD и ящиков (`src/components/`):**
  - `src/components/hud/{types.ts,top-hud.tsx,tool-dock.tsx,event-feed.tsx}`, `src/components/drawers/{droplet-size-panel.tsx,environment-drawer.tsx}`, рефакторинг `src/components/droplet-app.tsx` (`1789 → 1417` строк): сворачиваемая верхняя панель в 2D и 3D, политика одного открытого ящика (`activeDrawer`), выделенная «Хроника» и панель размера капли (`µL`, диаметр/высота/угол, выбор `conserve` для `world.adoptVolume`).
- **Проверки:** `npm run check:baselines` (`7dd09c49` / `0694e5b4`) OK; `npm run scientific-audit` exit 0 (`0694e5b4`); `phase14.test.ts` 7/7 PASS; офлайн `test:sim` (`foundation`, `phase2..9`, `world-golden` 5/5, `readonly`, `view3d`, `persistence`, `substances`, `phase11..13`) 240/240 PASS; `phase10.test.ts` отпечаток PASS, 21/22 (на холодном JIT VM строка 427 `stepMs < 20.0 ms` показала `20.34 ms`, пункт бэклога `docs/07-roadmap.md:113`); офлайн `test:platform` 210/210 PASS (`typecheck`, `lint`, `v2.test.ts`, `gate-identity.test.ts`, `app-data.test.ts`, `build` требуют `node_modules` на CI). Отчёт: `docs/reports/phase-14-report.md`.

---

## 2026-12-07 · Phase 13 (Шаг 4 / финализация): калибровка `1,8×`/`2,5×`, 12 пресетов, `phase13.test.ts`, перф и `Phase 13: fingerprint` — ветка `phase-13-lifecycle-kinetics`

- **Калибровка однократного Моно DOC (`b69d953`):**
  - `src/sim/chemistry/metabolism.ts`: экспортирован `HETERO_VMAX_SCALE = 1.8` в `assimilate()` для `heteroBase` и `glucoseBase`.
  - `src/sim/chemistry/phase11.ts`: `GLUCOSE_VMAX_RATIO = 2.5` (сохраняет преимущество глюкозы `K_half = 0.02` при C-лимитировании `6/6` C, `≥ 5/6` численность).
  - `src/sim/validate/registry.ts`: уточнены `A011` и `A019`.
  - `src/sim/chemistry/phase12.test.ts` (правило 8a, с явным обоснованием `A018 + A019`): тест песочницы расширен до `3000` шагов (`minAlive >= 3`, `final >= 5`, факт `min3000 = 4, final = 9`); пик `growth-curve` обновлён `>= start * 4` плюс проверка `divisions >= 40` (факт `4 → 19`, `77` делений, спад до `10`, `carbonGap = -9.4e-15`).
- **Пресеты и тесты (`aaa661f`):**
  - `src/sim/lab/model.ts`, `src/sim/lab/runner.ts`, `src/sim/lab/measure.ts`, `src/sim/lab/presets.ts`, `src/sim/chemistry/substances.test.ts`: добавлены параметры `population.sip`/`ambush`/`parasite`, измерение `predation` и **12 новых пресетов** (`antibiotic-dose-uniform-*`, `sip-with-producers`, `sip-isolated`, `predator-hunter-prey`, `predator-ambush-prey`, `parasite-with-host`, `parasite-isolated`). Все **45** прежних пресетов сохранили побитово одинаковые `experimentHash`.
  - `src/sim/chemistry/phase13.test.ts` и `package.json`: добавлено 11 новых научных тестов (подключены в `test:sim`).
- **Отдельный коммит базовых линий (`505e0a7`, `Phase 13: fingerprint`):**
  - Обновлён `SCIENCE_FINGERPRINT` (`b24060e2 → 7dd09c49`) в `src/sim/perf/baselines.ts`, `scripts/check-baselines.mjs` и `src/sim/chemistry/phase11.test.ts`; обновлены 5 golden-хешей в `src/sim/world-golden.test.ts` (`restored === continuous` 5/5); `VERDICT_BASELINE = 0694e5b4` сохранён без изменений.
- **Итоги проверок:**
  - `npm run check:baselines` OK; `npm run scientific-audit` exit 0 (`0694e5b4`); офлайн-набор `test:sim`: `151` (Phase 1–10) + `53` (`world-golden`, `view3d`, `readonly`, `persistence`, `substances`) + `36` (`phase11`) + `22` (`phase12` + `phase13`) = **262/262 PASS** (`v2.test.ts`, `typecheck`, `lint`, `test:platform`, `build` не запускались в VM из-за отсутствия сети к `registry.npmjs.org` — подлежат проверке на CI).
  - Кинетика DOC (`order(0.005) = 0.9420`, `K_half = 0.0800`); все `6/6` точек `spread` IC50 в `[0.021; 0.057]`; остаточные деления `mean = 0.135, max = 0.313` (`spread`) и `0.141 / 0.250` (`uniform: 1`); серия `antibiotic-dose-uniform-*` даёт `IC50 = 0.056`.
  - Парный бенчмарк на холостой VM (`benchWorld(300)` × 5): `phase-12-growth` медиана `942.1 ms` vs `phase-13-lifecycle-kinetics` `980.1 ms` (**`+4.03%`** ≤ `+15%` PASS).
- Обновлена документация: `docs/reports/phase-13/ic50-stability.md`, `docs/reports/phase-13-report.md`, `docs/03-scientific-model.md`, `docs/04-phase-history.md`, `docs/07-roadmap.md`, `docs/00-INDEX.md`, `docs/08-changelog.md`.

---

## 2026-12-07 · Phase 13 (Шаг 3): однократное насыщение Моно для DOC (`A019`) — ветка `phase-13-lifecycle-kinetics`

- Коммит `5f82381` («Phase 13: single-Monod DOC uptake (A019)»):
  - `src/sim/chemistry/metabolism.ts`: `m.doc * Math.min(1.5, docL)` → `0.24 * docL` (однократное Моно с `K = 0.08`, опорная точка `0.24`).
  - `src/sim/world/organisms.ts`: `uptakeFactor(o, sample.doc, 0.24)` → `uptakeCapacity(o)`.
  - `src/sim/validate/registry.ts`: добавлено допущение `A019`.
- **Проверки:**
  - Кинетика DOC: порядок при `c = 0.005` снизился с `2.9075` до **`0.9385`**, эффективное **`K_half = 0.0800`** (точно равно номиналу `0.08`); глюкоза `K_half = 0.0200`, отношение `4.06×` при `c = 0.02`.
  - Глюкоза vs DOC при C-лимитировании (6 seed, `dose = 0.08`): глюкоза выигрывает **`6/6`** по `deltaC` и **`6/6`** по численности.
  - Песочница (5 seed × 3000): все 5 выживают (`seed 7` восстановился до `min = 10`, `final = 87`); `restored === continuous` = `true`; невязки материи `~1e-15`.
  - **Находка по `vmax` DOC в богатой среде:** `0.24 * docL` насыщается на `0.32` против прежних `1.24` при `doc = 0.7` (~3.9× медленнее в богатой среде), из-за чего в `phase11/12.test.ts` (62/69 pass) замедлились богатые бактериальные прогоны (`control synth 0.00755 < 0.01`, `growth-curve peak = 17`, лаб IC50 `0.011`). Зафиксировано для решения перед Шагом 4.

---

## 2026-12-07 · Phase 13 (Шаг 2): 3D-равномерный ввод `ADD_SUBSTANCE` (`uniform: 1`) — ветка `phase-13-lifecycle-kinetics`

- Коммит `299ac23` («Phase 13: 3D-uniform ADD_SUBSTANCE (world.addSubstanceUniform)»):
  - `src/sim/chemistry/environment.ts` + `src/sim/world.ts`: добавлен `addSubstanceUniform(id, amount)` с равномерным распределением по сетке `16×16×4` и точным учётом в `MatterBooks` / `LazySubstances.books`.
  - `src/sim/lab/runner.ts`: опциональные `uniform: 1` и `z` в `ADD_SUBSTANCE` (обратная совместимость 100%).
- **Проверки:**
  - `45/45` существующих пресетов сохранили побитово одинаковый `experimentHash`; `restored === continuous` = `true`.
  - Невязки книг материи и ленивых веществ `< 1e-14` (`abxGap = 9.85e-16`, `cuGap = 8.81e-16`, `C/N/P ~ 1e-15`).
  - Остаточные деления с `uniform: 1` (12 seed): **`mean = 0.146`**, **`max = 0.250`**.
  - 6-точечная сетка IC50 с `uniform: 1` (`docs/reports/phase-13/ic50-stability.md`): полная инвариантность по `organic` и `N0` (`0.009–0.012`, `high = 0.00`, монотонность `true`); ступенчатый срез первого деления при `T50 ≈ t_div` зафиксирован для перепроверки после Шага 3.

---

## 2026-12-06 · Phase 13 (Шаг 1): созревание `structuralC` перед делением (`A018`) — ветка `phase-13-lifecycle-kinetics`

- Коммит `3c38d00` («Phase 13: cell structural maturation before division (A018)»):
  - `src/sim/world/organisms.ts`: неповреждённые незрелые клетки (`damage ≤ 1e-6`, `structuralC < poolCarbon(biomass)`) переводят запас `reduced/N/P` в `structuralC/N/P` в стехиометрии `1 : 0.16 : 0.03` без потери материи.
  - `src/sim/world/reproduction.ts`: порог зрелости `MATURE_FRACTION = 0.95` перед делением.
  - `src/sim/validate/registry.ts`: добавлено допущение `A018`.
- **Проверки:**
  - Баланс материи: `C/N/P` residual `~1e-15` (`growth-curve` `carbonGap = -1.32e-14`).
  - 6-точечная сетка IC50 (`docs/reports/phase-13/ic50-stability.md`, 12 seed): эффект инокулята устранён — `organic = 0.7` даёт `0.023 (N0=16), 0.024 (N0=6), 0.025 (N0=40)` (3/3 PASS, `high = 0.00`), `organic = 0.5` даёт `0.017, 0.020, 0.021` (`high = 0.00`, у нижней границы `0.020` до Шага 3).
  - Остаточные деления (`dose = 0.2`, 12 seed): **`mean = 0.844 ≤ 1.0`** (`max = 1.063`, было `1.047 / 1.875`).
  - Песочница (5 seed × 3000 шагов): все 5 выживают (`min = 2..8`, `final = 3..440`); `restored === continuous` `true`; `phase10.test.ts` все инварианты ремонта/физиологии зелёные; в `phase12.test.ts` `9/11` pass (`growth-curve` пик `21` и `sandbox seed=7 min=2` — ожидаемое замедление второго поколения до Шага 3 по DOC).
- Подробности: `docs/reports/phase-13-report.md`, `docs/reports/phase-13/ic50-stability.md`.

---

## 2026-12-06 · Phase 12 (Шаг 3 / финализация): отпечаток, golden, таблица 36 пресетов, документация и PR — ветка `phase-12-growth`

- Коммит `15b94d5`: исправлен `cloneGenome` в `src/sim/world/shared.ts` (копирует только ключи `Genome`, устранена утечка полей `Organism` в `lineage.proto`, восстановившая побитовое `restored === continuous` на `laboratory-7`); проверка аудита `abx.doseResponse` в `src/sim/validate/phase11-checks.ts` перенесена на 14-с синтез прокариот (разрешено промптами 11/13) → `VERDICT_BASELINE = "0694e5b4"` сохранён без регрессии.
- Отдельный коммит `9cfb354` (`Phase 12: fingerprint`): обновлён `SCIENCE_FINGERPRINT` (`d82280fe` → `b24060e2`) в `src/sim/perf/baselines.ts` и `scripts/check-baselines.mjs`, обновлены все 5 golden-хешей в `src/sim/world-golden.test.ts` (с `legacy*` и `restored === continuous` 5/5); обновлён закреплённый литерал в `src/sim/chemistry/phase11.test.ts`.
- Таблица «до/после» для всех **36** существующих пресетов (`main` `c531f68` → `phase-12-growth` `9cfb354`): `36/36` `experimentHash` неизменны, все 6 чисто физических пресетов побитово прежние, «Импульс фосфата» `13` vs `4` (`3.25×`).
- Обновлена документация: финальный `docs/reports/phase-12-report.md`, `docs/03-scientific-model.md` (A011/A012, A015–A017), `docs/04-phase-history.md`, `docs/00-INDEX.md`, `docs/08-changelog.md`.
- Проверки в VM: `npm run check:baselines` OK; `npm run scientific-audit` exit 0 (`VERDICT_BASELINE = 0694e5b4`); `world-golden.test.ts` 5/5 PASS; `phase8.test.ts` 6/6 PASS; `phase11.test.ts` 36/36 PASS; `phase12.test.ts` 11/11 PASS; `persistence.test.ts` 13/13 PASS. Команды, требующие `node_modules` (`npm ci`, `typecheck`, `lint`, `v2.test.ts`, `test:platform`, `build`), не запускались из-за сетевой изоляции VM (`EAI_AGAIN registry.npmjs.org`) и будут проверены на GitHub Actions CI в PR.

---

## 2026-12-06 · Phase 12 (Шаг 2): персистеры (изоляция A016), медь/слизь (12 seed), глюкоза при C-лимите, тесты и перф — ветка `phase-12-growth`

- Коммит тестов `678c1ac` («Phase 12: phase12.test.ts, persistence domain tests, Phase 11 protocol updates»):
  - Добавлен `src/sim/chemistry/phase12.test.ts` (11 тестов: A015 часы роста, A017 домен, A016 персистеры и бактериальные пресеты, A012 синтез биомассы, A011 кинетика глюкозы и C-лимитированный рост, «Кривая роста», точное продолжение) и зарегистрирован в `package.json` (`test:sim`).
  - В `src/sim/persistence.test.ts` добавлены проверка сохранения `domain` через `capture`/`applyCapture` и проверка вывода `domain` при загрузке старого сейва `save-v4-seed7-200.json` (13/13 pass).
  - В `src/sim/chemistry/phase11.test.ts` выполнены разрешённые смены протокола (п. 8a правил, строгость сохранена или повышена):
    - юнит-тест антибиотика переведён с `o.reduced = 2 * structuralC` на 14-с синтез с `o.reduced = 0` на прокариотах (`IC50 = 0.0516` при модельном `0.05`, монотонность, высшая доза `0.079`);
    - семейство доза–эффект перенесено на бактерии (`organic = 0.7`, `N0 = 16`, `t = 0` равномерная доза, `T50 = 48 с`, 12 seed, `IC50 = 0.074`), при этом у пресетов Phase 11 сохранена проверка закрытия книг C;
    - медь и слизь усилена до 12 фиксированных seed (`3304..3315`);
    - глюкоза против DOC проверяется при C-лимитировании (избыток N, P, O₂), при сохранении проверки книг у пресетов Phase 11.
- **Персистеры и изоляция A016:**
  - `persisters-bacteria`: пик и финал `24` персистера (`pop = 76`, `div = 139`) против `persisters-bacteria-control`: `0` персистеров (`pop = 199`, `div = 392`).
  - При равномерной дозе `0.2` (стандартная среда, `E = 34`, 48 клеток на 3 seed): к `80 с` живы `42` персистера против `18` активных (`2.33×`), к `120 с` — `26` против `11` (`2.36×`).
  - Полный прогон `test:sim` с A016 vs без A016: **единственный** тест во всём наборе, зависящий от A016 — `phase12.test.ts › persisters survive a long high antibiotic dose` (PASS с A016, FAIL без A016); все остальные тесты Phase 1–12 инвариантны.
- **Медь и слизь (12 seed `3304..3315`):**
  - `copperInCells` ниже при сильной слизи в **12/12** (порог ≥ 11/12): `weak` среднее `1.956e-4` (медиана `1.955e-4`, IQR `5.289e-5`) vs `strong` `8.575e-5` (медиана `7.851e-5`, IQR `2.507e-5`).
  - Пик `cellDamage` ниже в **10/12** (порог ≥ 9/12); контроль без меди = `0`.
  - Аномалия `0.228 vs 0.022` **подтверждена как реальная** (не опечатка): `weak` mean `0.2277`, median `0.2237`, Q1 `0.1345`, Q3 `0.3552`, IQR `0.2207`, max `0.4087`; `strong` mean `0.0219`, median `0.0171`, Q1 `0.0010`, Q3 `0.0348`, IQR `0.0339`, max `0.0639` (медиана в 13× ниже; 2 прогона из 12 лежали у шумового пола).
- **Глюкоза против DOC при C-лимитировании:**
  - При равной дозе C (`0.15`, избыток N/P/O₂) глюкоза выигрывает **6/6** по приросту углерода биомассы (`+4.62e-3` vs `-2.56e-2`) и **6/6** по численности (`14.7` vs `6.3`); при `0.08` C-лимитирование подтверждено `limitationsOf` в обоих плечах, невязка C `< 1e-14`.
  - Находка на Phase 13 (`docs/reports/phase-12/uptake-curves.json`): у DOC сохраняется тройная зависимость от концентрации (порядок при `c = 0.005` равен `2.91`, эффективное `K = 0.596` вместо `0.08`); у исправленной глюкозы порядок `0.79`, эффективное `K = 0.0195` (номинал `0.02`).
- **Производительность (парный `benchWorld(300)` × 5):** `main` (`c531f68`) медиана `929.5 ms` vs `phase-12-growth` медиана `1017.3 ms` → **`+9.4%`** (в пределах бюджета `≤ +15%`).
- **Находки Шага 1 (`N0 = 6`: сжатие `structuralC`, 3D-профиль `spread()`, длина окна `T50` / стартовый запас / распад; остаточные деления `1.047`)** зафиксированы как задачи на **Phase 13** без ослабления порогов.

---

## 2026-12-06 · Phase 12 (Шаг 1 / Промпт 13): бактериостатик на синтезе биомассы (A012) — ветка `phase-12-growth`

- Коммит `f923d4c` («Phase 12: bacteriostatic acts on synthesis (A012)»):
  - `src/sim/world/reproduction.ts`: убрано `threshold /= o.growthMult` (порог деления не меняется).
  - `src/sim/chemistry/environment.ts`: добавлен опциональный `synthesisScale` в `CommitRequest` и `ChemicalEnvironment.commit`, масштабирующий анаболический синтез (`reduced`/`reducedN`/`reducedP`) с точным сохранением материи; при отсутствии препарата арифметика побитово прежняя.
  - `src/sim/world/organisms.ts`: передача `synthesisScale: o.growthMult` в `commit()` только при `o.growthMult < 1`.
  - `src/sim/validate/registry.ts`: обновлено допущение A012 (было → стало, причина).
- **Побитовая неизменность миров без препарата (до vs после `f923d4c`):** все 6 контрольных прогонов совпали побитово (`sandbox` seed 3/7/11: `052bb02f117c83fa`, `4c8efd28bebeb204`, `bfa97a6bfb66b19d`; пресеты `growth-curve` `9753693e`, `persisters-bacteria-control` `86a75808`, `antibiotic-dose-bacteria-0` `a2b54337`).
- **Сетка устойчивости кажущегося IC50 (12 seed, `t = 0`, равномерная доза, удельная скорость роста до `T50` контроля, `docs/reports/phase-12/ic50-apparent.md`):**
  - Буфер запаса энергии устранён: `organic = 0.7, N0 = 16` → `IC50 = 0.074` (было `0.123`); `organic = 0.5, N0 = 16` → `0.087` (было `0.082`); `organic = 0.7, N0 = 40` → `0.029`; `organic = 0.5, N0 = 40` → `0.022` — все 4 точки проходят (×2.5, высшая доза < 0.35, монотонность).
  - **Сработало стоп-условие на `N0 = 6`:** `organic = 0.7, N0 = 6` → `IC50 = 0.187` (высшая доза `0.53`); `organic = 0.5, N0 = 6` → `0.317` (высшая доза `0.74`).
  - **Остаточные деления** (доза `0.2` при `t = 15 с` → `55 с`, 12 seed): среднее `1.047`, максимум `1.875` (5/12 seed > 1.0).
  - **Причина (диагноз по трассе клеток):** (1) геометрическое сжатие `structuralC` в `reproduction.ts:214-228` (`×0.46` на поколение, у спор до `×0.015`) при независимой от `structuralC` скорости синтеза в `commit()`; (2) вертикальный/радиальный градиент `spread()` (ввод в `z = height * 0.5`, `r ≤ 340`, клетки на дне/поверхности видят `growthMult = 0.25–0.85` вместо `0.111`); (3) длинное окно `T50 = 60–62 с` при `N0 = 6` + стартовый запас `0.20` + распад `T½ = 90 с`.
- **Побочные эффекты (`phase11.test.ts`):** 31/36 pass; 7/8 тестов `antibiotic` (персистеры, спящие, распад, связывание, точное продолжение, книги материи) прошли. Упал юнит-тест `antibiotic › division falls monotonically` (`168..121`), т.к. он искусственно выдавал клеткам `o.reduced = structuralC * 2` под старый механизм порога энергии. Остальные 4 падения ожидаемые из предыдущих коммитов Phase 12 (литерал отпечатка `b24060e2 ≠ d82280fe` и 3 пресета Phase 11 до их переноса на Шаге 2).
- Работа остановлена по правилу промпта 13 до решения по источникам побега на `N0 = 6`.

---

## 2026-12-03 · Phase 11: глюкоза, антибиотик, медь (ветка `phase-11-substances`)

- Научная задача. Три «ленивых» вещества (поле создаётся при первой дозе), допущения A011–A014, пипетка и `ADD_SUBSTANCE`, меню полей, измерения лаборатории, `initial.eps`, 13 новых экспериментов в четырёх семействах (глюкоза против DOC; антибиотик, шесть доз; персистеры; медь и слизь), `lab/dose-response.ts`.
- Старые миры побитово прежние: отпечаток `d82280fe`, golden (`legacy*`, `restored === continuous`), 23 хеша пресетов — тестами `chemistry/phase11.test.ts` (35 тестов).
- Отдельный коммит «Phase 11: new audit checks»: пять проверок, `VERDICT_BASELINE` `df1c396b` → `0694e5b4`, `scripts/check-baselines.mjs` обновлён.
- Проверки: typecheck и lint чистые; test:sim 252/252; test:platform 252/252; аудит exit 0; check:baselines OK; build OK.
- Отчёт: `docs/reports/phase-11-report.md`. Предложения на Phase 12: генная устойчивость, сульфат и нитрат как акцепторы, калибровка единиц в µМ.

## 2026-12-04 · Ветки

Владелец включил автоудаление веток после слияния (проверено на PR #15) и вручную удалил 14 старых слитых веток. На GitHub остались только `main` и рабочая `phase-12-growth`.

## 2026-12-04 · Phase 12: кажущийся IC50 и механизм бактериостатика

Агент остановился на доза–эффект в лаборатории. Протокол: равномерная доза при t = 0, удельная скорость роста до T50 контроля, 12 seed. Кажущийся IC50 почти не зависит от плотности посева (0,12–0,14), но сильно зависит от запаса энергии: 0,4 → 0,056; 0,5 → 0,082; 0,7 → 0,123 при пределе 0,125. Соседние конфигурации предел не проходят. Таблица: `docs/reports/phase-12/ic50-apparent.md` в ветке.

Решение (промпт `docs/prompts/13-phase-12-drug-mechanism.md`): оба предложенных варианта отклонены. Принять буфер как свойство модели — значит закрепить неверный механизм и тест «впритык»; лаг или подбор запаса — подгонка протокола. Причина в механизме A012: препарат делит порог деления, и запас энергии выше порога работает как буфер. Биологически бактериостатик останавливает синтез биомассы, а не решение делиться. Поэтому `growthMult` переносится на скорость синтеза (перевод энергии и запасов в структурную биомассу); порог деления не меняется. Протокол проверки фиксируется заранее; обязательна устойчивость IC50 при N0 ∈ {6, 16, 40} и запасе ∈ {0,5, 0,7}; новый тест — не больше одного остаточного деления на клетку. Если не пройдёт — остановиться, а не ослаблять пороги.

## 2026-12-04 · Phase 12: промежуточный отчёт и решения

Промежуточный отчёт агента (ветка `phase-12-growth`, коммиты `9362ee2` … `4179881`):
- **Диагноз SCI-1…SCI-3** — одна причина: перевод энергии в массу (`commit()`, 4·10⁻⁶ и 3,2·10⁻⁶ для фото) рассчитан на масштаб примерно в 8 раз длиннее суток модели; запас на деление копился ~117 с при жизни 52–65 с.
- **`GROWTH_CLOCK = 8`** выведен по трём независимым критериям (первое деление водорослей 10–20 с; бактерия в богатой среде делится ~2 раза за жизнь; темп водорослей близок к потолку возраста и порога энергии), пересечение 7,5–9. **Принято**: значение не подогнано под тесты.
- С GC = 8: водоросли делятся с 11 с вместо 94 с; падальщик в богатой среде — с 15 с вместо «никогда»; песочница 5 seed × 3000 шагов без коллапса.
- **Домен (A017)** — явный признак, таблица пресетов с отмеченными неоднозначными случаями. **Принято.**
- **Персистеры (A016)**: содержание ×0,12, старение ×0,32. 36 из 96 живы к 240 с против 8 из 96 у активных (без фикса — 0). **Принято**, осталась изоляция влияния на тесты.
- «Кривая роста»: лаг ~40 с, экспонента 40–100 с, пик ~197 клеток к 160 с, спад; лимитируют азот и кислород.

Решения по открытым пунктам (промпт `docs/prompts/12-phase-12-decisions-2.md`):
1. Доза–эффект на бактериях: три артефакта протокола (насыщение контроля, точечная доза, буфер энергии) → равномерная доза, внесение в момент 0 или задержка на поколение, удельная скорость роста в экспоненциальной фазе; пороги прежние. Если кажущийся IC50 всё равно уходит дальше — остановиться и показать эффект инокулята.
2. Персистеры — на новом бактериальном пресете, смешанный пресет Phase 11 не меняется.
3. Медь и слизь — 12 повторов с утверждениями ≥ 11/12, ≥ 9/12 и средним (строже прежнего); проверить странные средние 0,228 против 0,022.
4. **Глюкоза — ошибка реализации Phase 11** (проверено мной в коде): скорость поглощения зависит от концентрации трижды (линейно, по Моно с K = 0,02 и ещё `uptakeFactor` с полунасыщением ≈ 0,2 в `organisms.ts:464`), из-за чего A011 не выполняется. Исправить путь глюкозы отдельным коммитом; проверять «глюкоза лучше DOC» там, где лимитирует углерод. У DOC та же тройная зависимость (~c³ при малой концентрации) — описать как находку, исправление в Phase 13.

Общее правило: определения 36 существующих пресетов не меняются; свойства на бактериях проверяются на новых пресетах Phase 12.

## 2026-12-04 · Phase 12: решения по конфликтам с тестами Phase 11

Агент остановился, как требует правило. После перевода часов роста (`GROWTH_CLOCK = 8`; диагноз агента: масса на единицу энергии занижена примерно в 8 раз относительно суток модели в 48 с) и введения домена получилось 14 падений: 9 ожидаемых сдвигов литералов и хешей и 5 конфликтов поведения.

Решения (промпт `docs/prompts/11-phase-12-decisions.md`):
- **Домен.** Прокси «чувствительность к антибиотику от признака `photo`» (A017 в варианте агента) отклонён. Фотосинтез есть и у прокариот (цианобактерии), а `photo` мутирует и передаётся горизонтально: бактерия, получившая photo-аллель, стала бы устойчивой к антибиотику. Вместо этого явный признак `domain` (прокариот или эукариот): задаётся пресетом, наследуется только вертикально, не мутирует и не переносится. Старый тест доза–эффект и проверку аудита разрешено перенести с водорослей на прокариотический пресет с теми же утверждениями той же строгости; рядом новый тест на нечувствительность водорослей.
- **Часы роста.** Подбирать `GROWTH_CLOCK` под прохождение тестов запрещено: значение выводится из диагностики. По каждому из трёх падающих тестов Phase 11 (антибиотик, медь и слизь, глюкоза против DOC) — сначала диагноз. Правка старого теста допустима только как смена протокола измерения при том же научном утверждении и той же строгости, когда диагноз показывает, что старый протокол меряет не то (например, насыщение контроля в окне опыта). Если утверждение в исправленной модели не выполняется — это научная находка, её не прячут.
- **Персистеры (A016).** Влияние фикса изолировать отдельным прогоном.

## 2026-12-04 · Phase 12: подготовлен промпт

- `docs/prompts/10-phase-12-growth-calibration.md`. Часть 0 — диагностика без изменения модели (13 пресетов × 3 уровня питания × 5 seed; песочница на 5 seed по 3000 шагов; развёртка P; энергетика персистеров). Часть 1 — минимальные исправления причин SCI-1…SCI-5. Часть 2 — первый осознанный сдвиг отпечатка и golden отдельным коммитом. Новые тесты, пресет «Кривая роста», допущения A015+.
- Обоснование порядка: пока клетки в лабораторном окне не делятся (гетеротрофы) или делятся только в конце (водоросли), новые вещества и эксперименты меряют не то. Гены резистентности, акцепторы и калибровка в µМ переносятся в Phase 13.

## 2026-12-04 · Phase 11: новые вещества — принята и слита (PR #10, `37e62a4`)

Агент: коммиты `4e4da64` (вещества, «ленивые» поля), `82f53f1` (новые проверки аудита, вердикт `df1c396b` → `0694e5b4`, отдельным коммитом), `9957474` (кнопки полей), `38b33dc`, `f472827` (отчёт, документы). Отчёт: `docs/reports/phase-11-report.md`.

Независимая проверка:
- npm ci, typecheck и lint чистые; test:sim 252/252; test:platform 252/252; аудит exit 0; check:baselines OK (`d82280fe`, `0694e5b4`); build OK; CI зелёный.
- Golden, persistence-тест и `perf/baselines.ts` не менялись; `validate/baselines.ts` менялся только в коммите аудита.
- Прежний тест `substances.test.ts` расширен, а не ослаблен: «ленивые» вещества исключены из сравнения с полями конструктора и перечислены в списке пипетки, новые пресеты закреплены в `phase11.test.ts`.
- **Длинные прогоны на коде до (`87f06c3`) и после фазы дают одинаковые хеши capture** (seed 3: 2100 шагов, 99: 1500, 11 с сушкой и доливом: 1200, 5 с посевами, токсином и пипеткой фосфата: 1000). **Хеши всех 23 старых пресетов совпадают.**
- Мои сценарии с тремя веществами (медь, антибиотик, глюкоза, посевы, сушка и долив, seed 7 и 21, 1400 шагов): продолжение после сохранения посреди опыта побитово равно непрерывному; относительная невязка книг меди и препарата около 5·10⁻¹⁵, углерода около 10⁻¹⁴.

Научные замечания (вынесены в 01-status-report как SCI-1…SCI-5 и в Phase 12):
- гетеротрофные пресеты не делятся в окне опыта и умирают от возраста — эффект глюкозы виден только в энергии клетки;
- водоросли делятся только после ~45 с — кривая доза–эффект снята на крутом участке последних 25 с, по одному seed (IC50 0,041 против модельных 0,05);
- антибиотик бьёт и водоросли (A012), а доза–эффект снята именно на водорослях;
- персистеры при долгой дозе выживают не лучше активных (9/16 против 10/16) — противоречит их определяющему свойству;
- в 3D срез поля меди выглядит пиксельными квадратами сетки 16×16 (у «ленивых» полей, видимо, нет интерполяции, как у базовых) — в бэклог V2.1.

## 2026-12-03 · Документы проекта в репозитории

- PR #8 (`96d5ff1`): `docs/00-INDEX.md` … `docs/08-changelog.md` и `docs/prompts/01…09` добавлены в репозиторий (раньше были только в проекте Claude «Капелька»). Ссылки из README, AGENTS.md и `scripts/check-baselines.mjs` больше не битые. LOW-3 закрыт.
- Дальше документы ведутся синхронно в двух местах: в `docs/` репозитория (агенты видят их сами) и в проекте Claude.
- Владелец попросил всегда удалять ненужное: локальные ветки, временные каталоги и stash в рабочей среде удалены. Ветки этапов на GitHub удалить не удалось: прокси сессии запрещает удаление веток (и через GitHub API, и через `git push --delete`). Владелец удаляет их сам или включает в настройках репозитория «Automatically delete head branches».

## 2026-12-03 · Слияние PR #1–#7 в main

- С разрешения владельца слил по порядку обычными merge-коммитами, чтобы сохранить историю цепочки: #1 `14d60aa`, #2 `d4a6157`, #3 `3d6e452`, #4 `fe0974b`, #5 `11694e0`, #6 `6dc3cc3`, #7 `09c1e90`. #4–#7 перед слиянием перенаправлены с ветки-предшественника на main. Конфликтов не было.
- Проверка main: дерево побитово совпадает с веткой A1 (`git diff f64cbd1 origin/main` пуст); npm ci, typecheck и lint чистые; test:sim 217/217; test:platform 252/252; аудит exit 0; check:baselines OK; build OK; CI на main зелёный; деплой Vercel успешен.
- Ветки этапов (`ccr-19d56557-77oij9`, `stage-*`) не удалялись.
- Промпт 9 обновлён: начинать от main.

## 2026-12-03 · Этап A2 / Phase 11: подготовлен промпт

- `prompts/09-stage-a2-phase11-substances.md` — первая научная фаза после рефакторинга: глюкоза (легкоусвояемый C через существующую ассимиляцию), антибиотик (бактериостатик по Хиллу, толерантность у персистеров и спящих, распад первого порядка, без генов резистентности), медь Cu²⁺ (через существующую машину АФК и ремонта, защита антиоксидантами и EPS, точная книга по пулам).
- Главный принцип — «ленивые» вещества: поле создаётся при первом внесении, поэтому миры без новых веществ побитово прежние (отпечаток, golden, хеши 23 пресетов). Новые проверки аудита сдвигают VERDICT отдельным коммитом; сдвиг отпечатка запрещён.
- Выбор веществ сделан мной как разумный стартовый набор; владелец может заменить.
- Статус: ждёт выполнения.

## 2026-12-03 · Этап A1: реестр веществ и пипетка — принят

Ветка `stage-a1-substances`, PR #7 (основан на #6). Коммиты: `fe64562` (реестр и ядро пипетки), `33ea355` (`ADD_SUBSTANCE`, пара пресетов «Импульс фосфата», A010), `b8e7cbd` (инструмент «Пипетка» в 2D и 3D, новые виды полей NH₄⁺, NO₃⁻, PO₄³⁻, соли), `f64cbd1` (тесты, фикстура хешей пресетов, отчёт).

Сделано:
- Реестр 11 диффундирующих полей с диффузией, референсом, элементами C/N/P, летучестью, типом, палитрой и допущениями; pH остаётся производной величиной. Метаданные читают химия, `fieldRaster/fieldVolume`, 2D `fieldColor`, 3D `FIELD_META`, лаборатория и UI.
- Пипетка `World.addSubstance`: усечённое гауссово ядро σ = 1 ячейка, без ГСЧ; доза не больше 0,05 средней × объём; уровни +0,005 / +0,015 / +0,04; вход учитывается в книгах C/N/P/O₂, соли идут в `world.salt` (в книги не входят, как и раньше).
- Пресет «Импульс фосфата» (5 повторов): биомасса фототрофов 14 666 ± 6 642 пг в контроле против 66 373 ± 13 495 пг с импульсом (×4,5). Стартовый P = 0,005 подобран, потому что при P = 0,03 и коротком прогоне рост не идёт вовсе.

Независимая проверка:
- npm ci, typecheck и lint чистые; test:sim 217/217; test:platform 252/252; аудит exit 0; check:baselines OK; CI зелёный; golden, persistence-тест и оба baselines не менялись.
- **Хеши всех 21 старого пресета я пересчитал на коде до A1 (`0ddfa33`) и после — совпадают между собой и с фикстурой.** Фикстура добавлена только в последнем коммите, поэтому «снято до правок» подтверждено независимо, а не по истории.
- **Бухгалтерия пипетки точная:** за 900 шагов с девятью внесениями фосфата, DOC и аммония относительная невязка C/N/P около 10⁻¹⁴ — та же, что без пипетки. Вход в книге равен внесённому до последнего знака; `rng.state` не меняется.

Замечания (в бэклог):
- Допуск аудита в тесте пипетки 5·10⁻³, а реальная невязка около 10⁻¹⁴ — допуск стоит ужесточить до ~10⁻⁹.
- В режиме «Объём» опорная концентрация фосфата (0,30 при шкале 0–0,6) окрашивает весь купол, и локальное пятно импульса почти не видно. Нужен режим «отклонение от среднего» (вместе с контрастом из V2.1).
- 2D-карта поля по-прежнему масштабируется по min/max кадра и без легенды.
- Короткий рост водорослей при P = 0,03 не идёт — возможно, стоит посмотреть в научной части вместе с вопросом о гибели популяции (seed 3).

## 2026-12-03 · Этап A1: подготовлен промпт

- `prompts/08-stage-a1-substances.md`: единый реестр существующих 12 веществ (`src/sim/chemistry/substances.ts`) с метаданными для химии, 2D, 3D и лаборатории — числа без изменений. Пипетка `World.addSubstance` для существующих веществ с учётом во внешних входах `MatterBooks`; вмешательство `ADD_SUBSTANCE`; пресет «Импульс фосфата»; допущение A010.
- Инварианты: отпечаток, вердикт, golden, persistence, хеши старых лабораторных пресетов.
- Новые вещества с новой химией — этап A2 (научная Phase 11).
- Статус: ждёт выполнения.

## 2026-12-03 · Этап 1b: завершение разделения world.ts — принят

Ветка `stage-1b-world-split`, PR #6 (основан на #5). Коммиты: `842969a` hgt, `bf4794b` reproduction, `93ba8ac` interactions, `d254549` organisms (think/metabolize), `9c0da7a` water, `71a2928` microbes, `8fe8c3f` chemistry-step, `91eca6a` shared (874 строки констант, типов, PRESETS, чистых хелперов), `f633c5c`, `0ddfa33` отчёт.

Результат: `world.ts` 4 485 → 2 147 строк; 42 функции перенесены, по токенам 0 отличий от оригинала (кроме `this` → `w` и переименования локальной `w` → `span` в `tickChemistry`). Циклические импорты значений: 5 → 1 (остался `climate ↔ particles`); модули берут значения только из `shared.ts`, `world.ts` реэкспортирует его, внешние импорты не менялись. Вернуть `private` не удалось ни одному из 133 `@internal` членов: все используются модулями.

Независимая проверка:
- npm ci, typecheck и lint чистые; test:sim 198/198; test:platform 252/252; аудит exit 0; check:baselines OK; build OK; CI зелёный.
- `git diff 810e372` пуст для golden, persistence-теста, обоих baselines, `src/view3d` и `render.ts`.
- **Межверсионное сравнение длинных прогонов: код до 1b (`810e372`) и после дают одинаковые хеши capture**: seed 3 (2100 шагов), 99 (1500), 11 с сушкой и доливом (1200), 7 в лаборатории (900), 5 с посевами, токсином и кормом (1000).
- Мои 6 сценариев точного продолжения после сохранения по-прежнему побитово равны.

Бэклог 1c (из отчёта, по желанию, не срочно): узкие интерфейсы состояния вместо `w: World`; `light.ts` для разрыва `climate ↔ particles`; хелперы организма (`stick`, `chemotaxis`, `shedEps`, `makeOrg`, `contain`, `inherit`, `paintPhenotype`) — в `organisms.ts`; переименовать три локальные `w`, затеняющие мир в `think`.

## 2026-12-03 · Этап 1b: подготовлен промпт

- `prompts/07-stage-1b-world-split.md` (выполнен, см. выше): перенос hgt, reproduction, interactions, organisms (think/metabolize), water/microbes/chemistry-step; `world/shared.ts`, чтобы убрать циклический импорт; возврат `private`. Инварианты: отпечаток, вердикт, все golden-хеши, `persistence.test.ts`.
- Статус: ждёт выполнения.

## 2026-12-03 · Этап R: точное продолжение после сохранения — принят (HIGH-3 закрыт)

Ветка `stage-r-exact-resume`, PR #5 (основан на #4). Коммиты: `1a707f7` (диагностика: `src/sim/testing/state-diff.ts`, `scripts/diag-persistence.ts`; фикстура старого сейва `src/sim/fixtures/save-v4-seed7-200.json`), `b13c464` (исправление в `world/persistence.ts`, `scripts/ablate-persistence.ts`), `92e85cc` (тесты), `9f18267`, `810e372` (AGENTS.md, отчёт).

Суть исправления:
- `revive()` теперь читает `dormant`, `hostX/hostY`, `radius/biomass`; hue внутри [0, 360) хранится как есть.
- Новый блок `exact` в **конце** `capture()` (версия формата остаётся 4): посылки генов в полёте, токсины и облака, пили и вспышки, сетка затенения `shade`, гистерезис цветения, аккумуляторы и часы (около 40 полей), водный баланс, книги вещества, точная геометрия, часы фагов.
- `relinkAliases` восстанавливает общие ссылки донор/исходник ↔ живая клетка по равенству значений.
- Кэши, которые `step()` пересобирает сам, не сохраняются (пространственные индексы, пулы корма, счётчики, `meter`, `history`).
- Сейв seed 7 после 600 шагов: 430 694 → 451 156 байт (+4,75 %).

Независимая проверка:
- npm ci, typecheck и lint чистые; test:sim 198/198; test:platform 252/252; аудит exit 0; check:baselines OK; CI зелёный.
- `world.ts`, `foundation.test.ts` и `src/view3d` не менялись (`git diff` пуст).
- В golden прежние capture- и continuous-хеши закреплены как `legacyCapture`/`legacyContinuous` и проверяются на capture без `exact`; snapshot-хеши те же. Значит, траектория непрерывного прогона не изменилась, изменился только формат.
- **Свои сценарии вне тестов агента — все побитово равны**: seed 3 (1500 + 600 шагов), seed 99 (300 + 1200), seed 2024 (2400 + 300), seed 11 с сушкой и доливом посреди, seed 5 с посевами, токсином, перемешиванием и кормом, seed 8 с двойным round-trip.

Остаётся (из отчёта): `history` графиков после загрузки начинается заново (только интерфейс); `relinkAliases` определяет общую ссылку по равенству значений (влияет только на JSON); полного формального доказательства, что сохраняется всё, нет — `persistence.test.ts` будет ловить новые потери.

Наблюдение для бэклога: в сценарии seed 3 к шагу 2100 осталось 2 организма. Стоит проверить в научной части, нормальна ли такая гибель популяции без вмешательств (вероятно, погода или истощение).

## 2026-12-03 · Этап V2: зрелищность — принят

Ветка `stage-v2-visuals`, PR #4 (основан на #3). Коммиты: `2163004` (оболочка-линза, каустики, объём, bloom/DoF, жгутики, трассеры, режимы микроскопа, снимок/клип, бенчмарк, UI), `c707580` (видимость трассеров, кольцо и мениск, шторка на телефоне, тесты v2), `96005c8` (исправление бенчмарка, отчёт), `f22b283` (ссылка на превью).

Сделано: A1 масштаб показа клеток ×1–×4 (по умолчанию ×2, подписано); A2 шкалы полей с легендой, единицами и изолиниями; A3 LOD геометрии (36/8 сегментов) и тонкое кольцо; A4 сворачиваемая панель и нижняя шторка (на 390×844 видно 61 % сцены); A5 согласованные кнопки вида. B1–B8 по уровням качества: линза и каустики от «Среднего», объём, bloom и DoF только на «Высоком», жгутики от «Среднего», трассеры, режимы микроскопа и съёмка на всех уровнях. C — бенчмарк `?bench=1`: отдельная страница и отдельный мир (seed 20240607, ~300 клеток), сохранение пользователя не трогает.

Независимая проверка:
- npm ci, typecheck и lint чистые; test:sim 186/186; test:platform 252/252; аудит exit 0; check:baselines OK; golden не менялся; build OK; CI и Vercel preview зелёные.
- В `src/sim` +20 строк в `world/views.ts`: `flowAtMany` и `lightLevelAt`. Я проверил, что `World.flowAt` и `climate.lightAt` только читают поля и не трогают ГСЧ.
- Бенчмарк вызывает `step()` только у своего мира на отдельной странице `?bench=1`; кнопка «Тест FPS» — это ссылка, а не запуск внутри приложения. `step()` заново привязывает ГСЧ (`bindSimRng`), так что основной мир не затрагивается.
- Бандл: основной +1,6 КБ gz к V1; 3D-чанк 156 КБ gz; эффекты в мелких ленивых чанках (post 5,8, lens 1,9, volume 2,0 КБ gz).

Ревью картинки (бэклог V2.1):
- Объём O₂ выглядит однородной голубой заливкой: кислород почти везде 0,70–0,72, а шкала фиксирована 0,3–1,0. Нужен переключатель «контраст по текущему диапазону».
- Дальние клетки с 8 сегментами на телефоне видны как восьмиугольники; поднять до 12–16.
- Выбранная клетка в крупном плане выглядит плоской заливкой без объёма.
- Клетки по-прежнему почти все у дна: это поведение модели, а не ошибка вида.

FPS по-прежнему только в SwiftShader (300 клеток: 4,1 / 2,7 / 2,4 к/с — только для сравнения уровней между собой). Реальный замер — владельцу на телефоне через `?bench=1`.

## 2026-12-03 · Этап V2: подготовлен промпт

- `prompts/06-stage-v2-visuals.md`. Часть A — исправления по ревью V1. Часть B — оптика капли, каустики, объёмные поля (raymarching по 16×16×4), свечение, глубина резкости, жгутики, трассеры течений, режимы микроскопа, снимок и клип. Часть C — встроенный бенчмарк `?bench=1` для замера на телефоне.
- Статус: ждёт выполнения.

## 2026-12-03 · Этап V1: трёхмерный вид — принят

Ветка `stage-v1-3d-view`, PR #3 (основан на #2). Чистый three.js 0.187 без R3F, код в `src/view3d/` (scene, camera, droplet, organisms, particles, fields, volume, picking, quality, data, interp, noise, units, support), ленивый чанк `scene-*.js`.

| Коммит | Изменение |
|---|---|
| `bfb46d6` | three.js 0.187.0 + @types/three |
| `9c6066a` | Слой данных (координаты, интерполяция поз, `fieldVolume`, выбор, качество) + тест «только чтение» |
| `4b7716d` | Сцена: капля, инстансы клеток, частицы, срез поля, орбита, уровни качества |
| `94ccfa5` | Переключатель 2D/3D (ленивая загрузка, запоминание), панель 3D |
| `0543ea3`, `bae8884` | Тени PCF, дистанция слежения, отчёт и скриншоты |

Независимая проверка:
- npm ci, typecheck и lint чистые; test:sim 172/172; test:platform 252/252; аудит exit 0; check:baselines OK; golden-файл не менялся; build OK.
- В `src/sim` только новая функция `fieldVolume` в `world/views.ts` (+59 строк).
- Поиск по `src/view3d`: нет `world.step`, `simRandom/simGauss`, `world.rng`, `Math.random`, присваиваний полям мира. Тест `readonly.test.ts`: 300 шагов с подготовкой 3D-данных и без неё дают одинаковые capture, snapshot и rng.
- Отклонение от буквы промпта, принято: в 3D сцена сама двигает мир через `advancePond` и `noteFrame`, ровно как 2D-`render.ts`. Часы и квант те же, науку это не меняет.
- Бандл: основной +2,3 КБ gz, 3D-чанк 608 КБ (153 КБ gz) грузится только в 3D. CI на PR #3 зелёный, Vercel preview есть.

Ревью по скриншотам (вошло в часть A промпта V2): клетки мелкие и почти все у дна, капля выглядит пустой; срез поля O₂ почти не виден; в крупном плане клетка — восьмиугольник, кольцо выбора огромное; карточка клетки и верхняя панель закрывают сцену; подсветка кнопок вида неоднозначна.

Ограничения V1 (из отчёта): у частиц в модели нет `z`, их высота только визуальная; пили и поле «ток» в 3D не показаны; FPS снят только в SwiftShader (телефон 390×844: 29/17/14 к/с на низком/среднем/высоком при 48 клетках), реальные GPU и 300 клеток не проверены.

## 2026-12-03 · Решение: трёхмерный и зрелищный вид (этапы V1–V3)

- Владелец хочет трёхмерную и более зрелищную симуляцию. Проверено: модель уже 3D (`z` в мкм у организмов, сетка 16×16×4, геометрия сферического сегмента), не хватает только изображения (`render.ts`: Canvas 2D, вид сверху, читает `World` напрямую; `snapshot()` содержит статистику, а поля отдаются средним по столбцу).
- План: V1 — 3D-вид на three.js без изменения науки (промпт `prompts/05-stage-v1-3d-view.md`); V2 — оптика капли, объёмные поля, свечение, анимация; V3 — по решению, научная фаза с большим числом слоёв по высоте.
- Статус на 16:52: ветки этапа R на GitHub ещё нет; PR #1 и #2 не слиты.

## 2026-12-03 · Этап R: подготовлен промпт

- Промпт `prompts/04-stage-r-exact-resume.md`: найти всё состояние, которое не попадает в `capture()` или теряется в `revive()`, исправить только в `persistence.ts`, доказать, что траектория непрерывного прогона не изменилась; в golden заменить закреплённые restored-хеши на `restored === continuous`; новый `persistence.test.ts` (продолжение, спящие и прикреплённые клетки, контрольные точки лаборатории, двойной round-trip, старый формат).
- Явное исключение из правила 3 AGENTS.md: restored-хеши и формат capture; snapshot, continuous-траектория, отпечаток и вердикт неподвижны.
- Статус: ждёт выполнения. Этап 1b после R.

## 2026-12-03 · Этап 1a: golden-тесты и первые выносы из world.ts — принят

Ветка `stage-1a-world-split`, PR #2 (основан на ветке PR #1).

| Коммит | Изменение |
|---|---|
| `2d14112` | `src/sim/world-golden.test.ts`: 5 сценариев (песочница seed 1/7/42, лаборатория seed 7, песочница seed 7 с вмешательствами), 600 шагов dt 1/30, хеши capture, snapshot (без `pace`), continuous (700 шагов), restored (round-trip + 100) |
| `5c4aa39` | `world/views.ts` (447 строк): snapshot и все *View, растры, numerics, conservation |
| `66ddecd` | `world/persistence.ts` (368): capture, persist, restore, applyCapture, revive |
| `8ab40f9` | `world/climate.ts` (235): климат, погода, свет, константы сезонов и погоды |
| `0063f84` | `world/particles.ts` (329): частицы, планктон, споры, индекс корма |
| `4d57d15` | Уборка: прямые вызовы между модулями, 5 членов снова `private` |
| `acbed6c` | AGENTS.md: 156 тестов, правило golden master |

Независимая проверка:
- npm ci, typecheck и lint чистые; test:sim 156/156 (~17 с); test:platform 252/252; аудит exit 0; check:baselines OK.
- Golden-файл не менялся после шага 0 (`git diff 2d14112 HEAD` пуст).
- **Тот же golden-тест проходит на исходном коде (`25bbf76`)**, то есть перенос нейтрален не только по самопроверке агента.
- `world.ts` 5 582 → 4 485 строк. 82 члена `World` помечены `@internal world module`; некоторые константы и хелперы экспортированы из `world.ts`; между модулями и `world.ts` есть циклический импорт, только по функциям.

**Находка (HIGH-3): сохранение не даёт точного продолжения.** Агент заметил, что restored ≠ continuous во всех сценариях; я разобрал причины на исходном коде:
- `revive()` жёстко ставит `dormant: false`, `hostX: 0`, `hostY: 0`, хотя `capture()` их пишет: спящие клетки просыпаются, у прикреплённых теряется позиция хозяина;
- нормализация hue меняет последний бит значения;
- после исправления этих двух причин расхождение остаётся **уже на 1-м шаге** (координаты, ГСЧ, химия), значит, есть ещё не сохраняемое состояние;
- не причины: знак `rngState` (одно число по модулю 2^32), лишние поля в `spores[].origin` (при загрузке берутся только гены);
- тест `foundation.test.ts:144` «continues identically after save and load» этого не ловит: он сравнивает два восстановленных мира между собой, а не с исходным;
- последствия: контрольные точки лаборатории (`lab/runner.ts`), возобновление воркера (`perf/session.ts`) и сохранение в браузере дают другую траекторию, чем непрерывный прогон.

## 2026-12-03 · Этап 1a: подготовлен промпт

- Промпт `prompts/03-stage-1a-world-split.md`. Шаг 0: golden-тесты `src/sim/world-golden.test.ts` (песочница seed 1/7/42, лаборатория seed 7, сценарий с вмешательствами, проверка сохранения и загрузки). Шаги 1–4: вынос `views`, `persistence`, `climate`, `particles` в `src/sim/world/`. Шаг 5: обновление AGENTS.md.
- Причина golden-тестов: отпечаток покрывает только 8 шагов лаборатории; погода, споры, перенос генов, фаги и сохранение в нём почти не участвуют.
- Статус: выполнен (см. запись выше). 11:26 — по словам агента, шаги 1 (`views.ts`) и 2 (`persistence.ts`) закоммичены, проверки зелёные; идёт шаг 3 (`climate.ts`). Перенос делается скриптом, который вырезает методы и оставляет в `World` делегацию. Сессия агента сжимает контекст около 400k токенов. Отчёт ещё не получен и не проверен.

## 2026-12-03 · Этап 0b: доводка инфраструктуры — принят

Ветка `ccr-19d56557-77oij9`, PR #1. Проверено независимо: всё совпадает с отчётом агента.

| Коммит | Изменение |
|---|---|
| `406717a` | CI запускается на push в любую ветку и на pull_request |
| `e7bdd07` | `scripts/check-baselines.mjs` + `npm run check:baselines`: проверка литералов `d82280fe` и `df1c396b`; ненадёжный шаг CI с `--test-name-pattern` удалён (несуществующий шаблон давал зелёный результат) |
| `fd7c1dd` | AGENTS.md: правила разделены на научные и не-научные задачи; раздел «Grok platform only» в конце; `brand-check.test.mjs` (тест 28) ищет контракт в этом разделе |
| `4e0c042` | Тесты PWA изолированы от настоящего `src/lib/og/site.json` (пустой временный `cwd`); код приложения не менялся |
| `ca0c565` | Job `platform` в CI стал блокирующим |
| `c7132df`, `25bbf76` | Отчёты в `docs/reports/stage-0-report.md` и `stage-0b-report.md` |

Проверка: npm ci, typecheck и lint чистые; test:sim 151/151; test:platform 252/252; аудит exit 0; check:baselines OK; в `src/sim` изменён только `phase10.test.ts` (+7 строк); CI на PR: sim и platform success.

Остаточный риск: если в одном коммите изменить и константу в `baselines.ts`, и `check-baselines.mjs`, CI это пропустит, поэтому такой сдвиг ловится только на ревью. Возможное усиление: CODEOWNERS на эти файлы.

Не сделано: документы проекта не попали в `docs/` (агенту не передались вложения).

## 2026-12-03 · Этап 0: починка обвязки — принят

| Коммит | Изменение |
|---|---|
| `509bdd4` | `package-lock.json` синхронизирован, `npm ci` проходит |
| `af8c15f` | Тесты разделены: `test:sim` (10 научных файлов), `test:platform` (скрипты и `src/lib`); `test` = `scripts/run-all-tests.mjs`, оба набора всегда выполняются |
| `ef78cb9` | 2 ошибки типов в `phase10.test.ts`: добавлены нейтральные поля входа (`nitrogenReserve: 0`, `phosphorusReserve: 0`, `persister/velocity/seeking/producingToxin/quorum`). Результаты проверяемых полей идентичны |
| `a77a612` | Линтер: комментарий в пустом `catch` (`client.server.ts:281`), удалена лишняя директива eslint |
| `25ebd4b` | `.github/workflows/ci.yml`: job `sim` и `platform` |
| `905cd6e`, `925dde1` | AGENTS.md заполнен; README: фаза 10.4, команды тестов, правило отпечатка |

Закрыты проблемы из 01-status-report: HIGH-1, HIGH-2, MEDIUM-1, LOW-1, частично LOW-2 (тесты платформы зелёные, сам слой не удалён) и MEDIUM-3 (README).

Наблюдения агента без правок (вынесены в бэклог, см. 07-roadmap):
- тесты вызывали `planPhysiology` с `undefined` в числовых полях; `clamp01(NaN) = 0` молча превращает ошибку данных в «нет ремонта»;
- `phase10.test.ts:426` смешивает проверку отпечатка с таймингом (`stepMs < STEP_BASELINE_MS * 2.5`), что может давать случайные падения на медленном CI;
- `performance.now()` используется в `render.ts`, `perf/profile.ts`, `lab/runner.ts`, `validate/checks.ts`; нужно подтвердить, что состояние модели от времени не зависит.

## 2026-12-03 · Анализ проекта

- Склонирован `Okean0807/kaplya` (`ac3ad3c`). Написаны документы 00–07 и промпт 1 (этап 0).
- Исходное состояние: научные тесты 151/151, аудит без ошибок; `npm ci` и `npm test` падали, typecheck давал 2 ошибки, lint — 1.
