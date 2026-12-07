# Отчёт Phase 14 — UX/UI-редизайн, управление камерой 2D/3D и режим «Микроскоп»

**Ветка:** `phase-14-ux-microscope` (от `phase-13-lifecycle-kinetics` `84a0b12`)  
**Классификация по `AGENTS.md` / `docs/05-dev-rules.md` (п. 9a):** строго **не-научная задача** (`UI / UX / Визуализация / Камера / Инспектор`).  
**Базовые линии (неизменны):** `SCIENCE_FINGERPRINT = "7dd09c49"`, `VERDICT_BASELINE = "0694e5b4"`.

---

## Шаг 1 — Чистый слой `src/ui/*`, декомпозиция HUD и ящиков, «Хроника» и настройки размера капли

**Коммит кода:** `764add4`

### 1. Реализованные изменения

1. **DOM-независимый слой `src/ui/` (запускается напрямую в Node 22 `--experimental-strip-types`):**
   - `src/ui/camera-math.ts` — константы диапазонов 2D/3D-камеры (`1×..18×`, `minDistance = 0.16`), плавное экспоненциальное демпфирование (`damp`), ограничения панорамирования (`panLimit2D`, `clampFocus2D`), масштаб `мкм/пкс` для 2D и 3D, вычисление увеличения (`magnification3D`) и подписи (`formatZoomLabel`).
   - `src/ui/scale-bar.ts` — расчёт масштабной линейки `1-2-5 × 10^k` (`niceScaleBar`) и форматирование `мкм`/`мм` (`formatUm`).
   - `src/ui/events.ts` — чистый read-only адаптер `readWorldEventFeed` / `buildEventFeed`: объединяет `world.events` (хроника) и `world.journal` (структурированный журнал с временными метками `день, с`), группирует последовательные повторяющиеся записи журнала (`≤ 4` с) и поддерживает фильтрацию по категориям (`Все / Биология / Гены и виды / Среда / Опыт и пипетка`).
   - `src/ui/droplet-presets.ts` — физический расчёт геометрии капли в микролитрах через `droplet.ts` (`dropletVolumeBoundsUl`, логарифмический слайдер `sliderToVolumeUl` / `volumeUlToSlider`, быстрые пресеты `DROPLET_SIZE_PRESETS`, `describeDropletGeometry`, `nearestDropletPresetId`).
   - `src/ui/phase14.test.ts` — модульные тесты всех 4 модулей + проверка неизменности мира (`readWorldEventFeed` на каждом шаге из 120 оставляет `capture()`, `snapshot()` и `rng.state` побитово одинаковыми). Зарегистрирован в `package.json` внутри `test:platform` (не в `test:sim`).

2. **Декомпозиция интерфейса (`src/components/`):**
   - `src/components/hud/types.ts` — вынесены типы инструментов, ящиков (`DrawerId`), вкладок среды (`EnvTab`), пресеты штаммов, сгруппированные слои полей (`FIELD_GROUPS`) и текстовые форматтеры.
   - `src/components/hud/top-hud.tsx` (`TopHud`) — компактная верхняя шапка с кнопкой сворачивания/разворачивания **и в 2D, и в 3D**, краткой строкой статуса (включая объём в `мкл`) и кликабельным тикером событий.
   - `src/components/hud/event-feed.tsx` (`EventTicker`, `EventFeedDrawer`) — вынесена «Хроника и журнал» с переключателем источников, фильтрами категорий и временем модели.
   - `src/components/drawers/droplet-size-panel.tsx` (`DropletSizePanel`) — выделенная панель размера капли с метриками (`объём мкл`, `диаметр пятна мкм/мм`, `высота мкм`, `угол / площадь`), 5 быстрыми пресетами, логарифмическим ползунком и явным выбором режима `conserve` (`Сохранить массу веществ` vs `Сохранить концентрации`) через `world.adoptVolume(scale, conserve)`.
   - `src/components/drawers/environment-drawer.tsx` (`EnvironmentDrawer`) — 4 структурированные вкладки («Условия», «Капля», «Поля и сводка», «Опыт» с `LabPanel`).
   - `src/components/hud/tool-dock.tsx` (`ToolDock`) — контекстная суб-панель инструмента и нижний док с политикой одного открытого ящика (`activeDrawer`).
   - `src/components/droplet-app.tsx` — оркестратор с единым `activeDrawer`, троттлингом обновления UI (250 мс + при действиях пользователя), без дублирующей хроники в панели «Виды».

