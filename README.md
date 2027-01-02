# Kaplya (Капля) — Phase 15 (Track B)

Interactive scientific-educational droplet-microcosm simulation (TypeScript, React 19, TanStack Start/Router, Vite 8, Nitro, Tailwind 4, Canvas 2D + lazy Three.js WebGL2 3D view). Live demo: <https://kaplya.vercel.app> (3D benchmark: `?bench=1`).

The simulation core (`src/sim/`) models droplet physics (evaporation, Marangoni flow, coffee-ring deposition, Stokes settling, `DROP_RADIUS_MAX = √20` up to ~52.7 µL on glass while natural rain flood remains bounded by `FLOOD_RADIUS_MAX = √10`), 16×16×6 dissolved chemistry (`C/N/P/O₂/CO₂/DOC/NH₄⁺/NO₃⁻/PO₄³⁻/salts/EPS/signals` plus lazy `glucose`, `antibiotic`, and `copper`, with conservative `ScalarField.loadPacked` vertical-grid projection ready for future `nz > 4`), organisms with 23-locus functional genomes, ecology, HGT, phages, biofilm, internal C/N/P reserves (Phases 1–10), growth calibration & domain/persister mechanics (Phase 12, `A015–A017`), structural maturation & single-Monod DOC kinetics across **57 reproducible laboratory presets** (Phase 13, `A018–A019`), material C/N/P transfer for `parasite`/`sip` and lab `isolate`/`sow` ordering fixes (Phase 15, `A020`), and an integrated 7-domain validation audit. Model status on its own audit scorecard: **ПРИБЛИЖЕНИЕ (approximation)**.

## 2D / 3D, «Микроскоп» и управление (Phase 14, read-only к ядру)

Весь слой UI (`src/ui/*`, `src/components/*`) и рендер 2D/3D работают строго поверх состояния `World`, не меняют `World.snapshot()`, ГСЧ (`simRandom`) и научные базовые линии:

- **2D и 3D виды:** срез Canvas 2D по умолчанию (`src/sim/render.ts`) и лениво подгружаемый WebGL2 3D-вид (`src/view3d/`) с пресетами качества и разрезом капли.
- **Режим «Микроскоп» (`M`):** сквозные оптические фильтры (`Обычный`, `Светлое поле`, `Тёмное поле`, `Фазовый контраст`) в 2D и 3D, прицел, масштаб клеток в 3D (`×1..×4`) и 3-вкладочный read-only инспектор клетки (`Состояние`, `Метаболизм и деление` с порогом зрелости `A018` `95%` и факторами Либиха, `Геном и микросреда` с 23 локусами и локальным 3D-вокселем).
- **Камера и жесты:** зум в 2D `1×..30×` (вблизи видно, как клетка плывёт и что делает с соседями; органеллы видны во «Внутрь (3D)»), в 3D `minDistance = 0.16`, анимированные ракурсы `Сверху / Изометрия / Сбоку / Домой (0)`, панорамирование `ПКМ / СКМ / Space + перетаскивание` в любом инструменте и `WASD`/стрелками (независимо от раскладки), двойной клик по клетке, слежение (`F`), динамическая масштабная линейка в `µm`.
- **Инструменты и интерфейс:** пипетка (`spread` по 3D-окрестности и `uniform: 1` равномерно по сетке `16×16×6`), 2D-предпросмотр курсора (кольцо дисперсии, штамм посева, линия скрещивания `cross`, кисти), панель размера капли в `µL` (`adoptVolume`), лента событий «Хроника / Журнал» с фильтрами, модальная справка горячих клавиш (`?`), приоритетное закрытие/сброс по `Esc`, `Пробел` для паузы, `1–6` для скорости. Обновления React-UI троттлятся до `4–6 Гц`, не нагружая кадровый цикл 60 FPS.

## Подложки, профили среды и «Пруд» (v1.1, не-научная, read-only к ядру)

Всё собрано из уже существующей физики (`SUBSTRATES`, `world.flux`) — формулы, константы и ГСЧ не менялись:

