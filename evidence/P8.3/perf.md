# P8.3 — C-PERF evidence

Dev box: 36 logical CPUs (single-threaded measurements), Node 24.19.0, 2026-12-18.

## Before / after

| C-PERF target | Before (P8.2, a1c1a74) | After | Target | Result |
|---|---|---|---|---|
| Sim, no humans, M map | 203,768 ticks/s (P1 baseline) | 211,589 ticks/s | ≥ 2,400 | PASS |
| Sim, 30 humans + 200 animals, M map, AI excluded | 842 ticks/s (1 trial, chunk 6, 5-day warm-up) | median 5,324 ticks/s (trials 4,791 / 5,324 / 7,183; chunk 6, 5-day warm-up) | ≥ 2,400 | PASS |
| Sim, 300 humans, M map, AI excluded | 35 ticks/s (1 trial, chunk 6, 5-day warm-up) | median 676 ticks/s (trials 676 / 534 / 838; chunk 6, 5-day warm-up) | ≥ 600 | PASS |
| Era 500 years, ≤ 10 peoples (S12) | (no era code changed for perf) | 2,691 ms CPU (S12 seed 1) | < 120 s CPU | PASS |
| WS, 60 s capture at 20× (60 humans) | — | 102 deltas in 60.1 s = 1.70 deltas/s; baseline delta p50 14,923 B, p95 15,233 B, max 15,262 B; max any message 55,032 B | ≤ 5 deltas/s; typical ≤ 64 KB | PASS |
| Server RSS, 3 worlds loaded | — | 320 MiB (327,228 kB) | < 1 GB | PASS |
| DB growth after pruning | — | soak projection 14.71 MB / 100 game years (db 602,112 → 897,024 B over 2 game days at Max, 30 founders); soak RSS 288 MB | < 50 MB / 100 game years | PASS |
| Client long tasks, 20× with 60 humans, 10 s | — | 0 long tasks observed, max 0.0 ms in steady state (Playwright PerformanceObserver) | none > 200 ms | PASS |

The 30- and 300-human trials use `scripts/dev/bench-sim.mjs --humans N --ticks 720 --chunk 6`
(5-game-day warm-up, mind requests drained between chunks as the server does; chunk 6 matches
the server pump's game-hour cadence). Trials are three sequential steady-state windows on the
same simulation; the script asserts the median and prints min/max. Trial-to-trial variance on
the shared box is why the median is used (the 300-human median is 676 ticks/s; individual
trials ranged 534–838).

## Commands and raw logs

- `node scripts/dev/bench-sim.mjs --seed 1 --size M --ticks 20000` → `sim-no-humans.log`
- `node scripts/dev/bench-sim.mjs --humans 30 --animals 200 --ticks 720 --chunk 6` → `sim-30.log`
- `node scripts/dev/bench-sim.mjs --humans 300 --ticks 720 --chunk 6` → `sim-300.log`
- Baseline (P8.2 commit worktree, same script/args, `--trials 1`) → `before-sim-30.log`, `before-sim-300.log`
- `npx vitest run packages/sim/src/era/era.test.ts -t "S12 timing"` → `era.log`
- 60 s WS capture + 3-world RSS (`NODE_ENV=test PORT=3170 ... packages/server/dist/main.js`, 60 humans, speed 3 = 20×) → `ws.log`
- `npx vitest run packages/server/test/soak.test.ts -t "Eco at Max"` → `soak.log`
- `npx playwright test e2e/world-perf.spec.ts` → `client.log`

## What changed (performance)

- C-SOCIAL/C-LOD cooldown now uses the contract per-pair LOD cooldown (FOCAL 36, ACTIVE 144,
  BACKGROUND 432 ticks × pacing m) and disjoint pairing (one active conversation per person),
  instead of a single 36-tick cooldown for every pair (which produced ~35 requests/tick at
  300 humans).
- O(n²)/O(humans)/O(nodes) scans replaced with cached indexes: human spatial grid (spatial.ts),
  node kind lists + distance cache, human id lookup, reverse regard/tie indexes, typed-array
  respect cache, flat social-pair combo table, cached environment/temperature grids, cached
  person/request context and relationship text per tick/version, cached shared words.
- PathFinder: typed-array binary-heap A* with reusable workspaces, generation-stamped
  arrays, precomputed passability/cost/diagonal grids, octile heuristic, numeric cache keys
  and reverse-route reuse.
- Habits/utility: lazy RNG, active-habit-per-minute cache, kine-only ancestor/grief scans,
  spatial teaching/quarrel checks, infant cache, cached node/water queries, no per-tick
  empty-array allocation.
- Salience: non-salience events (memory.write) skipped, discovery reactions only visit the
  discoverer and people who know them via reverse indexes.
- Mind results / lexicon: kept lexicon invariants when people split/merge (member personal
  words drift into the new/target phonology; drift keeps words writable in the inventory).

## Notes

- No C-PERF target was weakened.
- Live paid-AI checks are not part of P8.3; AI was excluded as specified.