### 2. Проверка read-only контракта к `src/sim/`

- `git diff --name-only 84a0b12..HEAD -- src/sim/` → **0 файлов** (`src/sim/` не изменялся, `World.snapshot()` не тронут).
- Статический поиск `simRandom` и `ensureLazy` в `src/ui/` и `src/components/` → **0 совпадений**.
- Проверка запрещённых формулировок (`docs/05-dev-rules.md`, п. 3 / `falseClaim`) в `src/ui/` и `src/components/` → **0 совпадений**.

### 3. Результаты проверок (после коммита кода `764add4`)

| Проверка | Результат | Примечание |
|---|---|---|
| `npm run check:baselines` | **OK** | `SCIENCE_FINGERPRINT = "7dd09c49"`, `VERDICT_BASELINE = "0694e5b4"` |
| `npm run scientific-audit` | **PASS (exit 0)** | Вердикт `0694e5b4` (`0` ошибок) |
| `node --experimental-strip-types --test src/ui/phase14.test.ts` | **7/7 PASS** | Включая 120-шаговую проверку read-only `readWorldEventFeed` |
| Фазы 1–7, 9 (`foundation`, `phase2..7`, `phase9`) | **123/123 PASS** | Офлайн Node 22 |
| `phase8`, `world-golden`, `readonly`, `view3d`, `persistence`, `substances` | **59/59 PASS** | `world-golden` `5/5`, `restored === continuous` `5/5` |
| `phase11`, `phase12`, `phase13` | **58/58 PASS** | Все 57 пресетов инвариантны |
| `src/sim/physiology/phase10.test.ts` | **21/22** | Проверка отпечатка `7dd09c49` (строка 426) — **PASS**; таймерная проверка на строке 427 (`stepMs < 20.0 ms`) на холодном JIT контейнера дала `20.34 ms` / `26.53 ms` (известный пункт бэклога `docs/07-roadmap.md:113`; `src/sim/` не менялся) |
| Офлайн-часть `test:platform` (`scripts/*.test.mjs`, `readiness-schedule`, `sign-in-gate`, `phase14.test.ts`) | **210/210 PASS** | Без npm-зависимостей |
| Проверки, требующие `node_modules` (`npm ci`, `typecheck`, `lint`, `v2.test.ts`, `gate-identity.test.ts`, `app-data.test.ts`, `build`) | **ожидают CI** | На VM нет доступа к `registry.npmjs.org` (`EAI_AGAIN`) |

### Наблюдение в `src/sim/` (без правки по правилу `AGENTS.md`)

- В `src/sim/world.ts:618` метод `World.sow()` при вызове до первого `World.step()` (например, в тестах с двумя мирами) обращается к глобальному `simRandom()` через `inoculate`/`makeOrg`/`burst` без вызова `bindSimRng(this.rng)`, поэтому конструктор второго `World` перепривязывает глобальный `simRng` до завершения `sow()` у первого. При инициализации каждого `World` перед собственным `sow()` траектории побитово совпадают.

---

## Шаг 2 — Интуитивное управление камерой 2D и 3D, пресеты и масштабная линейка `µm`

**Коммит кода:** `4b9dd24`

### 1. Реализованные изменения

1. **Чистая математика пресетов и клавиатурного панорамирования (`src/ui/camera-math.ts`, `src/ui/phase14.test.ts`, `src/view3d/view3d.test.ts`):**
   - Добавлены `CameraPreset3D` (`"top" | "iso" | "side"`), `presetPose3D` (расчёт цели и позиции камеры на орбите, в том числе под 45° для `"iso"`) и `panDeltaFromKeys` (нормализованный диагональный вектор панорамирования в экранной системе для `WASD`/стрелок).
   - Добавлены модульные тесты на пресеты, диагональную нормализацию и совместную работу `presetPose3D`, `umPerPixel3D`, `magnification3D` и `niceScaleBar` с реальной геометрией капли (`SCENE_PER_UM`).

