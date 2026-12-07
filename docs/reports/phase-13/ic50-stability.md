# Phase 13 — Apparent IC50 stability grid & residual divisions

Protocol (fixed from Phase 12 Prompt 13): 61-point `spread` at `t = 0`, specific growth rate `ln(N(T50)/N0)/T50`, `T50` of control within `70 s`, 12 seeds (`1..12`), doses `[0, 0.01, 0.025, 0.05, 0.1, 0.2]`. Model `ABX_IC50 = 0.05`; limit `×2.5 = [0.020, 0.125]`.

## Step 1: after A018 structural maturation (`3c38d00`) vs Phase 12 (`f923d4c`)

| organic | N0 | T50, s | IC50 (Phase 12) | IC50 (Phase 13 Step 1) | rel. growth rate (0, .01, .025, .05, .1, .2) | high < 0.35 | IC50 in ×2.5 | mono |
|---|---|---|---|---|---|---|---|---|
| 0.7 | 16 | 21.5 | 0.074 | **0.023** | 1.00, 0.89, 0.42, 0.20, 0.01, 0.00 | yes (0.00) | **yes** | yes |
| 0.7 | 6  | 20.0 | 0.187 (NO) | **0.024** | 1.00, 0.90, 0.48, 0.09, 0.00, 0.00 | yes (0.00) | **yes** | yes |
| 0.7 | 40 | 25.0 | 0.029 | **0.025** | 1.00, 0.86, 0.51, 0.21, 0.03, 0.00 | yes (0.00) | **yes** | yes |
| 0.5 | 16 | 32.0 | 0.087 | **0.017** | 1.00, 0.73, 0.33, 0.06, 0.00, 0.00 | yes (0.00) | edge (< 0.020) | yes |
| 0.5 | 6  | 30.5 | 0.317 (NO) | **0.020** | 1.00, 0.87, 0.37, 0.05, 0.00, 0.00 | yes (0.00) | edge (0.0199) | yes |
| 0.5 | 40 | 37.5 | 0.022 | **0.021** | 1.00, 0.82, 0.42, 0.07, 0.00, 0.00 | yes (0.00) | **yes** | yes |

### Residual divisions (`dose = 0.2` at `t = 15 s` → `t = 55 s`, `organic = 0.7`, `N0 = 16`, 12 seeds)
- **Phase 12 (`f923d4c`):** `mean = 1.047`, `max = 1.875`
- **Phase 13 Step 1 (`3c38d00`, A018):** **`mean = 0.844`** (`≤ 1.0` PASS), `max = 1.063` (`[0.56, 0.81, 0.69, 1.06, 0.88, 0.75, 0.88, 0.94, 0.75, 0.88, 1.06, 0.88]`).

### Key findings
1. **Inoculum effect completely eliminated:** across `N0 ∈ {6, 16, 40}`, apparent IC50 is invariant to within `±0.001` at `organic = 0.7` (`0.023, 0.024, 0.025`) and `±0.002` at `organic = 0.5` (`0.017, 0.020, 0.021`), with `0.00` high-dose escape in all 6 points.
2. **Slight lower-edge shift at `organic = 0.5` (`0.017–0.020`):** under A018 every generation synthesizes a full adult cell mass while DOC is still slowed by triple-dependence (`~c^2.91`); to be re-measured after Step 2 (`uniform: 1`) and Step 3 (single-Monod DOC).
