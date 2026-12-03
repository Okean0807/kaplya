# Этап 0b: отчёт

Ветка `ccr-19d56557-77oij9`, PR: https://github.com/Okean0807/kaplya/pull/1 (не мёржен).
Научный код не менялся: `git diff ac3ad3c --stat -- src/sim` — только `phase10.test.ts`, +7 строк.

## 1. Пункты

| № | Статус | Коммит | Что сделано |
|---|---|---|---|
| 1 | готово | «CI: run on push to all branches and on pull_request» | `on: push` без фильтра веток и `pull_request`. |
| 2 | готово | «Guard baseline literals with check:baselines…» | `scripts/check-baselines.mjs` читает оба `baselines.ts` и падает, если там не `"d82280fe"` / `"df1c396b"`. Сообщение об ошибке — как в задании. `npm run check:baselines`, вызов в job `sim`. Шаг с `--test-name-pattern` удалён. |
| 3 | готово | «AGENTS.md: split scientific/non-scientific rules…» | Hard rules разделены на научные и не-научные задачи (правила про отпечаток, коммит со сдвигом и `check-baselines.mjs`); правила про тесты и платформу сохранены. Блок Brand-asset pass вынесен в `## Grok platform only` в конце файла дословно (путь `/workspace/.grok/og-pending`, `10 minutes`, запрет `wait_tasks` / `get_task_output`). В `scripts/brand-check.test.mjs` (тест 28) изменён только указатель на раздел (`from: "## Grok platform only"`, `until: /\n## /`); логика проверок прежняя, тест 27 менять не пришлось. `brand-check.test.mjs`: 29/29. |
| 4 | частично | «Move stage 0 report to docs/reports/stage-0-report.md» | Отчёт перенесён `git mv`. **Восемь документов (00-INDEX … 07-roadmap) в сессию не поступили**, поэтому в `docs/` не добавлены; правки в `05-dev-rules.md` (раздел 9) и `01-status-report.md` не сделаны. **Ссылки на `docs/00-INDEX.md` и `docs/05-dev-rules.md` из README и AGENTS.md пока ведут на несуществующие файлы**, так же как и из сообщения об ошибке `check-baselines.mjs`. |
| 5 | готово | «Isolate PWA plugin tests…», «CI: platform job is now blocking» | `injectGrokPwaHead` уже принимал `cwd`, код приложения не менялся. В тесте добавлены обёртки, по умолчанию передающие `cwd` пустого временного каталога; тесты с явным `cwd` не затронуты. `test:platform`: 252/252. `continue-on-error` убран. |
| 6 | готово | — | PR #1 открыт, не мёржен. |

## 2. Проверки

```
rm -rf node_modules && npm ci   -> added 428 packages
npm run typecheck               -> 0 ошибок
npm run lint                    -> 0 проблем
npm run test:sim                -> tests 151, pass 151, fail 0
npm run test:platform           -> tests 252, pass 252, fail 0
npm test                        -> exit 0
npm run scientific-audit        -> exit 0
npm run check:baselines         -> OK SCIENCE_FINGERPRINT = "d82280fe"
                                   OK VERDICT_BASELINE = "df1c396b"
Подмена d82280fe -> d82280ff    -> FAIL SCIENCE_FINGERPRINT ... expected "d82280fe", found "d82280ff"
                                   + сообщение про научный отпечаток, exit 1; откат git checkout, не коммитилось
git diff ac3ad3c --stat -- src/sim -> src/sim/physiology/phase10.test.ts | 7 +++++++
grep FINGERPRINT baselines.ts   -> export const SCIENCE_FINGERPRINT = "d82280fe";
```

CI на PR #1 (коммит `c7132df`): `sim` и `platform` успешны и для push, и для pull_request (4 из 4 зелёные).
Тайминг `phase10.test.ts:426` на раннере не упал; само время шага из логов не снималось.

## 3. Новые наблюдения

- `check-baselines.mjs` ловит только изменение литералов. Правка и константы, и скрипта в одном коммите проходит CI, поэтому нужна проверка на ревью (сдвиг отпечатка должен быть отдельным коммитом с объяснением, как записано в AGENTS.md).
- Из сообщения об ошибке и AGENTS.md есть ссылка на `docs/05-dev-rules.md`; до появления документов она битая.
- Обёртки в `grok-pwa-plugin.test.mjs` делают все тесты зависимыми от пустого `cwd`; тестов, которые намеренно читали бы настоящий `site.json`, не обнаружено (все 252 проходят).