2. **Камера и оптика в 2D (`src/sim/render.ts`):**
   - Расширен потолок приближения `MAX_ZOOM` `5 → 18×` (`MAX_ZOOM_2D`), введено dt-независимое экспоненциальное демпфирование (`damp`) зума и фокуса, убран резкий сброс фокуса при отдалении к `1×`.
   - Панорамирование `panByScreen` / `panByScreenSmooth` и фокус на клетку (`focusOnWorld`) доступны при любом зуме `> 1.005`; добавлены визуальные хелперы для режима «Микроскоп» и контура инструмента (`setMicroscope2D`, `setReticle2D`, `setCursorPreview2D`) и вывод актуального `umPerPixel` в `getCamera()`.
   - Все изменения в `src/sim/render.ts` строго визуальны: `World`, шаги симуляции, `World.snapshot()` и `simRandom()` не затрагиваются.

3. **Камера 3D и пресеты (`src/view3d/camera.ts`, `src/view3d/scene.ts`, `src/components/view3d-bar.tsx`):**
   - В `CameraRig` (`src/view3d/camera.ts`): снижен `minDistance` до `0.16`, добавлен пресет `"iso"`, реализованы плавные анимированные переходы (`setPreset`, `home`, `focusPoint`) с поддержкой `prefers-reduced-motion` и мгновенным перехватом при вводе пользователя.
   - Добавлено модификаторное панорамирование (`setPanModifier({ space, shift })`) и экранное панорамирование (`panByScreen`): `Space + ЛКМ`, `СКМ` и `Shift + ПКМ` (в активных инструментах) позволяют перемещать сцену без переключения инструмента на «Смотреть».
   - В `src/view3d/scene.ts` добавлены двойной клик по клетке (`onDoubleClickCell` → приближение на `MICROSCOPE_DISTANCE_3D`), `focusSelected()`, передача реального `dt` в `rig.update(dt)`, а также `homeDistance`, `magnification` и `umPerPixel` в `View3DState`. В `View3DBar` добавлена кнопка «Изометрия».

4. **Единый виджет камеры и матрица жестов (`src/components/hud/camera-hud.tsx`, `top-hud.tsx`, `droplet-app.tsx`):**
   - Создан `CameraHud`: отображает динамическую масштабную линейку в `мкм`/`мм` (`niceScaleBar(umPerPixel)`), переключатель 3D-ракурсов (`Сверху / Изо / Сбоку`), реальный индикатор увеличения (`×N`) и кнопки `+` / `−` / `обзор` / `Следить` в **2D и 3D**; из `TopHud` убрано дублирование кнопок зума.
   - В `droplet-app.tsx` реализованы: короткое нажатие `Пробел` → пауза, удержание `Пробел + перетаскивание` / `ПКМ` / `СКМ` → панорамирование в любом инструменте, `WASD` / стрелки (независимо от раскладки клавиатуры через `e.code`) → плавное 60 FPS панорамирование через `requestAnimationFrame`, двойной клик по клетке → выбор и приближение, плюс синхронный `applyFollow` для родов в **2D и 3D**.

### 2. Проверка read-only контракта и тесты Шага 2 (`4b9dd24`)

- `git diff --name-only 84a0b12..HEAD -- src/sim/` → строго **1 файл**: `src/sim/render.ts` (чисто визуальный рендерер). Ядро физики/химии/биологии и `World.snapshot()` не затрагивались.
- Статический аудит: `0` неиспользуемых импортов во всех изменённых файлах, `0` вызовов `simRandom` / `ensureLazy` и `0` запрещённых формулировок.
- `npm run check:baselines` → **OK** (`SCIENCE_FINGERPRINT = "7dd09c49"`, `VERDICT_BASELINE = "0694e5b4"`).
- `npm run scientific-audit` → **PASS (exit 0)**, вердикт `0694e5b4`.
- `src/ui/phase14.test.ts` + `src/view3d/view3d.test.ts` + `src/view3d/readonly.test.ts` + `src/sim/world-golden.test.ts` → **30/30 PASS** (`world-golden` `5/5`, `restored === continuous` `5/5`).
- **Офлайн-набор `test:sim` (`foundation`, `phase2..9`, `persistence`, `substances`, `phase11..13`)** → **219/219 PASS**; `phase10.test.ts` → **21/22** (отпечаток `7dd09c49` PASS, таймер на строке 427 `stepMs < 20.0 ms` на холодном JIT контейнера показал `23.89 ms`).
- Офлайн-тесты платформы (`scripts/*.test.mjs`, `readiness-schedule`, `sign-in-gate`, `phase14.test.ts`) → **211/211 PASS**. (`typecheck`, `lint`, `v2.test.ts`, `gate-identity.test.ts`, `app-data.test.ts`, `build` требуют `node_modules` на CI.)

