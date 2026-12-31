# P15.9 — All of it together: notes on the ten worlds

Every number below comes from a saved file in this folder, unless it says the
full P15.9 run measured it again. Times and tables were made on
`round7-simulation` in the quiet-heavens-simulation repository.

## The probe

`probe.txt`: **109 of 109 checks hold** (188 s), including all C-MATTERS,
C-DIARY, C-ERRAND, C-ATTITUDE, C-TELL, C-LIKING, C-GROUNDWORK, C-LINES,
C-QUARREL, C-FORETOLD, C-WORKS, C-DEAL, C-ADVICE and C-GOSSIP checks from the
earlier tasks. The report on the ten worlds is the task's own run of
`probe.mjs`; the full task repeats it.

## The balance after 200 days

`balance-200.txt` / `balance-200.json`: **IN BALANCE**, 142 s. Rules:

- 3 to 8 quarrels per 100 grown people in 10 days: **3.6** (ok)
- at least 70 of 100 quarrels made up within 20 days: **462 of 523** (ok)
- at most 1 fight per 100 grown people in 10 days: **0.00** (ok)
- at most 6 more rivals per 100 grown people: **+2.3** (ok)
- at least nine tenths of the friendships: **99 %** (ok)
- as many people, within 5 of 100: **101.3 %** (ok)

| World | grown | quarrels/100 in 10d | about | made up in 20d | fights | friendships (start) | rivals (start) | people (start) |
|---|---|---|---|---|---|---|---|---|
| S6-60 | 67 | 7.4 | food 58, love 29, work 8 | 87 of 91 | 0 | 560 (497) | 4 (1) | 110 (110) |
| S8-60 | 93 | 1.5 | work 8, food 14, love 5 | 21 of 25 | 0 | 700 (795) | 3 (1) | 150 (152) |
| M3-60 | 90 | 2.0 | work 13, food 20, love 3 | 30 of 36 | 0 | 1161 (1889) | 3 (5) | 189 (182) |
| M5-60 | 99 | 2.5 | work 7, food 36, love 6 | 39 of 44 | 0 | 849 (855) | 2 (0) | 183 (183) |
| M6-60 | 68 | 4.7 | work 6, food 7, love 50 | 54 of 60 | 0 | 676 (655) | 3 (3) | 133 (130) |
| S2-120 | 111 | 2.5 | work 3, food 12, love 42 | 46 of 54 | 0 | 440 (446) | 2 (1) | 150 (150) |
| S3-120 | 131 | 6.4 | work 6, food 130, love 31 | 126 of 152 | 0 | 1245 (1197) | 18 (5) | 176 (168) |
| S12-120 | 111 | 2.6 | work 7, food 14, love 37 | 52 of 54 | 0 | 485 (507) | 1 (2) | 165 (166) |
| small10 | 6 | 5.0 | food 3, love 3 | 6 of 6 | 0 | 44 (44) | 0 (0) | 12 (12) |
| small11 | 6 | 0.8 | food 1 | 1 of 1 | 0 | 45 (41) | 0 (0) | 13 (12) |

## The active ten worlds over 200 days

`worlds-200.txt` / `worlds-200.json` (265 s): the same ten worlds played with
announcements and deals: every 10 days 20 people are told either
`It will rain tomorrow.` or `A storm is coming.`, and a deal is opened with a
task and a wonder on alternating sides (`If you gather wood today, I will keep
the wolves away.` with `w.wonder('turn_wolves')`). Announcements, quarrels,
make-ups, rivals, deals, news, answers and the most common sentence were
counted.

| World | announced | quarrels (causes) | made up | rivals (new/end) | announcements came/didn't | deals kept/broken | news max/day (total, days) | answers | most common sentence |
|---|---|---|---|---|---|---|---|---|---|
| S6-60 | 400 | 56 (work 2, food 14, love 40) | 49 | 4/4 | 80/300 | 59/120 | 25 (2807, 200) | 62558 | is that so (564, 0.90%) |
| S8-60 | 400 | 36 (work 5, food 25, love 6) | 26 | 3/3 | 80/300 | 78/142 | 27 (2805, 200) | 63766 | is that so (568, 0.89%) |
| M3-60 | 400 | 36 (work 4, food 32) | 29 | 3/2 | 120/259 | 77/126 | 25 (2485, 200) | 58882 | it was about time (700, 1.19%) |
| M5-60 | 400 | 68 (work 12, food 45, love 11) | 52 | 5/4 | 60/320 | 78/139 | 28 (2490, 200) | 63871 | and that's all that happened (546, 0.85%) |
| M6-60 | 400 | 58 (love 37, work 2, food 19) | 48 | 4/3 | 80/300 | 66/127 | 27 (2597, 200) | 58829 | it was about time (621, 1.06%) |
| S2-120 | 400 | 79 (work 1, food 38, love 40) | 63 | 9/9 | 20/360 | 80/147 | 32 (3052, 200) | 65862 | and that's all that happened (748, 1.14%) |
| S3-120 | 400 | 183 (food 136, love 44, work 3) | 160 | 13/13 | 60/320 | 77/113 | 36 (4402, 200) | 81511 | have you heard (1238, 1.52%) |
| S12-120 | 400 | 55 (work 6, food 22, love 27) | 52 | 3/3 | 20/360 | 78/147 | 26 (2961, 200) | 69822 | and that's all that happened (742, 1.06%) |
| small10 | 120 | 3 (food 3) | 3 | 0/0 | 6/108 | 3/8 | 11 (638, 188) | 23708 | it was about time (236, 1.00%) |
| small11 | 120 | 1 (food 1) | 1 | 0/0 | 18/96 | 2/12 | 10 (484, 173) | 17482 | it was about time (172, 0.98%) |