- **6 подложек:** стекло, пластик, металл, минерал, органика, биоплёнка — выбор в панели «Капля и среда»; в 2D и 3D меняются предметное стекло, линза/сетка, ободок и узор (`src/view3d/substrate-visuals.ts`, `src/sim/render.ts`).
- **6 профилей среды:** `glass-slide`, `leaf-dew`, `stone-puddle`, `plastic-bead`, `brackish-biofilm`, `pond` (`src/ui/environment-profiles.ts`); применение с подтверждением («Запустить заново» / «Только среду» / «Отмена»). «Пруд» имеет открытый и закрытый подрежимы.
- **Удержание объёма:** `rainInput = 0` с сохранением газообмена `O₂/CO₂`, чтобы капля не высыхала.
- **3D-камера:** дальность до `120`, `fit()` подгоняется под размер предметного стекла.

## Тур 30 с, сценарии-вызовы и экспорт карточек (v1.2, не-научная, read-only к ядру)

Надстройка онбординга, сценариев и экспорта в `src/ui/` и `src/components/hud/` без изменений в `src/sim/`:

- **Интерактивный тур за 30 секунд (`src/ui/tour.ts`, `src/components/hud/tour-overlay.tsx`):** 5 шагов (масштаб `µm`, среда и подложка, инструменты, «Микроскоп» `M`, паспорт клетки и справка `?`), единовременный автозапуск после закрытия стартовых карточек, пропуск (`Esc`) и повторный запуск из `?`, поддержка `prefers-reduced-motion`.
- **6 сценариев-вызовов и «Что если…» (`src/ui/scenarios.ts`, `src/components/hud/scenario-panel.tsx`):** режимы «Выживание» («Бедная капля»), «Кризис» («Жара и высыхание», «Волна антибиотика», «Медь и биоплёнка») и «Что если…» («бедная капля и медь», «дождь после засухи») поверх публичных `applyEnvironmentProfile`, `disturb()` и `addSubstanceUniform` с детерминированным расписанием по `world.time`. Цели сценариев — игровые ориентиры; научные тесты и 74 пресета не меняются.
- **Экспорт и шаринг карточек (`src/ui/share-config.ts`, `src/ui/experiment-card.ts`, `src/components/hud/share-panel.tsx`):** воспроизводимый код конфигурации `kaplya-exp@1` (`?exp=`) с белым списком полей, контрольной суммой `fnv1a`, проверкой версии движка и обязательным модальным подтверждением перед применением; генерация карточки `960×540` в PNG, SVG, JSON и текстового отчёта с актуальными базовыми линиями (`SCIENCE_FINGERPRINT` / `VERDICT_BASELINE`) и статусом `ПРИБЛИЖЕНИЕ`.

## «Рентген» клетки (не-научный, `src/sim/` не меняется)

Кнопка в шапке, клавиша `X` или двойной клик открывают 3D-модель поверх живой капли (`src/view3d/xray/`). Двойной клик работает по клетке, вирусу, споре, пузырьку и нити ДНК:

- **Состояние из модели:** разрывы и ремонт ДНК, пять пулов мРНК, трансляция, энергия, дыхание, свет, АФК, повреждение, каталаза, слизь, фаг. Таблица связей: `src/view3d/xray/visual.ts`.
- **Форма условная:** ядра, аппарата Гольджи, крист и отдельных рибосом в модели нет, подпись на экране это говорит.
- **Вид по образу жизни (`src/ui/xray-kind.ts`):** амёба, раковинная амёба, инфузория, диатомея, круглая водоросль, жгутиконосец, клетка с ядом; палочка, шарик, спирилла, цианобактерия, паразит с крючками, падальщик; архея и дрожжи. У вирусов сложных клеток свои модели: в оболочке и гигантский. Клетка на стекле лежит в общей слизи, спящая закрыта оболочкой.
- **Карточки частей (`src/ui/xray-cards.ts`):** нажатие на часть подсвечивает её и отвечает, что это, что с ней сейчас и что будет при поломке. Метки «Из капли», «Так в капле» и «Из учебника» разделяют модель и учебный текст.
- **«Атлас капли» («Клетки» → «Виды»):** пять групп — живые, спящие, полуживые, неживые, вещества. Образец «Из учебника» открывается в 3D, вид или вирус сеется в каплю одной кнопкой (`src/ui/atlas.ts`). Прион описан карточкой: в капле его нет.
- **Без WebGL2** те же карточки открываются списком, а для клетки ещё и плоский рисунок.
- **Быстрые действия:** УФ, H₂O₂, Cu²⁺, антибиотик, фаги (только прокариоты), корм. Во время опыта, протокола и сценария закрыты с объяснением.