---

## Шаг 3 — Сквозной режим «Микроскоп», глубокий read-only инспектор клетки и 300-шаговое доказательство неизменности

**Коммит кода:** `088a27f`

### 1. Реализованные изменения

1. **Чистый read-only селектор клетки (`src/ui/inspect.ts`):**
   - `readCellDetails(world, cellId)` формирует полную 3-вкладочную карточку клетки (`CellDetails`) строго поверх публичных/внутренних полей `World` и `Organism`: домен (`DOMAIN_LABEL`), физиологический статус (`PHYSIO_LABEL`), пограничная зона (`ZONE_LABEL`), биометрия (`radiusUm`, `biomassPg`, `densityKgM3`, ожидаемый ресурс жизни), прогресс структурного созревания `structuralC` к взрослой цели `poolCarbon(biomass)` (порог `MATURE_FRACTION = 0.95`, A018), обеспеченность запаса `C:N:P` для потомка (`46%` бинарное / `34%` иное), все 6 ворот деления (`divisionGates`), лимиты Либиха (`limitC/N/P/O2/Light`), АФК/повреждения/антибиотик/Cu/инфекции фагами, 23 функциональных локуса с категориями (`LOCI`, `LOCUS_CATEGORY`) и локальный 3D-воксель среды (`chemicals.sampleAt`, `eps.sample`, `lightLevelAt` и чтение ленивых полей `glucose`, `antibiotic`, `copper` строго через `chemicals.anyField(...)` без выделения памяти и без `ensureLazy`).
   - Подсчёт соседей выполнен чистым перебором без мутации кэша `world.near` (`countNear()`), а доступ к `genes` — без `ensureGenes()`; вызовы `simRandom()` полностью исключены.

2. **Сквозной режим «Микроскоп» (`src/components/microscope/microscope-overlay.tsx`, `top-hud.tsx`, `droplet-app.tsx`, `render.ts`):**
   - Реализован `MicroscopeOverlay`: работает согласованно в **2D и 3D**, не блокирует канвас (`pointer-events-none` рамка и SVG-прицел в 3D), содержит панель фильтров оптики (`Обычный` / `Светлое поле` / `Тёмное поле` / `Фазовый контраст`), переключатель прицела, выбор масштаба клеток 3D (`×1..×4`), чип выбранной клетки для повторной фокусировки, кнопку `Следить` и кнопку `Выйти · M`.
   - Режим включается и синхронизируется горячей клавишей `M` (через `e.code === "KeyM"`), кнопкой в `TopHud` (рядом с `2D | 3D`) и кнопкой `Микроскоп` в шапке карточки клетки. Переключение между 2D и 3D сохраняет выбранную оптику и сетку прицела; вход фокусируется на выбранной клетке (`focusOnWorld(..., MICROSCOPE_ZOOM_2D, true)` в 2D, `view3d.focusSelected(true)` в 3D).
   - В `src/sim/render.ts` внесена чисто визуальная 2-строчная доработка `drawRings`: в режиме `bright` кольца контрастно прорисованы тёмным штрихом.

3. **Глубокий 3-вкладочный инспектор клетки (`src/components/microscope/cell-inspector.tsx`, `src/components/sheet3d.tsx`, `droplet-app.tsx`):**
   - `Sheet3D` переведён в кросс-режимный адаптивный контейнер (**2D и 3D**): компактная сворачиваемая карточка справа на десктопе (оставляет центр объектива свободным) и шторка на мобильных (`min / 24vh / 58vh`).
   - `CellInspector` заменил прежний встроенный `Inspector` из `droplet-app.tsx` и разделил телеметрию на 3 вкладки: **«Состояние»** (биометрия, зона, АФК, антибиотик, Cu, 7 стрессов, память среды), **«Метаболизм и деление»** (стратегия/путь, маркер 95% A018, запас C:N:P, 6 ворот деления, лимиты Либиха) и **«Геном и микросреда»** (воксель среды с явным статусом «не внесено» для недозированных ленивых веществ, 16 фенотипических черт и 23 сгруппированных локуса), сохранив все 7 действий над клеткой и кнопки шапки (`Микроскоп`, `Следить`, `Закрыть`).

