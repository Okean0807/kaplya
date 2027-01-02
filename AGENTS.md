# AGENTS.md — rules for AI agents

Kaplya is a scientific droplet-microcosm simulation (TypeScript, React 19, TanStack Start, Vite, Node 22).
The science lives in `src/sim/`; everything else is app/platform shell.
Project docs: `docs/00-INDEX.md`; development rules: `docs/05-dev-rules.md`.

## Hard rules

Tasks are of two kinds. A **scientific task** is a new model phase that the task names explicitly.
Everything else (infrastructure, refactoring, performance, UI, documentation) is a **non-scientific task**.

1. **Non-scientific tasks.** Non-test code in `src/sim/` must not change in meaning: no changes to formulas,
   constants, expected values, tolerances or step order. `SCIENCE_FINGERPRINT` (`"df69395d"`,
   `src/sim/perf/baselines.ts`) and `VERDICT_BASELINE` (`"0694e5b4"`, `src/sim/validate/baselines.ts`) must not move.
   Do not edit those two files. `npm run check:baselines` enforces the literals.
2. **Scientific tasks.** The model changes only within the named phase. A shift of the fingerprint or the verdict
   goes into its own commit with an explanation, together with the update of `scripts/check-baselines.mjs`
   (and the baseline files). Earlier scientific tests are never weakened.
3. `src/sim/world-golden.test.ts` is the golden master. In a non-scientific task its snapshot and continuous hashes do not
   change, and `restored` must equal `continuous` (the save is an exact resume point). A change of the save format is allowed
   only in a task that names it explicitly, and only with proof that the trajectory did not change (the capture with the new
   keys removed hashes to the old value; the test keeps those as `legacy*` hashes). Never delete or weaken a scientific test;
   never add `.skip` / `.todo`.
   `capture`/`applyCapture` must give an exact continuation; `src/sim/persistence.test.ts` checks it.
4. Do not delete platform code (`.grok/`, `src/lib/auth`, `src/lib/og`, `src/lib/multiplayer`, `src/lib/app-data`,
   `migrations/`, PWA scripts) without an explicit decision.

## Checks (run before finishing)

```
npm ci
npm run typecheck
npm run lint
npm run test:sim          # scientific tests, 627 pass expected (362 после Phase 20 + 12 в phase25.test.ts + 14 в phase21a.test.ts + 16 в phase21b.test.ts + 14 в phase22a.test.ts + 17 в phase22b.test.ts + 15 в phase22c.test.ts + 15 в phase22d.test.ts + 8 в blood-golden.test.ts + 10 в phase23.test.ts + 17 в phase24.test.ts + 15 в phaseB1.test.ts + 18 в phaseB2.test.ts + 16 в phaseB3.test.ts + 22 в phaseB4.test.ts + 9 в runoff.test.ts + 5 в parasite.test.ts + 8 в jelly-heat.test.ts + 13 в food-chain.test.ts + 21 в phaseC1.test.ts)
npm run scientific-audit  # exit 0, no baseline drift
npm run check:baselines   # baseline literals unchanged
npm run test:platform     # platform/shell tests (1112 pass expected, incl. the dictionaries RU/EN/DE, phase14, v1.1, v1.2, v2.0 UI, plain-language, Cell Lab, atlas, smoothness, «live blood drop», inspection-card, fresh-drop, vessel-tool, allergy-tool, organism-trait, gentle-sky, scale-arrow, itch.io-build, evaporation, 3D-tear, water-colour, cell-diary, dynasty, first-minute and salt-lake tests)
```

## Execution loop

1. Read this file and `docs/05-dev-rules.md`.
2. Make the smallest change that does the task.
3. `npm run typecheck` and `npm run lint`.
4. `npm run test:sim`.
5. `npm run scientific-audit` and `npm run check:baselines`; in a non-scientific task nothing may move.
6. Final verify and report; mention anything suspicious you noticed in `src/sim/` without fixing it.

## Grok platform only

Applies only to agents running inside the Grok app-builder platform; ignore it otherwise.

**Brand-asset pass.** A subagent owns `public/` brand assets and `src/lib/og/site.json`. Never wait for it:
no `wait_tasks`, and never `get_task_output` on the brand task (reading a task's output consumes it, so its
completion would never be reported). While it runs it keeps the marker `/workspace/.grok/og-pending` fresh;
the marker goes stale after 10 minutes. Details: `.grok/skills/og/SKILL.md`.
