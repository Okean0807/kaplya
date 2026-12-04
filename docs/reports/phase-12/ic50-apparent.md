# Apparent IC50, lab bacterial dose-response (Phase 12, item 1)

Protocol: uniform spread dose at t=0, metric = specific growth rate ln(N(T50)/N(0))/T50, T50 = control reaches 50% of its max,
12 seeds (1..12), doses 0..0.2. Unit-test IC50 = 0.05; limit x2.5 = 0.125. Nothing loosened.

| organic (energy stock) | inoculum N0 | T50, s | rel. growth rate at doses 0,.01,.025,.05,.1,.2 | apparent IC50 | monotone |
|---|---|---|---|---|---|
| 0.7 | 16 | 22.1 | 1.00 .96 1.03 .92 .60 .25 | 0.123 | yes |
| 0.7 | 6  | 41.4 | 1.00 .99 .99 .91 .65 .35 | 0.142 | yes |
| 0.7 | 40 | 20.7 | 1.00 .97 1.13 .95 .71 .25 | 0.139 | no (tol 0.1) |
| 0.5 | 16 | 28.3 | 1.00 .85 .76 .82 .36 .20 | 0.082 | yes |

Earlier 4-seed run: organic 0.4 N0 16 non-monotone (IC50 0.056), organic 0.25 control collapses (no growth).
Old lab protocol (centre pulse, final division count): ~0.17.