### 2. Проверка read-only контракта и тесты Шага 3 (`088a27f`)

- `git diff --name-only 84a0b12..HEAD -- src/sim/` → строго **1 файл**: `src/sim/render.ts` (чисто визуальный рендерер; `World`, `World.snapshot()`, физика/химия/биология не затрагивались).
- Расширены тесты:
  - `src/view3d/readonly.test.ts`: добавлены 300-шаговый тест (`readCellDetails` + `readWorldEventFeed` на каждом шаге сохраняют `capture`, `snapshot` и `rng.state` побитово одинаковыми, а `chemicals.lazy === null`) и 60-шаговый тест дозированных `glucose` + `antibiotic` (не внося `copper`).
  - `src/ui/phase14.test.ts`: добавлены модульные тесты `readCellDetails` (отсутствующие id, все 3 вкладки, 23 локуса, порог незрелости A018 `< 95%` и ленивые поля).
- Статический аудит: `0` неиспользуемых импортов, `0` запрещённых вызовов (`simRandom`, `ensureLazy`, `ensureGenes`, `countNear`), `0` запрещённых формулировок (`docs/05-dev-rules.md`, п. 3).
- `npm run check:baselines` → **OK** (`SCIENCE_FINGERPRINT = "7dd09c49"`, `VERDICT_BASELINE = "0694e5b4"`).
- `npm run scientific-audit` → **PASS (exit 0)**, вердикт `0694e5b4`.
- `world-golden.test.ts` + `phase14.test.ts` + `readonly.test.ts` + `view3d.test.ts` → **34/34 PASS** (`world-golden` `5/5`, `restored === continuous` `5/5`).
- Офлайн-набор `test:sim` (`foundation`, `phase2..9`, `persistence`, `substances`, `phase11..13`) → **219/219 PASS** (`81/81 suites`); `phase10.test.ts` → **21/22** (отпечаток `7dd09c49` PASS, таймер на строке 427 `stepMs < 20.0 ms` на холодном JIT контейнера показал `22.65 ms`).
- Офлайн-тесты платформы (`scripts/*.test.mjs`, `readiness-schedule`, `sign-in-gate`, `phase14.test.ts`) → **213/213 PASS**. (`typecheck`, `lint`, `v2.test.ts`, `gate-identity.test.ts`, `app-data.test.ts`, `build` требуют `node_modules` на CI.)

---

## Шаг 4 — Визуальный предпросмотр инструментов в 2D, справка горячих клавиш и адаптивный контраст HUD

**Коммит кода:** `2847fe4`

### 1. Реализованные изменения

1. **Чистый модуль предпросмотра инструментов и клавиатуры (`src/ui/tool-preview.ts`, `src/ui/phase14.test.ts`):**
   - Реализованы `pipetteDispersionRadiusWorld` и `buildCursorPreview2D`: расчёт предпросмотра под курсором для пипетки (локальное гауссово ядро `spread` с радиусом 2 ячейки сетки `16×16×4` или общекапельное перемешивание `uniform: 1`, формула и доза вещества), посева (силуэт штамма по размеру и `hue`), скрещивания (линия к первому родителю `mateId` с именем рода) и кистей (`Свет`, `Корм`, `Яд`, `Отбор`).
   - Реализован детерминированный приоритет клавиши `Esc` (`resolveEscapeAction`: модалка `?` → активный ящик → режим «Микроскоп» → сброс инструмента в «Смотреть» → снятие выделения) и структурированный справочник горячих клавиш `SHORTCUT_GROUPS`.

2. **Предпросмотр в 2D и динамический `prefers-reduced-motion` (`src/sim/render.ts`):**
   - В `drawCursorPreview(ctx, world)` и `drawCursorLabel(ctx, bw, bh)` добавлены: пунктирное кольцо дисперсии / равномерный контур по границе капли для пипетки, полупрозрачный силуэт клетки для посева, пунктирная связь от первого родителя `world.mateId` к курсору для `cross`, и высококонтрастная экранная плашка-подпись рядом с курсором (без вызова `simRandom()` и без мутаций `World`).
   - В `bindCanvas` добавлена живая подписка на изменение медиазапроса `prefers-reduced-motion: reduce` (с очисткой в функции размонтирования).

