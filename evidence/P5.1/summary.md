# P5.1 Building, farming and herding (full) — evidence

Commits: `bd2e3b9` crops, `b777402` C-STRUCTURES table + decay, `2af1a64` granary spoilage, `0fcc29b` fords flood + raft CROSS, `e71a28f` builder-ticks (hut 30, two builders 15), `2e20771` REPAIR 10%/tick worked, `00db11b` crops test + wired test.

- `red.log` — the four P5.1 test files run against the pre-P5.1 tree (worktree at `373148f`): 4 files failed / 5 tests failed, 3 passed (`crops.ts` did not exist yet; decay, raft, hut timing failures).
- `green.log` — full `npm test` after the last change: 325 tests / 61 files pass; lint and typecheck clean.
- `mutation.log` — 7 of 7 mutations caught:
  - M1 hut work 30 → 60 (construct.test)
  - M2 lean_to decay 1 → 0.5 (decay.test)
  - M3 CROP_DAYS 40 → 30 (crops.test; the test pins calendar day 44 not ripe / day 45 ripe)
  - M4 drought yield ×0.3 → ×0.5 (crops.test)
  - M5 granary 6 days → 3 (decay.test granary case)
  - M6 raft no longer opens a flooded ford (raft.test)
  - M7 REPAIR 10% → 5% per tick (decay.test repair case)
- `wired.log` — `packages/sim/src/build/wired.test.ts`: the utility AI picks BUILD for a cold person without a shelter and the lean-to is built in 6 builder-ticks; PLANT through the action table, the real `sim.step` overnight daily tick ripens the field on day 45 (40 days after planting), and HARVEST through the action table brings in the crop yield for that day's regime.

Contract points covered:
- Hut: requires HUT knowledge + materials; 30 builder-ticks one builder, 15 ticks two builders (`construct.test.ts`); materials paid once.
- Crops: planted spring day 5, harvestable day 45 (not day 44), 20 normal / 6 drought / 30 wet, winter kills, one grain per planting (`crops.test.ts`).
- Decay: lean_to 1%/day collapses after 100 days; hut 0.3%/day; REPAIR +10%/tick (`decay.test.ts`).
- Raft: built raft on a river tile within 2 tiles allows CROSS when the ford floods (riverLevel ≥ 0.85) (`raft.test.ts`).
- Granary: meat/fish keep 6 days instead of 3 within 3 tiles of a built granary (`decay.test.ts`, `life.ts`).
- C-STRUCTURES kinds and numbers: `packages/sim/src/build/basic.ts` (`granary`, `temple` added).

Note: the first four P5.1 commits were carried to `origin/master` by the 2026-12-17 CI fix-forward push (`c416e90`); the remaining three are local until GATE-P5.