## Учебный стенд (`Cell Lab`, не-научный, `src/sim/` не меняется)

Опыт на копии одной клетки (`src/cell-lab/`, `src/components/cell-lab/`). Открывается из карточки клетки, а без WebGL2 ещё и кнопкой «Рисунок» в «Рентгене»:

- Разрез на Canvas 2D: ядро, поры и ЭПР у эукариот; нуклеоид с рибосомами 70S у прокариот.
- Воздействия: УФ, H₂O₂, Cu²⁺, блок транскрипции, блок трансляции, фаг; переключатели всех генов; графики и журнал.
- Числа стенда **иллюстрация** (пунктирная рамка), из капли они не берутся. Данные модели стоят в сплошной рамке с меткой «Из капли».
- Капля на паузе, пока стенд открыт. Вернуть в каплю можно УФ, H₂O₂, Cu²⁺, антибиотик, фага (только прокариоты), случайную мутацию, корм и выброс ДНК, каждый раз отдельной кнопкой и только в песочнице.

## Scripts

- `npm ci` — clean install from `package-lock.json`
- `npm run dev` — local dev server (`0.0.0.0:8080`)
- `npm run build` — production Vite + Nitro build (+ optional `DATABASE_URL` migrate)
- `npm run build:itch` — static build for itch.io: `dist-itch/` and `kaplya-v<version>-itch.zip`, with the limits of itch.io checked
- `npm run typecheck` — TypeScript strict check (`tsc --noEmit`)
- `npm run lint` — ESLint (`eslint .`)
- `npm run test:sim` — 627 scientific & read-only tests (`foundation`, `phase2..13`, `phase15`, `phase16`, `phase17`, `phase18`, `phase19`, `phase20`, `phase25`, `phase21a`, `phase21b`, `phase22a..d`, `phase23`, `phase24`, `world-golden` 5/5 with `restored === continuous`, `view3d`/`readonly`/`v2`, `persistence`, `substances`)
- `npm run test:platform` — 1111 platform & DOM-free UI tests (`scripts/**/*.test.mjs`, `src/lib/**`, `src/ui/{lake,phase14,v11-profiles,tour,scenarios,share-config,experiment-card,plain-language,plain-text,sections,local-assets,atlas,blood-alive,blood-2d,inspect-card}.test.ts`, `src/cell-lab/*.test.ts`, `src/i18n/i18n.test.ts`)
- `npm test` — runs `test:platform` and `test:sim` sequentially; fails if either fails
- `npm run scientific-audit` — 7-domain validation audit (`VERDICT_BASELINE = "0694e5b4"`)
- `npm run check:baselines` — verifies pinned baseline literals (`SCIENCE_FINGERPRINT` & `VERDICT_BASELINE`)

## Science fingerprint rule

`SCIENCE_FINGERPRINT` (`src/sim/perf/baselines.ts`, `"df69395d"`) and `VERDICT_BASELINE` (`src/sim/validate/baselines.ts`, `"0694e5b4"`) lock the model's behaviour. Non-science changes must not move them; never edit those files to make a test pass. Rules for agents: `AGENTS.md` and `docs/05-dev-rules.md`.

## Docs

Project documentation: [`docs/00-INDEX.md`](docs/00-INDEX.md) (status report, architecture, scientific model `A001–A035`/`L001–L008`, phase history 1–15, dev rules, extension guide, roadmap, changelog, and phase reports including `docs/reports/phase-12-report.md`, `docs/reports/phase-13-report.md`, and `docs/reports/phase-14-report.md`).

## Deploy

`vercel.json` sets `installCommand` to `npm install --omit=dev --no-audit --no-fund`. Build uses `npm run build` from `package.json`. Auth is off via `.grok/app-env.json` (`VITE_AUTH_ENABLED=false`); set the same on Vercel Production so the deployed flag matches.