Last line of the file: **No sentence stands in more than one in fifty answers:
true (worst 1.52% of answers; 1.18% of sentences).** Everyone falls out for
more than one reason in the grown worlds, announcements come true and do not,
deals carry on in the world and news reaches people by word of mouth.

## Worlds saved by older versions and small or strange worlds

- `old-worlds.json`: worlds of versions **1.0.0, 1.5.0, 2.0.0 and 2.1.1** (from
  the same base world, late fields stripped per version) each loaded, ran 20
  days (2898 ticks), answered **2530 / 2554 / 2554 / 2554** mind requests,
  restored and reported **`ok: true`, `missing: []`**; 109 old humans, 103
  living, restored tick 1039842 each.
- `old-worlds-server-test.txt`: the server's old-world flood test
  (`worlds from versions 1.0.0 to 2.0.0`) passed 1 test (6 skipped).
- `strange-worlds.txt` (a scratch Vitest file, deleted afterwards): four
  people live, answer and reopen (alive 4, events 2213, reopened 4); only
  children live (4 humans, 1005 events, reply "Pip. I can say it backwards.");
  a haven and an empty world (havenAlive 4, 1567 events, havenAgain 4, empty
  humans 0, 41 events, tick 2880); a time skip with an open quarrel, deal,
  announcement and half-built temple (`tieOpen true`, `dealTaken true`,
  `foretoldOpen 1`, `templeProgress 40`, 38 skip events, 4225 after events,
  tick 20160, reopened 22, alive 12). All four tests passed.

## Speed, and what remains unsolved

`evidence/P15.9/speed.txt` (latest saved run, 8-day 300 people, 8-day M6-60,
6-day S3-120; limit at most 8 % slower than the start version):

- **300 people: 3180 ms vs 2859 ms (+11 %) — FAIL (known and not solved)**
- M6-60: 2682 ms vs 2657 ms (+1 %) — ok
- S3-120: 2566 ms vs 2398 ms (+7 %) — ok

Honest attempts to fix the 300-person scene (each measured with `speed.mjs`
and all kept behaviour identical, checked on the 300, M6-60 and S3-120 event
counts against HEAD):

1. Rewrote `quarrelsHourly` to precompute food/pang/work/voice facts and avoid
   the per-pair `causeOf` lookups. HEAD: ~3457 ms; after fixing two semantics
   slips (work direction and free-love tie condition) and preserving exact
   event streams: ~3241 ms. The quarantine itself now costs ~50 ms in the 8-day
   300 world (profile samples 245/16203); the rest is the world trajectory
   diverging because the 81 quarrels calls draw from `state.rng.social`
   (which mobs, errands, canon and flood decisions also draw from), so a
   different trajectory does more path/work/needs ticks. With `quarrelsHourly`
   disabled the same build measured ~3079 ms vs start ~2927 ms (+5 %), so the
   quarantine's direct work is only a small part.
2. Reused typed scratch arrays in `quarrelsHourly`, lazy diary facts, memoised
   fond lists, direct `regardsFrom` scans instead of `tieNeighbors`; cut the
   hourly function to the ~50 ms above.
3. Replaced `respectOf` cache invalidation on every mind relationship change
   with incremental `adjustRespect` updates; M6/S3 mind scenes improved enough
   to pass (+1 % and +7 %).
4. Optimised A* pathfinding (inline heap, no closures, cached coordinates,
   interior-neighbour offsets, cached finder per world). An indexed
   decrease-key heap made the isolated 1200-query benchmark 23 % faster but
   changed equal-cost tie paths and the world's deterministic events, so it
   was rejected.
5. Optimised environment-grid rebuilds (re-compare marked features instead of
   clearing large grids every tick), `storesOf` early exit, discovery
   triggers indexed by kind, last-state caches for day/temp/human/tie/regard/
   node grids, dense node cell arrays, scratch coordinate arrays in
   `tickAction`, and mind `matches`/slot checks. These moved 300 people from
   about +18 % to +11 % and kept M6/S3 under +8 %, but did not close the last
   ~3 % (about 90 ms) in 300 people.
6. One more generic option was tested and rejected: changing the A* heap order
   changes the deterministic world (memory.write 59940 vs 62298, argued 8 vs 7,
   different ties); behaviour preservation was kept as the higher rule.

The P15.9 task therefore records the speed check as **known and not solved**
with these measurements; the code itself is behaviour-preserving and passes
the probe, judge, balance, old/small worlds and unit suites.

## Documentation and other changes

- `docs/design/01-design.md`: appended section 23, "Round 7: people who
  answer", with the measured-result paragraph filled from this folder.
- `docs/design/02-contracts.md`: appended the P15.9 note that no rule, shape
  or number changed in P15.9 and pointing at these measurements.
- `docs/design/03-prompts.md`: unchanged (no prompt/corpus lines were changed
  in P15.9; the corpus line files and matters cells are those committed in
  P15.8).
- Copies of the three design docs were synced to
  the handoff docs folder and compared with `cmp`.
- Performance-only source edits in P15.9: `packages/sim/src/social/quarrel.ts`
  (behaviour preserved against HEAD on 300/M6/S3), `relationships.ts`,
  `humansIndex.ts`, `nodesIndex.ts`, `needs.ts`, `spatial.ts`, `tick.ts`,
  `actions.ts`, `path.ts`, `pathCache.ts`, `utility.ts`, `sim.ts`,
  `tech/discoveries.ts`, `talk/diary.ts`, `history/records.ts`,
  `mind/apply.ts`, `writing/copy.ts`, `groups/kingdom.ts`,
  `packages/mind/src/eco/engine.ts` and `select.ts`.
