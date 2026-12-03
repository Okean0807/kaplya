# Kaplya — Phase 10.4

Droplet simulation (Vite + TanStack Start + Nitro). Scientific Phase 10 material-accounting model with fingerprint lock in `src/sim/perf/baselines.ts`.

## Scripts

- `npm run dev` — local dev (`0.0.0.0:8080`)
- `npm run build` — production build (+ optional `DATABASE_URL` migrate)
- `npm run test:sim` — scientific tests (foundation + phases 2–10); always run
- `npm run test:platform` — platform/shell tests (`scripts/`, `src/lib`); some are known-red, see CI
- `npm test` — runs both; `test:sim` always executes, exit is non-zero if either fails
- `npm run scientific-audit` — model audit; fails on baseline drift
- `npm run typecheck` / `npm run lint`

## Science fingerprint rule

`SCIENCE_FINGERPRINT` (`src/sim/perf/baselines.ts`, currently `d82280fe`) and `VERDICT_BASELINE`
(`src/sim/validate/baselines.ts`, currently `df1c396b`) lock the model's behaviour. Non-science changes must not
move them; never edit those files to make a test pass. Rules for agents: `AGENTS.md`.

## Docs

Project documentation: `docs/00-INDEX.md` (to be added).

## Deploy

`vercel.json` sets `installCommand` to `npm install --omit=dev --no-audit --no-fund`. Build uses `npm run build` from `package.json`. Auth is off via `.grok/app-env.json` (`VITE_AUTH_ENABLED=false`); set the same on Vercel Production so the deployed flag matches.