3. **Модалка клавиш, опция `uniform: 1`, читаемость HUD и адаптивность (`shortcuts-modal.tsx`, `top-hud.tsx`, `tool-dock.tsx`, `microscope-overlay.tsx`, `styles.css`, `droplet-app.tsx`):**
   - Создана адаптивная модалка `ShortcutsModal` в `src/components/hud/shortcuts-modal.tsx` (горячая клавиша `?` и кнопка `?` в `src/components/hud/top-hud.tsx`) с закрытием по `Esc`, `×` или клику по фону.
   - В `src/components/hud/tool-dock.tsx` и `src/components/droplet-app.tsx` добавлен переключатель способа внесения вещества пипеткой (**«Точечно» `spread`** vs **«Равномерно 3D» `uniform: 1`** через `world.addSubstanceUniform`), а также восстановлен импорт `ROLE_LABEL` в `droplet-app.tsx`.
   - В `src/styles.css` и HUD-компонентах (`TopHud`, `ToolDock`, `MicroscopeOverlay`) введён класс `.kaplya-hud-surface` и правила `[data-optics="bright"]` / `[data-optics="phase"]` с повышенной непрозрачностью подложек и осветлением `--color-muted` (`#b4d2dc`), расширены правила `prefers-reduced-motion` (включая `transition-duration` / `animation-duration` и `scroll-behavior: auto`) и уплотнена шапка/док под `375px` без горизонтального переполнения.

### 2. Проверка read-only контракта и тесты Шага 4 (`2847fe4`)

- `git diff --name-only 84a0b12..HEAD -- src/sim/` → строго **1 файл**: `src/sim/render.ts` (чисто визуальный рендерер; `World`, `World.snapshot()`, физика/химия/биология не затрагивались).
- Статический аудит (все 14 файлов Phase 14): `0` неиспользуемых импортов, `0` отсутствующих символов, `0` запрещённых вызовов (`simRandom`, `ensureLazy`, `ensureGenes`, `countNear`), `0` запрещённых формулировок (`docs/05-dev-rules.md`, п. 3).
- `npm run check:baselines` → **OK** (`SCIENCE_FINGERPRINT = "7dd09c49"`, `VERDICT_BASELINE = "0694e5b4"`).
- `npm run scientific-audit` → **PASS (exit 0)**, вердикт `0694e5b4`.
- Офлайн-набор `test:sim` (`world-golden` `5` + `readonly` `4` + `view3d` `15` + 14 наборов `foundation`/`phase2..9`/`persistence`/`substances`/`phase11..13` `219` + `phase10.test.ts` `22`) → **265/265 PASS** (без `v2.test.ts`, требующего Three.js из `node_modules`).
- Офлайн-тесты `test:platform` (`scripts/*.test.mjs`, `readiness-schedule`, `sign-in-gate`, `src/ui/phase14.test.ts` `12/12`) → **215/215 PASS**. (`typecheck`, `lint`, `v2.test.ts`, `gate-identity.test.ts`, `app-data.test.ts`, `build` требуют `node_modules` на CI.)

---

## Шаг 5 — Троттлинг обновлений React-UI (4–6 Гц), финальная верификация и закрытие Phase 14

**Коммит кода:** `47ef730`

### 1. Реализованные изменения по производительности UI

1. **DOM-независимый модуль троттлинга и дедупликации (`src/ui/throttle.ts`, `src/ui/events.ts`):**
   - Заданы целевые интервалы `UI_POLL_MS = 220` мс (~`4,55 Гц` для фонового опроса `World`) и `UI_INTERACTION_MIN_MS = 180` мс (≤ `5,56 Гц` для непрерывных пользовательских жестов поверх 60 FPS Canvas 2D / WebGL2).
   - Реализован `createThrottleGate` (`shouldRun(nowMs, force)`, `mark`, `reset`): дискретные клики и контролируемые ползунки передают `force = true` и обновляют React-интерфейс немедленно, а непрерывные потоки (перетаскивание кистей света/корма/токсина, колесо мыши, пинч, панорамирование мышью и клавиатурный цикл `stepKeyPan`) ограничиваются интервалом `≥ 180 мс` без перерисовок DOM на каждом кадре.
   - Реализованы `cameraHudEqual` (`src/ui/throttle.ts`) и `eventFeedEqual` (`src/ui/events.ts`), предотвращающие холостые ре-рендеры React при неизменных параметрах камеры (`zoom`, `follow`, `umPerPixel`) и неизменной ленте «Хроники»/журнала.

