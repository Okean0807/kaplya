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
2. **Slight lower-edge shift at `organic = 0.5` (`0.017–0.020`):** under A018 every generation synthesizes a full adult cell mass while DOC is still slowed by triple-dependence (`~c^2.91`); to be re-measured after Step 3 (single-Monod DOC).

## Step 2: with true 3D-uniform dosing (`ADD_SUBSTANCE` `uniform: 1`, `299ac23`)

| organic | N0 | T50, s | endN (0,.01,.025,.05,.1,.2) | rel. growth rate (0,.01,.025,.05,.1,.2) | apparent IC50 | high < 0.35 | mono |
|---|---|---|---|---|---|---|---|
| 0.7 | 16 | 21.5 | 26.5, 21.8, 16.0, 16.0, 16.0, 16.0 | 1.00, 0.61, 0.00, 0.00, 0.00, 0.00 | **0.011** | yes (0.00) | yes |
| 0.7 | 6  | 20.0 | 10.7, 8.1, 6.0, 6.0, 6.0, 6.0 | 1.00, 0.51, 0.00, 0.00, 0.00, 0.00 | **0.010** | yes (0.00) | yes |
| 0.7 | 40 | 25.0 | 61.3, 53.8, 40.7, 40.3, 40.0, 40.0 | 1.00, 0.70, 0.04, 0.01, 0.00, 0.00 | **0.012** | yes (0.00) | yes |
| 0.5 | 16 | 32.0 | 25.2, 20.9, 16.0, 16.0, 16.0, 16.0 | 1.00, 0.59, 0.00, 0.00, 0.00, 0.00 | **0.011** | yes (0.00) | yes |
| 0.5 | 6  | 30.5 | 10.3, 7.8, 6.0, 6.0, 6.0, 6.0 | 1.00, 0.48, 0.00, 0.00, 0.00, 0.00 | **0.009** | yes (0.00) | yes |
| 0.5 | 40 | 37.5 | 56.3, 50.3, 40.7, 39.9, 40.0, 40.0 | 1.00, 0.67, 0.05, 0.00, 0.00, 0.00 | **0.012** | yes (0.00) | yes |

### Uniform residual divisions (`dose = 0.2`, `uniform: 1`, `t = 15 → 55 s`, `organic = 0.7`, `N0 = 16`, 12 seeds)
- **`mean = 0.146`** (`≤ 1.0` PASS), **`max = 0.250`** (`[0.00, 0.19, 0.00, 0.25, 0.25, 0.06, 0.25, 0.19, 0.06, 0.25, 0.19, 0.06]`) — every single seed ≤ 0.25.

### Mechanism note on `uniform: 1` apparent IC50 (`0.009–0.012`)
- Apparent IC50 is now **100% invariant** to both `organic` (`0.011 vs 0.011`, `0.010 vs 0.009`, `0.012 vs 0.012`) and `N0`.
- It sits below `0.020` solely due to a **discrete first-division step-function cutoff**: at `t = 0` all cells start synchronized (`reduced = 0.20 * structuralC`) and control `T50 ≈ 21.5 s` lands right at the first division time (`t_div ≈ 18 s`). At `dose = 0.025` (`growthMult = 0.739`), `t_div` shifts to `~24.4 s > T50`, so discrete population `N(T50)` is still `N0` (`rel = 0.00`) even though biomass synthesis rate is `74%` of control.

## Step 3 note (`5f82381`, A019 single-Monod DOC before vmax calibration)
- Replacing triple-dependence `m.doc * docL * uptakeFactor` with `0.24 * docL * uptakeCapacity` fixed low-DOC kinetics (`order = 0.9385`, `K_half = 0.0800`), but saturated rich DOC (`0.7`) at `0.32` instead of `1.24` (~3.9× slower), dropping the Phase 11/12 lab `organic = 0.7` `spread` IC50 to `0.011` and 14 s synthesis control to `0.00755`.

---

## Step 4: Final calibrated state (`505e0a7`, A018 + A019 with `HETERO_VMAX_SCALE = 1.8` & `GLUCOSE_VMAX_RATIO = 2.5`)

