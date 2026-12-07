# Apparent IC50, lab bacterial dose-response (Phase 12, item 1 / Prompt 13)

Protocol (pre-registered, Prompt 13): uniform 61-point spread dose at `t = 0`, metric = specific growth rate `ln(N(T50)/N(0))/T50`, `T50` = time when control mean population reaches `N0 + 0.5*(maxN - N0)` within `duration = 70 s`, 12 seeds (`1..12`), doses `[0, 0.01, 0.025, 0.05, 0.1, 0.2]`. Unit-test `IC50 = 0.05`; limit `×2.5 = [0.020, 0.125]`. Nothing loosened.

## Before A012 fix (`b8bcca4`, `growthMult` divided division energy threshold)

| organic (energy stock) | inoculum N0 | T50, s | rel. growth rate at doses 0,.01,.025,.05,.1,.2 | apparent IC50 | monotone |
|---|---|---|---|---|---|
| 0.7 | 16 | 22.1 | 1.00 .96 1.03 .92 .60 .25 | 0.123 | yes |
| 0.7 | 6  | 41.4 | 1.00 .99 .99 .91 .65 .35 | 0.142 | yes |
| 0.7 | 40 | 20.7 | 1.00 .97 1.13 .95 .71 .25 | 0.139 | no (tol 0.1) |
| 0.5 | 16 | 28.3 | 1.00 .85 .76 .82 .36 .20 | 0.082 | yes |

Earlier 4-seed run: `organic 0.4 N0 16` non-monotone (IC50 `0.056`), `organic 0.25` control collapses (no growth).
Old lab protocol (centre pulse, final division count): `~0.17`.

## After A012 fix (`f923d4c`, `growthMult` scales biomass synthesis in `ChemicalEnvironment.commit`)

| organic | inoculum N0 | maxN (ctrl) | T50, s | rel. growth rate at doses 0,.01,.025,.05,.1,.2 | apparent IC50 | IC50 in ×2.5 | high < 0.35 | monotone |
|---|---|---|---|---|---|---|---|---|
| 0.7 | 16 | 84.5 | 48.0 | 1.00 .93 .82 .68 .42 .08 | **0.074** | yes | yes (0.08) | yes |
| 0.5 | 16 | 54.8 | 52.5 | 1.00 .99 .99 .90 .30 .21 | **0.087** | yes | yes (0.21) | yes |
| 0.7 | 40 | 86.9 | 26.0 | 1.00 .91 .56 .25 .04 .00 | **0.029** | yes | yes (0.00) | yes |
| 0.5 | 40 | 75.3 | 38.0 | 1.00 .86 .45 .07 .00 .00 | **0.022** | yes | yes (0.00) | yes |
| 0.7 | 6  | 67.0 | 60.0 | 1.00 1.02 .91 .74 .61 .53 | **0.187** | **NO** | **NO (0.53)** | yes |
| 0.5 | 6  | 46.4 | 62.0 | 1.00 .96 .87 .77 .65 .74 | **0.317** | **NO** | **NO (0.74)** | yes |

### Residual divisions (dose `0.2` at `t = 15 s` -> `t = 55 s`, `organic = 0.7`, `N0 = 16`, 12 seeds)
- Mean: `1.047` divisions per cell at dosing, max: `1.875` (`[0.56, 1.00, 0.69, 1.25, 1.88, 0.88, 0.88, 1.19, 0.94, 1.06, 1.38, 0.88]`). 5 of 12 seeds exceed `1.0`.

### Diagnosis of remaining escape / buffering (STOP condition triggered on `N0 = 6`)
The energy-stock buffer at `N0 = 16` is gone (`IC50 = 0.074` at `0.7` vs `0.087` at `0.5`), and `N0 ∈ {16, 40}` pass all criteria. However, `N0 = 6` fails (`IC50 = 0.187` and `0.317`, high dose `0.53–0.74`) and residual divisions exceed `1.0` in 5/12 seeds due to three concrete mechanisms observed in cell-level traces (`antibiotic-dose-bacteria-0.2`):
1. **Geometric `structuralC` shrinkage across generations (`src/sim/world/reproduction.ts:214-228` + spores):** each daughter gets `o.structuralC = 0.46 * parent.structuralC` (or `0.34 *`, and spores get `~1.5%` of parent `structuralC`: e.g. `3.97e-5` vs `2.78e-3`) and never grows `structuralC` back. Because `ChemicalEnvironment.commit()` synthesizes `reduced` at a rate independent of `structuralC`, Gen 2–3 cells (and germinated spores) refill `reserveCanBuild` 2×–70× faster than Gen 1 cells, causing an exponential burst even at `4 × IC50` (`res/str` jumps to `15–28` within 10 s).
2. **Spatial/vertical gradient of `spread()` dosing (`src/sim/lab/presets.ts:521-535`, `src/sim/world.ts:591`):** 61-point injection enters at `z = height * 0.5` (`r <= 340` of `392`). Active cells at `z = 0` or `z = 528.8 µm` experience local `growthMult = 0.25–0.85` instead of the uniform `0.111` expected at `0.20` (`4 × IC50`).
3. **Longer `T50` at `N0 = 6` (`60–62 s`) + `INITIAL_RESERVE_FRACTION = 0.20` + drug decay (`T½ = 90 s`):** over 60 s the drug decays to ~63%, and cells starting with `0.20 * structuralC` reserve complete their first division around `t = 45–50 s`, triggering the small-`structuralC` burst inside the measurement window.
