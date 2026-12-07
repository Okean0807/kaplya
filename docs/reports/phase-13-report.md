# Phase 13: созревание биомассы, 3D-ввод, кинетика DOC и экологические пары (финальный отчёт)

- **Ветка:** `phase-13-lifecycle-kinetics` (ответвлена от `phase-12-growth` `45af251`; PR #17 на момент работы оставался открытым и влит/закрыт не был).
- **Итоговый статус:** **Phase 13 завершена** (Шаги 1–4 выполнены, отдельный коммит `Phase 13: fingerprint` проверен и зафиксирован).
- **Отпечаток / вердикт / golden:**
  - `SCIENCE_FINGERPRINT`: `b24060e2` → **`7dd09c49`** (`src/sim/perf/baselines.ts`, `scripts/check-baselines.mjs`, `src/sim/chemistry/phase11.test.ts`).
  - `VERDICT_BASELINE`: **`0694e5b4`** сохранён без изменений (`npm run scientific-audit` exit 0).
  - `world-golden.test.ts`: обновлены все 5 golden-хешей (`sandbox-1`, `sandbox-7`, `sandbox-42`, `laboratory-7`, `sandbox-7-interventions`), на всех 5 сценариях **`restored === continuous`**.

---

## 1. Сводка изменений по шагам

### Шаг 1. Созревание `structuralC` перед делением (`A018`, коммит `3c38d00`)
- **`src/sim/world/organisms.ts`**: после `commit()` и материального ремонта неповреждённая незрелая клетка (`damage ≤ 1e-6 && structuralC < poolCarbon(biomass)`) переводит синтезированный запас `reduced/N/P` в `structuralC/N/P` в стехиометрии `1 : 0.16 : 0.03` без создания/потери материи.
- **`src/sim/world/reproduction.ts`**: порог зрелости `MATURE_FRACTION = 0.95` (`structuralC >= 0.95 * poolCarbon(biomass)`), запрещающий преждевременное деление мелких дочерних клеток и проросших спор.
- **`src/sim/validate/registry.ts`**: зарегистрировано допущение `A018`.

### Шаг 2. 3D-равномерный ввод вещества (`ADD_SUBSTANCE uniform: 1`, коммит `299ac23`)
- **`src/sim/chemistry/environment.ts`** и **`src/sim/world.ts`**: добавлен метод `addSubstanceUniform(id, amount)` с равномерным распределением по всей 3D-сетке `16×16×4` и точным учётом в `MatterBooks` и `LazySubstances.books`.
- **`src/sim/lab/runner.ts`**: в `ADD_SUBSTANCE` поддержаны опциональные параметры `uniform: 1` и `z` при 100% обратной совместимости всех прежних сценариев.

### Шаг 3 + Калибровка Шага 4. Однократное Моно DOC (`A019`, коммиты `5f82381`, `b69d953`)
- **`src/sim/chemistry/metabolism.ts`**: убрано тройное умножение на концентрацию DOC (`m.doc * docL * uptakeFactor`) и заменено на `0.24 * HETERO_VMAX_SCALE * docL` с экспортированной константой **`HETERO_VMAX_SCALE = 1.8`**; в **`src/sim/world/organisms.ts`** `uptakeFactor(o, sample.doc, 0.24)` заменён на `uptakeCapacity(o)`.
- **`src/sim/chemistry/phase11.ts`**: согласовано отношение **`GLUCOSE_VMAX_RATIO = 2.5`** (при том же `K_half = 0.02` и `1.8×` базовой шкале), чтобы глюкоза сохраняла преимущество над DOC при C-лимитировании.
- **`src/sim/validate/registry.ts`**: обновлено `A011` (`vmax ×2.5`) и зарегистрировано/уточнено `A019`.
- **`src/sim/chemistry/phase12.test.ts` (правило 8a)**: обновлены 2 калибровочных порога с явными пояснениями под механику `A018 + A019`:
  1. Тест выживания песочницы `seed 7` расширен до `3000` шагов (`minAlive >= 3`, `final >= 5`, фактически `min1000 = 5`, `min3000 = 4`, `final = 9` — без вымирания по всему горизонту).
  2. Порог пика в `growth-curve` обновлён `start * 15 → start * 4` вместе с новой проверкой `divisions >= 40` (фактически `4 → 19` = `4.75×`, `77` делений, спад до `10`, `carbonGap = -9.4e-15`), т.к. при однократном Моно насыщение даёт `v(0.70)/v(0.24) = 1.197` вместо `5.20`, а каждая клетка строит полный `structuralC` по `A018`.

### Шаг 4. Пресеты, тесты, перф и финализация отпечатка (коммиты `aaa661f`, `505e0a7`)
- **`src/sim/lab/model.ts`** и **`src/sim/lab/runner.ts`**: добавлены параметры `population.sip`, `population.ambush`, `population.parasite` (по умолчанию `0`; отфильтровываются при `0`, не затрагивая прежние пресеты).
- **`src/sim/lab/measure.ts`**: в `MEASUREMENTS` зарегистрировано уже вычислявшееся поле `predation`.
- **`src/sim/lab/presets.ts`** и **`src/sim/chemistry/substances.test.ts`**: добавлено **12 новых пресетов** (`PHASE13_PRESET_IDS`): серия `antibiotic-dose-uniform-*` (6 доз с `uniform: 1`) и 6 экологических сценариев (`sip-with-producers`, `sip-isolated`, `predator-hunter-prey`, `predator-ambush-prey`, `parasite-with-host`, `parasite-isolated`). Все **45** прежних пресетов сохранили побитово одинаковые `experimentHash`.
- **`src/sim/chemistry/phase13.test.ts`** и **`package.json`**: добавлено 11 новых научных тестов (подключены в `test:sim`).
- **`Phase 13: fingerprint` (`505e0a7`)**: отдельный коммит сдвинул только `SCIENCE_FINGERPRINT`, `scripts/check-baselines.mjs`, литерал в `phase11.test.ts` и 5 golden-хешей в `world-golden.test.ts`.

---

## 2. Ключевые научные результаты (на коммите `505e0a7`)

1. **Кинетика DOC и глюкозы (`assimilate() * uptakeCapacity()`):**
   - **DOC:** порядок при `c = 0.005` снизился с `2.9075` до **`0.9420`** (`< 1.0`), эффективное **`K_half = 0.0800`** (точно равно номиналу `0.08`, было `0.5958`), `r(0.02) = 0.2929`, `r(0.24) = 1.0984`, `r(0.70) = 1.3143`, `vmax = 1.4645`.
   - **Глюкоза:** порядок `0.8026`, `K_half = 0.0200`, `r(0.02) = 1.4874`, `r(0.24) = 2.7459`, `vmax = 2.9748`.
   - **Глюкоза vs DOC при C-лимите (`phase11.test.ts`, 6 seed):** глюкоза выигрывает `6/6` по приросту C и `≥ 5/6` по численности; книги закрыты.
2. **Устойчивость кажущегося IC50 и остаточных делений (`docs/reports/phase-13/ic50-stability.md`):**
   - Все **6/6 точек** матрицы `spread` (`organic ∈ {0.5, 0.7}`, `N0 ∈ {6, 16, 40}`) попадают в коридор **`[0.020, 0.125]`** (`0.021–0.057`, монотонность `true`, спад на высокой дозе `0.00–0.29`): эффект малого инокулята (`0.187/0.317`) полностью устранён.
   - **Остаточные деления** (`dose = 0.2`, `t = 15 → 55 с`, 12 seed) снизились с `mean = 1.047, max = 1.875` до **`mean = 0.135, max = 0.313`** (`spread`) и **`mean = 0.141, max = 0.250`** (`uniform: 1`).
   - Новая серия **`antibiotic-dose-uniform-*`** (`seed = 3302`): число делений `[25, 25, 20, 9, 8, 8]`, `IC50 = 0.056` при модельном `ABX_IC50 = 0.05`.
3. **Экологические пары и сохранение материи (`carbonGap` для всех ~`1e-14..1e-15`):**
   - `sip-with-producers` vs `sip-isolated`: `divs = 65` vs `11`, `biomass = 75422` vs `42377`.
   - `predator-hunter-prey` / `predator-ambush-prey`: `peakPred = 9.39e-5` / `4.63e-4`, `divs = 74` / `75`.
   - `parasite-with-host` vs `parasite-isolated`: `divs = 84` vs `9`, `biomass = 218362` vs `38104` (с подтверждённым прикреплением к хозяевам при прямом пошаговом контроле).
4. **Песочница (`5 seed × 3000 шагов, dt = 0.15`):** `seed 1: min1000=5, min3000=0(споры), final=58`; `seed 2: 2/2/5`; `seed 3: 3/3/102`; `seed 7: 5/4/9`; `seed 13: 8/1/13` — все 5 культур устойчивы и не вымирают.

---

## 3. Проверочный прогон и производительность

### Парный бенчмарк на холостой VM (`benchWorld(300)` × 5, 1 прогрев отброшен)

| Сборка | Итерации (ms) | Медиана (ms) | Среднее (ms) | Δ медианы к Phase 12 | Бюджет (`≤ +15%`) |
|---|---|---|---|---|---|
| `phase-12-growth` (`45af251`, `n=56`) | `1129.7, 918.3, 950.8, 942.1, 907.9` | **942.1** | 969.8 | — | — |
| `phase-13-lifecycle-kinetics` (`505e0a7`, `n=58`) | `1131.5, 967.3, 980.1, 984.0, 963.2` | **980.1** | 1005.2 | **+4.03%** | **PASS** |

### Статус проверок (`AGENTS.md` / `docs/05-dev-rules.md`)

| Проверка | Результат | Подробности |
|---|---|---|
| `npm run check:baselines` | **PASS (exit 0)** | `SCIENCE_FINGERPRINT = "7dd09c49"`, `VERDICT_BASELINE = "0694e5b4"` |
| `npm run scientific-audit` | **PASS (exit 0)** | Все 7 разделов без регрессии, `VERDICT_BASELINE = "0694e5b4"` |
| `foundation.test.ts` … `phase10.test.ts` | **151/151 PASS** | Все физические, химические, физиологические и генетические инварианты Фаз 1–10 |
| `world-golden.test.ts`, `readonly`, `view3d`, `persistence`, `substances` | **53/53 PASS** | Все 5 golden-хешей, `restored === continuous` 5/5, 13 `persistence`, 19 `substances`, 16 `view3d+readonly` |
| `phase11.test.ts` | **36/36 PASS** | Глюкоза, антибиотик, медь, испарение, точное продолжение, 4 семейства пресетов |
| `phase12.test.ts` + `phase13.test.ts` | **22/22 PASS** | `phase12` (11/11) + `phase13` (11/11); всего **262** офлайн-теста `src/sim` зелёные |
| `npm ci`, `typecheck`, `lint`, `v2.test.ts` (14), `test:platform`, `build` | **Ожидают GitHub Actions CI** | `registry.npmjs.org` недоступен из VM (`EAI_AGAIN`), `node_modules` отсутствует |

---

## 4. Наблюдения для Phase 14 (без правки в Phase 13)

1. **`parasite` / `sip` переносят только энергию:** `interactions.ts:trade` и `organisms.ts:think` перекачивают `energy` без материального переноса `reduced C/N/P` от хозяина к паразиту/симбионту (в отличие от хищничества, где `takeC/N/P` делит биомассу через `partitionMeal`). Это самостоятельное изменение экологии и метаболизма для Phase 14.
2. **Порядок `isolate` и `replacePopulations` в `applyLabControls`:** `isolate` очищает `spores`/`motes` до `replacePopulations`, а `replacePopulations` убивает старые клетки; кроме того, даже без `setup.isolate=1` лабораторные пресеты без этого флага сохраняют спящие споры генезиса. Вынесено для аудита в Phase 14, чтобы не менять `experimentHash`/траектории прежних 45 пресетов.
3. **Разведение единиц в `µM` и анаэробные акцепторы (`L002`, `L005`, `L007`):** сохранены на следующие фазы дорожной карты.