2. **Изоляция кадровых циклов от React (`src/components/droplet-app.tsx`):**
   - Фоновый таймер опроса синхронизирован на `UI_POLL_MS = 220` мс через `syncWorldLocal(true)` и `readCam(true)` с дедупликацией `eventFeedEqual` и `cameraHudEqual`.
   - В `stepKeyPan` (цикл `requestAnimationFrame`), `onWheel`, а также в `onPointerMove` (`pinch`, `panDrag`, `watchDrag`) и `apply(p, true)` (непрерывная протяжка инструментов `light` / `nutrient` / `toxin`) вызовы `syncCam(false)` / `sync(!fromMove)` троттлятся окном `180 мс`; в `endPointer` при отпускании кнопки или пальца выполняется однократная финализация (`sync(true)` / `syncCam(true)`).
   - В `onKeyDown` добавлен флаг `handled`: посторонние клавиши больше не вызывают `world.snapshot()`, `readCellDetails()` и `readWorldEventFeed()`.
   - Проверена целостность ленивого чанка 3D (`lazy(() => import("@/components/view3d-bar"))`, динамический `import("@/view3d/scene")`).

3. **Новые тесты (`src/ui/phase14.test.ts`):**
   - Добавлены 3 теста в группу `Phase 14 Step 5 UI throttling and deduplication`: симуляция 60-кадрового ввода за `1000 мс` (строго `4..6` срабатываний вместо `60`), `cameraHudEqual` и `eventFeedEqual` (**`15/15 PASS`**).

### 2. Результаты проверок на финальном коммите кода `47ef730`

| Проверка | Результат | Примечание |
|---|---|---|
| `git diff --name-only 84a0b12..47ef730 -- src/sim/` | **`src/sim/render.ts`** (1 файл) | Ядро науки, `World`, `World.snapshot()`, физика/химия/биология/лаборатория (`src/sim/lab/`) не изменялись |
| `git diff --name-only 84a0b12..47ef730 -- .grok/ src/lib/ migrations/ scripts/ public/` | **0 файлов** | Платформенный слой не затронут |
| `npm run check:baselines` | **OK** | `SCIENCE_FINGERPRINT = "7dd09c49"`, `VERDICT_BASELINE = "0694e5b4"` |
| `npm run scientific-audit` | **PASS (exit 0)** | Вердикт `0694e5b4` (`0` ошибок, `A001–A019`, `L001–L008`) |
| 57 пресетов лаборатории | **OK** | `presetList().length === 57`, `UNIQUE_HASHES = 56`, `src/sim/lab/` diff пуст |
| `world-golden` (5) + `readonly` (4) + `view3d` (15) | **24/24 PASS** | `world-golden` `5/5`, `restored === continuous` `5/5`; 300-шаговый read-only тест зелёный |
| `foundation` + `phase2..9` + `persistence` + `substances` | **161/161 PASS** | `63/63` сьютов |
| `phase12.test.ts` + `phase13.test.ts` | **22/22 PASS** | `10/10` сьютов |
| `phase11.test.ts` (отдельный прогон) | **36/36 PASS** | `8/8` сьютов (`duration_ms: 277114.70`) |
| `phase10.test.ts` | **22/22 PASS** (на холостом CPU) | В пакетном прогоне сразу после тяжёлых наборов сработала известная таймерная проверка на строке 427 (`docs/07-roadmap.md:114`); при одиночном запуске — **`22/22 PASS` (`670.68 мс`)**, отпечаток `7dd09c49` PASS |
| Суммарный офлайн-прогон `test:sim` (18 файлов без `three`) | **265/265 PASS** | Покрывает все Node-совместимые научные и read-only наборы |
| `node --experimental-strip-types --test src/ui/phase14.test.ts` | **15/15 PASS** | Включая read-only `readWorldEventFeed`, `readCellDetails` и троттлинг `4–6 Гц` |
| Офлайн-часть `test:platform` (`scripts/*.test.mjs`, `readiness-schedule`, `sign-in-gate`, `phase14.test.ts`) | **218/218 PASS** | Без npm-зависимостей |
| Статический аудит по 24 файлам Phase 14 | **0 проблем** | `0` неиспользуемых импортов, `0` не-компонентных экспортов в `.tsx`, `0` `simRandom`/`ensureLazy`/`ensureGenes`/`countNear`, `0` отладочных логов/TODO, `0` запрещённых формулировок |
| `npm ci`, `typecheck`, `lint`, `v2.test.ts`, `gate-identity.test.ts`, `app-data.test.ts`, `build` | **Ожидают CI (`node_modules`)** | В офлайн-VM нет доступа к `registry.npmjs.org` (`EAI_AGAIN`) |