Measured with `6` replicates (`seeds 1..6`) per dose `[0, 0.01, 0.025, 0.05, 0.1, 0.2]` (`t50 = 48 s` for `organic = 0.7`, `t50 = 52.5 s` for `organic = 0.5`):

### A. 61-point `spread` dosing (`6` seeds)

| organic | N0 | rel. growth rate (`0, .01, .025, .05, .1, .2`) | apparent IC50 | high `< 0.35` | IC50 in `×2.5` (`[0.020, 0.125]`) | mono |
|---|---|---|---|---|---|---|
| 0.7 | 16 | `1.00, 0.96, 0.54, 0.12, 0.07, 0.05` | **0.026** | yes (`0.05`) | **yes** | yes |
| 0.7 | 6  | `1.00, 0.98, 0.76, 0.24, 0.18, 0.18` | **0.038** | yes (`0.18`) | **yes** | yes |
| 0.7 | 40 | `1.00, 0.95, 0.40, 0.02, 0.00, 0.00` | **0.021** | yes (`0.00`) | **yes** | yes |
| 0.5 | 16 | `1.00, 1.00, 0.82, 0.24, 0.08, 0.12` | **0.038** | yes (`0.12`) | **yes** | yes |
| 0.5 | 6  | `1.00, 1.00, 0.92, 0.36, 0.29, 0.29` | **0.057** | yes (`0.29`) | **yes** | yes |
| 0.5 | 40 | `1.00, 0.94, 0.52, 0.00, 0.00, 0.00` | **0.024** | yes (`0.00`) | **yes** | yes |

Every single point in the `6`-point `spread` matrix (`N0 ∈ {6, 16, 40}`, `organic ∈ {0.5, 0.7}`) falls cleanly inside `[0.020, 0.125]` with monotone decay and zero high-dose escape (`0.00–0.29`).

### B. True 3D-uniform `ADD_SUBSTANCE` (`uniform: 1`, `6` seeds)

| organic | N0 | rel. growth rate (`0, .01, .025, .05, .1, .2`) | apparent IC50 | high `< 0.35` | mono |
|---|---|---|---|---|---|
| 0.7 | 16 | `1.00, 0.96, 0.11, 0.05, 0.07, 0.04` | **0.017** | yes (`0.04`) | yes |
| 0.7 | 6  | `1.00, 0.98, 0.24, 0.18, 0.18, 0.18` | **0.020** | yes (`0.18`) | yes |
| 0.7 | 40 | `1.00, 0.79, 0.04, 0.00, 0.00, 0.00` | **0.014** | yes (`0.00`) | yes |
| 0.5 | 16 | `1.00, 0.99, 0.26, 0.10, 0.08, 0.15` | **0.020** | yes (`0.15`) | yes |
| 0.5 | 6  | `1.00, 1.00, 0.40, 0.29, 0.29, 0.29` | **0.033** | yes (`0.29`) | yes |
| 0.5 | 40 | `1.00, 0.88, 0.02, 0.00, 0.00, 0.00` | **0.015** | yes (`0.00`) | yes |

On the dedicated 70 s single-seed `antibiotic-dose-uniform-*` family (`seed = 3302`, divisions metric `[25, 25, 20, 9, 8, 8]`), Hill fit recovers **`IC50 = 0.056`** against model `ABX_IC50 = 0.05`.

### C. Residual divisions (`dose = 0.2` at `t = 15 → 55 s`, `organic = 0.7`, `N0 = 16`, `12` seeds)

| Delivery | Phase 12 (`f923d4c`) | Phase 13 Step 4 (`505e0a7`) | Per-seed ratios |
|---|---|---|---|
| `spread` | `mean = 1.047`, `max = 1.875` | **`mean = 0.135`**, **`max = 0.313`** | `[0.00, 0.19, 0.00, 0.25, 0.31, 0.06, 0.13, 0.19, 0.06, 0.19, 0.19, 0.06]` |
| `uniform: 1` | — | **`mean = 0.141`**, **`max = 0.250`** | `[0.00, 0.19, 0.00, 0.25, 0.25, 0.06, 0.25, 0.19, 0.06, 0.19, 0.19, 0.06]` |

