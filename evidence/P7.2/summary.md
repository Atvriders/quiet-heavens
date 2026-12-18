# P7.2 Era model — evidence

- `red.log` — `packages/sim/src/era/era.test.ts` + `packages/server/src/world/era.test.ts` against `4c26eca`: modules missing / `runEra` unimplemented (2 files failed).
- `green.log` — P7.2 files: 12/12; full `npm test` 451 tests / 82 files; lint, typecheck, sweep clean.
- `mutation-*.log` — 17/17 killed: foodSec wf weight, birth rate, death factor, epidemic ×3, κ decay, μ devShare term, σ* devShare term, σ* murmur-awake term, devShare logistic rate, ϕ growth, ϕ decay, drought day count, split condition, split chance, drift pass removed, idol chance, births island cap.
- `wired.log` — modules, state/snapshot, `Sim.runEra`, server runner/route/ledger/WS/409s.

Tests (10 sim + 2 server):
- **Equations (1e-9):** single people with known aggregates (bands f[3]=10, f[6]=10, m[6]=10, m[9]=10, m[12]=10; κ 0.5, μ 40, σ 20, devShare 0.05, 1 idol, all discoveries, murmur off, memoryDecay on, stream fixed): years 1–5 κ/μ/σ/devShare equal the hand recurrence (r = 0.70, decay 0.7^(1/25); literal Year-1 anchors 0.4929171467875272 / 39.40837174300218 / 18.9 / 0.05229166666666667); every season's foodSec equals the hand weather-table computation; `eraSeasonExpectation` births (λ = fertileF×0.45/4×foodSec×max(0,1−totalPop/K)), deaths (Σ n·hAnnual(mid)/4×(1+2(1−foodSec))×3 epidemic) and popAfter equal hand values to 1e-9; actual pop lands near the expectation.
- **Weather alignment:** 40-year era (seed 3, S): every drought event covers exactly DROUGHT regime days of `weatherDay()` and the union of event days equals the set of drought days in the era's day range.
- **S12 timing:** 500 years from 6 founders (seed 1, M) finish in < 120 s CPU (measured ~2.5 s wall), end with ≥ 2 peoples (observed 9 on seed 1; bounds test pins 2..10), year 501, era.started/era.finished returned, eraFraction cleared, snapshot restore keeps eraEvents/eraModel.
- **Invariants:** 60-year era: checked at every season start (onSeason hook) and every year end — pop ≥ 0, μ ∈ [0,90], σ ≥ 5, devShare ∈ [0,1], band counts ≥ 0, awareness counts ≤ band population.
- **S8 era part:** split at start (seed 12, S): intelligibility [0.975 → 0.966 → 0.958 → 0.949] strictly falls over the 3 drift passes (25/50/75 y); two identical peoples that never split stay exactly 1.0 at every pass.
- **Bounds:** seeds 1–10, 500 years from 6 founders: M ends with 2..10 peoples and total pop ≤ 1.1·K_island (observed 9–10 peoples, pop ~350–375, K≈434); S ends with ≤ 6 peoples and pop ≤ 1.1·K (K≈191); state.people matches aggregates; kIsland pinned.
- **Knowers only:** κ = 0 people keeps κ = 0 and μ = 0 for 100 years (κ·μ = 0 at the end).
- **σ is driven by state:** devShare 0, no Murmur, no age (seed 1, 150 y): σ = 8 + 32·0.9^150 (within 0.01 of 8), never 50; with the Murmur awake (σ* = 16) σ converges to 16.
- **Active age:** ϕ grows as ϕ + 0.03(1−ϕ)κ with κ updated (κ·decay + 0.02ϕ) for 10 years; after the messenger dies ϕ decays 0.98^5.
- **Era religion:** CARVING + no idol: idol gained in 9/10 seeds within 100 years (≥ 7 required; devShare ≥ 0.05, priests ≥ 1); without CARVING, an idol event never precedes a CARVING technology event (10 seeds × 100 y).
- **Server:** runner runEra pauses the world (speed 0), progress fractions strictly rise to 1 (year stamped), tick = 10 years, ledger rows `Era: Year 1–10` + `Era ended: N people`, events persisted, second era continues (Year 11–15), invalid years rejected; HTTP: POST control {fastForwardYears:10} → year 11, running false, eraRunning false; thread post / new thread / miracle while eraRunning → 409 era_running; after era messages work again; 1001 → 400.
