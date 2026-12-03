# AGENTS.md — rules for AI agents

Kaplya is a scientific droplet-microcosm simulation (TypeScript, React 19, TanStack Start, Vite, Node 22).
The science lives in `src/sim/`; everything else is app/platform shell.
Project docs: `docs/00-INDEX.md`; development rules: `docs/05-dev-rules.md` (docs are being added — see README).

## Hard rules

1. Do not change anything in `src/sim/` except `*.test.ts`, and in tests only types and missing input fields.
   Never change formulas, constants, expected values, tolerances or step order without an explicit science task.
2. `SCIENCE_FINGERPRINT` in `src/sim/perf/baselines.ts` must stay `"d82280fe"`. Do not edit that file.
3. `VERDICT_BASELINE` in `src/sim/validate/baselines.ts` must stay `"df1c396b"`. Do not edit that file.
4. Never delete or weaken a scientific test; never add `.skip` / `.todo`.
5. Do not delete platform code (`.grok/`, `src/lib/auth`, `src/lib/og`, `src/lib/multiplayer`, `src/lib/app-data`,
   `migrations/`, PWA scripts) without an explicit decision.

## Checks (run before finishing)

```
npm ci
npm run typecheck
npm run lint
npm run test:sim          # scientific tests, 151 pass expected
npm run scientific-audit  # exit 0, no baseline drift
npm run test:platform     # platform/shell tests (known failures are tracked, see CI)
```

## Execution loop

1. Read this file and `docs/05-dev-rules.md`.
2. Make the smallest change that does the task.
3. `npm run typecheck` and `npm run lint`.
4. `npm run test:sim`.
5. `npm run scientific-audit`; the science fingerprint must not move.
6. **Brand-asset pass** — a subagent owns `public/` brand assets and `src/lib/og/site.json`. Never wait for it:
   no `wait_tasks`, and never `get_task_output` on the brand task (reading a task's output consumes it, so its
   completion would never be reported). While it runs it keeps the marker `/workspace/.grok/og-pending` fresh;
   the marker goes stale after 10 minutes. Details: `.grok/skills/og/SKILL.md`.
7. Final verify and report; mention anything suspicious you noticed in `src/sim/` without fixing it.
