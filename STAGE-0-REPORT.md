# Этап 0: отчёт

Ветка `stage-0-infra` (от `ac3ad3c`), 7 коммитов. В `main` не мёржилось, PR не открывался.
Научная модель не менялась: `src/sim` изменён только в `phase10.test.ts` (+7 строк).

## 1. Статус пунктов

| № | Статус | Коммит | Что сделано |
|---|---|---|---|
| 1 | готово | `509bdd4` | Обновлён `package-lock.json`, `package.json` не менялся. `rm -rf node_modules && npm ci` проходит. |
| 2 | готово | `af8c15f` | `test:sim` (10 научных файлов), `test:platform` (`scripts/**/*.test.mjs` и 4 теста `src/lib`), `test` запускает `scripts/run-all-tests.mjs`: оба набора выполняются всегда, exit ненулевой, если упал любой. |
| 3 | готово | `ef78cb9` | Исправлены 2 ошибки типов в `src/sim/physiology/phase10.test.ts` (только тестовые входные данные). |
| 4 | готово | `a77a612` | `no-empty` в `src/lib/app-data/client.server.ts:281` (комментарий о намеренном игнорировании); удалена лишняя eslint-директива в `src/lib/auth/use-current-user.ts:59`. |
| 5 | готово (отчёт ниже) | — | Ничего не удалялось. |
| 6 | готово | `25ebd4b` | `.github/workflows/ci.yml`: job `sim` (npm ci, typecheck, lint, test:sim, scientific-audit, проверка отпечатка существующим тестом phase9 «keeps the pond…») и job `platform` с `continue-on-error: true`. |
| 7 | частично | `905cd6e`, `925dde1` | README и `AGENTS.md` обновлены. Папка `docs/` не создана: документы 00-INDEX … 07-roadmap в сессию не попали. Ссылки на `docs/00-INDEX.md` и `docs/05-dev-rules.md` пока ведут в пустоту. |

### Пункт 3: почему правка нейтральна

- Строка ~104, хелпер `plan()`: не было `nitrogenReserve` и `phosphorusReserve` (фактически `undefined`).
  `Math.max(0, undefined)` даёт `NaN`, а `clamp01(NaN)` возвращает 0, то есть материал «не готов» и ремонта нет.
  Добавлены значения `0`: результат тот же.
- Строка ~526: во входе не было `persister`, `velocity`, `seeking`, `producingToxin`, `quorum`.
  Добавлены `false` / `0` (как в `plan()`).
- Сравнение выхода `planPhysiology` до и после правки:
  - `plan()`: полностью идентичен.
  - Тест на строке 526: `repair.*` и `phys.damage` (единственные проверяемые поля) идентичны.
  - Единственное различие: `energyDelta` в этом тесте был `NaN` (из-за `velocity: undefined`), стал `0`. Тест это поле не читает.

## 2. Вывод проверок

```
rm -rf node_modules && npm ci        -> added 428 packages, OK
npm run typecheck                    -> 0 ошибок
npm run lint                         -> 0 ошибок, 0 предупреждений
npm run test:sim                     -> tests 151, pass 151, fail 0, skipped 0, todo 0
npm run scientific-audit             -> exit 0, drift нет
git diff ac3ad3c --stat -- src/sim   -> только src/sim/physiology/phase10.test.ts | 7 +++
SCIENCE_FINGERPRINT = "d82280fe"     (baselines.ts в diff не входит)
VERDICT_BASELINE    = "df1c396b"     (baselines.ts в diff не входит)
npm run test:platform                -> tests 252, pass 244, fail 8 (ожидаемо, см. ниже)
```

## 3. Платформенный слой (пункт 5)

Исходно падали 10 тестов. После заполнения `AGENTS.md` осталось 8.

### Что ждал `AGENTS.md`

Тесты 27 и 28 в `scripts/brand-check.test.mjs` (строки 308 и 346) требовали:

- путь `/workspace/.grok/og-pending` (`OG_PENDING_REL_PATH` в `scripts/brand-check.mjs`);
- фразу «10 minutes» (`OG_PENDING_MAX_AGE_MS` = 10 минут);
- нумерованный пункт `6. **Brand-asset pass` в блоке про цикл выполнения (до пункта `7.`).
  В нём `wait_tasks` и `get_task_output` должны упоминаться только с отрицанием.

Всё это добавлено в `AGENTS.md`. Теперь `brand-check.test.mjs`: 29 pass.

### Оставшиеся 8 падений

Файл `scripts/grok-pwa-plugin.test.mjs`, тесты №89, 101, 105, 106, 107, 109, 110, 115.

- **Причина.** `injectGrokPwaHead` читает настоящий `src/lib/og/site.json` из `process.cwd()`.
  Там `{"title":"Капля","type":"x:game","card":"custom","color":"07141c"}`.
  Тесты рассчитаны на пустой шаблонный `site.json`: ждут «Hello World» или «Wild Race» в `og:title`,
  а получают «Капля» и лишний `og:type=x:game`.
- **Это не баг приложения.** Тесты не изолированы от конфигурации репозитория.
- **Подсистема:** PWA и OG-метаданные. Подключена в `vite.config.ts:167` и `server/middleware/grok-pwa.ts`,
  в работающем приложении **используется**.
- **Рекомендация: починить**, не удалять. Передавать `cwd` пустого временного каталога в тестах
  (правка тестов платформы, научного кода она не касается).
  Пока не починено, job `platform` в CI не блокирует сборку.

### Остальные подсистемы

| Подсистема | В работающем приложении | Рекомендация |
|---|---|---|
| auth (`src/lib/auth`) | выключен (`VITE_AUTH_ENABLED=false`), код сохранён; тесты зелёные | оставить, решение за владельцем |
| multiplayer, og | в `src/routes` не импортируются (проверены только импорты оттуда) | нужна инвентаризация до решения об удалении |
| `.grok/skills` | служебные промпты платформы; `og/SKILL.md` закреплён тестами | оставить |

## 4. Подозрительное в научном коде (без правок)

Просмотр поверхностный (15 752 строки в `src/sim`), это не аудит.

- **Тесты прятали `NaN`.** `plan()` и тест на строке 526 запускали `planPhysiology` с `undefined` в числовых полях.
  `clamp01` молча превращает `NaN` в 0, так что реальная ошибка данных тоже будет тихо давать «нет ремонта».
  Стоит решить, нужны ли явные проверки.
- **`phase10.test.ts:426`** сочетает проверку отпечатка с таймингом (`stepMs < STEP_BASELINE_MS * 2.5`).
  На медленном CI он может упасть по времени без изменения науки.
  Поэтому в CI отпечаток проверяется тестом phase9, где таймингов нет.
- **`performance.now()`** используется в `render.ts`, `perf/profile.ts`, `lab/runner.ts`, `validate/checks.ts`.
  Судя по всему, только для метрик, но стоит подтвердить, что RNG и состояние модели от времени не зависят.
- **L006** (аудит): осаждение ускорено множителем 1400. Задокументированное допущение, но от него зависит качество результата.

## 5. Что осталось

- Положить документы в `docs/` (00-INDEX … 07-roadmap), иначе ссылки в README и `AGENTS.md` битые.
- Решить, чинить ли 8 тестов PWA (рекомендую да).
- Решить судьбу multiplayer и og после инвентаризации.
