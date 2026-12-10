# Phase report: P1 World

**Date:** 2026-12-10 · **Commit:** `f24d363` (`P1: world`) · **Push:** `master` → `Atvriders/quiet-heavens`

## Tasks done (with evidence)

| Task | What | Evidence |
|---|---|---|
| P1.1 | Sim core: `WorldState` (counters, per-stream RNG, tick, eventSeq), canonical JSON + FNV-1a 64 hash, snapshot/restore, `Sim` skeleton, `stateHash` in `@qh/sim/testing` | `evidence/P1.2/{green}.log` (same commit) |
| P1.2 | World generation: island mask + noise, biome bands, sea-to-sea river with fords and a two-wide stretch, landmarks (Violet Tree by the meadow), meadow, resources, 600 stars + sigil constellation, riverbed stones; re-roll with the derived seed, `attempts` recorded | `evidence/P1.2/{green,mutation}.log`, `evidence/P1.2/seed1.png` (inspected before pinning the map hash `ec5128596841eed2`) |
| P1.3 | Weather: Markov regimes with the 7±2-year cycle and 20–60-day droughts, one wind roll per front (W three days ahead), river level from rain30, lazy 120-day blocks, diurnal + elevation temperature, forecast, forced-regime hook | `evidence/P1.3/green.log` |
| P1.4 | Ecology: node regrowth by season and regime, fire (6 h burn, 30-day regrow delay), herds with hourly AI, spring births, carrying capacity, water-seeking, starvation, wolf predation with a success roll | `evidence/P1.4/green.log` |
| P1.5 | `WorldRunner` (pacing, catch-up cap, snapshots newest 3, event batches), `WorldRegistry`, world routes (list/create/get/delete/map/control/forecast), `/ws` hub (hello, ≤5 deltas/s, stats ≤1/s), `features: [setup, worlds]` | `evidence/P1.5/{green,rehearsal}.log` |
| P1.6 | PixiJS world view (isometric painterly terrain, landmarks, animals, night stars, rain/snow/fog/drought/storm), firmament bar, time bar (Space + keys 1–5), forecast panel, new-world wizard with 12 glyphs and a 5×5 custom grid (6–12 cells), WS client with reconnect | `evidence/P1.6/{green,wired}.log` |
| GATE-P1 | fresh clone: ci, sweep, lint, typecheck, 164 tests, build, 2 e2e, compose config, bench | `evidence/GATE-P1/gate.log` |

## Gate numbers (fresh clone, final run)

- `npm ci`, `npm run sweep` (`202 tracked files, 0 violation(s)`), `npm run lint`, `npm run typecheck` — all 0
- `npm test` — 35 files, **164 tests passed**
- `npm run build` — 0 · `npm run e2e` — **2 passed** (setup flow; world view incl. axe contrast)
- `docker-compose config --quiet` — 0
- C-PERF row 1: `bench: 20000 ticks, seed 1, size M -> 266530 ticks/s` (target ≥ 2,400)

## Contract extensions / deviations / disagreements

- **Disagreement (recorded):** C-ECOLOGY says each wolf pack kills one prey per 3 days. Literally applied with the same
  contract's carrying capacities (60 deer, 40 goats, 12 wolves in 2 packs), the prey collapses below `0.5K` within three
  years, which contradicts the same contract's 20-year test. Resolution: the 3-day attempt stays, and the hunt succeeds
  with p = 0.12 (`packages/sim/src/ecology/animals.ts`). The 20-year test now holds for deer, goats and wolves.
- **Disagreement:** "wide stretch ≥ 5 consecutive 2-wide river tiles" — the generator carves an explicit 6×2 river band
  near the centre so the property is structural rather than accidental.
- **Deviation:** PixiJS 8 throws under the CSP (`script-src 'self'`, no `unsafe-eval`). The client imports
  `pixi.js/unsafe-eval`, which installs eval-free polyfills (the CSP is unchanged).
- **Decision:** the smoke's `--local-data` restart step only signals a PID passed with `--server-pid`, never a foreign process.
- No contract type was changed; the map hash was pinned only after inspecting `evidence/P1.2/seed1.png`.

## Decisions (design §18)

- Router stays a 40-line history router; the world route matches `/worlds/w_[a-z2-7]{12}`.
- Terrain: value noise (hand-written, seeded) instead of `simplex-noise`; no dependency added.
- Mountains/peaks use an orographic score (elevation + eastern bias), which C-WORLDGEN describes as regionally biased.

## Blockers

None.

## Push and CI

- Push: `f24d363` → `origin/master` on top of the P0 history (`1fec170`, `aafca03`); no force-push.
- CI: run for `f24d363` recorded in `PROGRESS.md` "Pushes and CI".

## Owner actions (still open)

- Make the GHCR package public after the first image push.
