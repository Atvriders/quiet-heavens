# P5.5 Peoples, tension and splits — evidence

Commits: `e2366e0` P5.5: peoples and splits; `8bda426` P5.5: pin the 15-tile site distance in the crafted map.

- `red.log` — groups.test.ts against the pre-P5.5 tree (`23d13f4`): fails to load (groups modules missing).
- `green.log` — full `npm test`: 366 tests / 65 files pass; lint and typecheck clean.
- `mutation.log` — 6 of 6 caught: tension formula weight, site distance 15→10, across-river bonus 20→0, split min adults 2→4, merge threshold 4→2, fork keeping the parent rules.
- `wired.log` — the 11 groups.test.ts tests (tension fixture, crafted-map site search, settlements, merging, S8 split through DECIDE apply, budding, MAX_PEOPLES, lexicon divergence).

Tests (`packages/sim/src/groups/groups.test.ts`, 11):
- **Tension:** 4 adults, 2 devoted >0.5 (p=.5 → 4p(1−p)=1), 2 quarrels/4 adults = 0.5 conflict, 5 food each (scarcity 0.5), crowding 0 → 0.4·1 + 0.3·0.5 + 0.1·0.5 = 0.6.
- **Site search:** crafted map (all grass, settlement at (cx,5), river at cx+10): deterministic, distance ≥ 15, the across-river +20 picks (cx+13, 13) score 50; a same-side tile with the same water bonus scores 30; with no river the tie-break picks (0,0) score 0.
- **Settlements:** first dwelling founds a settlement; a dwelling 13 tiles away founds a second with a NAME job while 11 tiles does not; a settlement with no dwelling for 30 days is abandoned.
- **Merging:** a people of 3 joins the nearest people and its settlements disappear.
- **S8 live part:** forced tension 0.6 for 30 days → one DECIDE `leave_people` to the leader (influence ≥ 0.4); scripted "leave" → `follow_leader` requests; two follow → new people (parentId 1) with a settlement, a forked lexicon (intelligibility < 1), `people.founded` listing leader + 2 followers + the follower's minor child; the daily invariant (everyone belongs to one existing people) holds.
- **Budding:** 32 adults (crowding (32−12)/24 = 0.833), T < 0.45, 60 days → `leave_people`; 29 adults and 31 adults (crowding 0.79) → none. Note: the C-GROUPS formula gives 30 adults crowding 0.75 < 0.8, so the fixture uses 32 adults to clear the crowding threshold.
- **MAX_PEOPLES:** an S island holding 6 peoples never asks even with forced tension.
- **C-LEXICON divergence:** the daughter's sound rules differ from the parent in ≥ 2 of 3; after 3 generations of drift, intelligibility(parent, daughter) < intelligibility(parent, unsplit control).

Implementation: `groups/{tension,siteSearch,split,peoples}.ts`, `lexicon/fork.ts`; state gains `settlements`, `tension`, `forcedTension` (test hook), `pendingSplit`; daily hooks settlements → tension → merge; `applyDecide` handles `leave_people`/`follow_leader`; Eco decide uses `ecoFollowChance` (affinity to leader > chief, kin +20); `applyName` names a people or settlement; `peoplesView` fills settlements and the intelligibility matrix. Migration resolves on the split tick (members move to the site) rather than walking a MIGRATE action — recorded as a simplification for v1.
