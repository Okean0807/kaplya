# Kaplya — Phase 10.3R hardened

Droplet simulation (Vite + TanStack Start + Nitro). Scientific Phase 10 material-accounting model with fingerprint lock in `src/sim/perf/baselines.ts`.

## Scripts

- `npm run dev` — local dev (`0.0.0.0:8080`)
- `npm run build` — production build (+ optional `DATABASE_URL` migrate)
- `npm test` — unit suite (phases 2–10 + app-data/auth helpers)
- `npm run typecheck` / `npm run lint`

## Deploy

`vercel.json` sets `installCommand` to `npm install --omit=dev --no-audit --no-fund`. Build uses `npm run build` from `package.json`. Auth is off via `.grok/app-env.json` (`VITE_AUTH_ENABLED=false`); set the same on Vercel Production so the deployed flag matches.
