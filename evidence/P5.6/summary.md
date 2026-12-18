# P5.6 Mobs — evidence

Commits: `ff46dc7` P5.6: mobs; `ced1f4e` P5.6: use the dispersal constant in defence; pin the 36-tick timeout.

- `red.log` — mob.test.ts against the pre-P5.6 tree (`8bda426`): fails to load (mob modules missing).
- `green.log` — full `npm test`: 370 tests / 66 files pass; lint and typecheck clean.
- `mutation.log` — 6 of 6 caught: form at 6 members, defend chance halved respect, disperse below 2, timeout 72 ticks, Eco join 0.6→0.5, stone hit 0.35→0.5.
- `wired.log` — the 4 mob.test.ts tests.

Tests (`packages/sim/src/mob/mob.test.ts`, 4):
- **S13:** priest INCITEs the messenger (INCITE action) → `mob.incited`, 7 DECIDE `join_mob`; 5 join → `mob.formed` (5 members); father (kin of the target, mean respect 80, recomputed) DEFENDs (DEFEND action) → 5 DECIDE `defend_mob` with `joinChance` 0.2 (= 1 − 80/100); 3 refuse → 2 members < 3 → `mob.dispersed {reason:'defended'}`.
- **Eco join rule:** 0 when affinity(P) − affinity(V) ≤ 20, 0 when > 20 without anger/devotion, 0.6 with anger in today's tags, 0.6 with devotion > 0.5 to the inciter's deity.
- **Timeout:** a 4-member mob whose target has fled stays active for 35 ticks and disperses at 36 ticks (6 game hours) with reason `timeout`.
- **Stones:** hit rate over 1,000 throws within 3σ of 0.35; a stoning kill records `human.died` with cause `violence`.

Implementation: `mob/{incite,mob,defend}.ts`; state gains `mobs` and `pendingMob`; `mobTick` runs each sim tick (timeout, <3 dispersal, members close in and THROW_STONE with p 0.5); INCITE/DEFEND/THROW_STONE completion cases; THROW_STONE and DEFEND minStage adolescent per C-ACTION; `applyDecide` handles `join_mob`/`defend_mob`; Eco decide uses `ecoFollowChance`/`joinChance`; `views.mobs`. THROW_STONE: hit p 0.35, damage 5–20, consumes one stone.
