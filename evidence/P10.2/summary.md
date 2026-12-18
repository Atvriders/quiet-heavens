# P10.2 Persecution: the tally, marked doors, burnings (C-PERSECUTION)

## What changed
- Contracts ext r2: `Persecution` interface, actions `MARK_DOOR`/`BURN`, `FollowerStatus` `'recanted'`, round-2 events (`persecution.list/marked/burned/ended`, `exodus.*`, `relic.made`, `haven.granted`), `make_it_cost` tactic enum.
- Sim `religion/persecution.ts`: 30/60-day offering windows (`offerAt` log) and ≤0.6× trigger + ≥3 followers within 30; priest/chief EcO chance 0.05 (0.1 after perceived `make_it_cost` within 7 days) only with pride ≥0.4 or recent anger; FOCAL/ACTIVE DECIDE `persecute`; COUNTING counter by affinity (no counter, no tally); stake-ordered targets (3 dwelling + 2 raft/pen/granary + non-follower household + 2 role, ties id); up to 4 adult devotees (devotion ≥0.5, affinity ≥20, nearest); mark at 22:00 (one/night, fear emotion, importance-8 memory, DECIDE `recant_or_stand`, witness fear log); two nights later BURN best structure (dwelling > raft > pen > granary) requiring FIRE, collapse to 0 / stored items lost / REACT salience 8 within 10 / witnesses logged; kin defender (affinity ≥60) defend p0.3 + delay p0.5; first-follower/ferryman mob p0.5; all four end reasons; fear halves p_follow for 60 days in `followChance`.
- `actions.ts` `MARK_DOOR`/`BURN` specs and completions; Eco/apply `persecute` decisions; sim daily/hourly hooks; `StructureState.storage` additive; state logs; first-follower tracking; Murmur `make_it_cost` targeting and 16 new written whisper fragments (`whisper.yaml` 9 tactics × 4 situations).
- `prompts` golden `compile.txt` updated only for the two new action kinds (schema extension).

## Tests
- Red: `evidence/P10.2/p10.2-red2.log` — initial implementation failures (8/12) before fixes; `p10.2-typecheck-red.log` compile fixes.
- Green: `persecution.test.ts` 12 tests + `s18.test.ts` 1 test + Murmur tests (21); full suite 547 passed / 107 files; typecheck/lint/build clean; `eco:check` 4,762 fragments, 0 violations.