---

## Итоговая сводка Phase 14 (Шаги 1–5)

| Шаг | Содержание | Коммит кода | Ключевые файлы |
|---|---|---|---|
| 1 | Чистый слой `src/ui/*`, декомпозиция HUD/ящиков, «Хроника», настройки размера капли `µL`, `phase14.test.ts` | `764add4` | `package.json`, `src/ui/{camera-math,scale-bar,events,droplet-presets}.ts`, `src/components/hud/{types,top-hud,tool-dock,event-feed}.tsx`, `src/components/drawers/{droplet-size-panel,environment-drawer}.tsx`, `src/components/droplet-app.tsx` |
| 2 | Камера 2D/3D (до `18×` / `minDistance = 0.16`, демпфирование, «Изометрия»), панорамирование во всех инструментах, `WASD`/стрелки, двойной клик, линейка `µm` | `4b9dd24` | `src/ui/camera-math.ts`, `src/sim/render.ts`, `src/view3d/{camera,scene,view3d.test}.ts`, `src/components/{view3d-bar.tsx,droplet-app.tsx}`, `src/components/hud/{camera-hud,top-hud}.tsx` |
| 3 | Сквозной режим «Микроскоп» (2D/3D, `M`, фильтры, прицел), глубокий 3-вкладочный `CellInspector` поверх `Sheet3D`, 300-шаговое доказательство неизменности | `088a27f` | `src/ui/inspect.ts`, `src/view3d/readonly.test.ts`, `src/components/sheet3d.tsx`, `src/components/microscope/{microscope-overlay,cell-inspector}.tsx`, `src/sim/render.ts`, `src/components/droplet-app.tsx` |
| 4 | 2D-предпросмотр курсора (пипетка `spread`/`uniform: 1`, штамм посева, линия `cross`, кисти), модалка `?`, приоритетный `Esc`, контраст HUD в фильтрах и `prefers-reduced-motion` | `2847fe4` | `src/ui/tool-preview.ts`, `src/components/hud/{shortcuts-modal,top-hud,tool-dock}.tsx`, `src/components/microscope/microscope-overlay.tsx`, `src/styles.css`, `src/sim/render.ts`, `src/components/droplet-app.tsx` |
| 5 | Троттлинг обновлений React-UI на `4–6 Гц`, дедупликация снимков камеры и ленты событий, финальная верификация и индексная документация | `47ef730` | `src/ui/{throttle,events}.ts`, `src/components/droplet-app.tsx`, `src/ui/phase14.test.ts`, `docs/{00-INDEX,04-phase-history,07-roadmap,08-changelog}.md`, `docs/reports/phase-14-report.md` |

### Обязательный чеклист на CI (при наличии сети и `node_modules`)
```bash
npm ci
npm run typecheck
npm run lint
npm run test:sim          # ожидаемо 279/279 (включая Three-зависимый src/view3d/v2.test.ts)
npm run test:platform     # включая app-data.test.ts, gate-identity.test.ts и 15/15 phase14.test.ts
npm run scientific-audit  # exit 0, VERDICT_BASELINE = "0694e5b4"
npm run check:baselines   # SCIENCE_FINGERPRINT = "7dd09c49", VERDICT_BASELINE = "0694e5b4"
npm run build             # Vite 8 + Nitro
```
