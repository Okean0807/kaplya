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
