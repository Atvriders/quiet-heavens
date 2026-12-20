# P12.6 — Kingdoms (C-KINGDOM 1–5)

Implemented kingdoms, succession, divine right, servants, temple tribute, missionaries and hunts.

## What was built

- **Contracts/state:** `king` role (ROLES, roleWeight 1.2); `KingdomState` (king, claim, store, servant people, feuds); `HuntState`; `PeopleState.kingId/divineRight/chiefSuccessionCount/lastChiefId/servantToKingdomId`; `Human.servantUntilTick`; `BeliefState.claimDevotions`; `state.kingdoms` / `state.hunts` initialized and snapshotted.
- **A kingdom:** `checkKingdoms` founds when population ≥ 60, `noteChiefChange` recorded two parent→child chiefly passings (wired into `recomputeRoles`), and a founder's tomb exists; chief becomes `king` (roleWeight 1.2), `kingdom.founded`, optional NAME job; `kingdomSuccessionDaily` passes the crown to the king's eldest living child. Divine right set when the entombed founder heard the voice; `followChance` halves subjects' p_follow unless the king follows.
- **Servants:** neighbour people within 25 tiles with population < 0.4× kingdom and kingdom foodSecurity < 0.5 or a feud → king DECIDE `make_servants` (Eco p 0.02/day, P-DECIDE r3 text). Accepted → all neighbour adults `status='servant'`, affinity to kingdom people −20, gathered food/wood/stone go to `kingdom.store` (addItem/addItemForce redirect), servants skip exodus/migration, `made_servants`; servitude ends when kingdom population < 30.
- **Tribute:** at spring day 1 a priest with pride ≥ 0.5, max devotion ≥ 0.7 and a perceived `fear` whisper in the last 30 days gets DECIDE `take_tribute` (Eco p 0.3); accepted takes one 16–25 adult from the poorest household with a young adult to the temple as `temple_servant`, unharmed, `taken_to_serve`, witnesses gain fear, household grieves (memory tags grief, emotionBias).
- **Missionaries:** at each season start kings/priests whose claim differs from another people's main claim (faith mean ≥ 30) get DECIDE `send_missionary` (Eco p 0.05/season); accepted sends an adult with devotion ≥ 0.6 to the target main settlement to preach (`missionary_preached`), listeners gain +0.05 devotion to the deity or claim (p by affinity), current-messenger followers untouched.
- **Hunts:** preaching messenger within 10 tiles of a king's settlement → king DECIDE `hunt_fugitive` (Eco p 0.5); accepted starts a 30-day hunt with up to 6 loyal searchers; each day households within 6 tiles of the last sighting and known followers' households are punished p 0.3 (adults servants for one season, `household_punished`); followers/sympathisers get DECIDE `hide_messenger` (Eco p = clamp(0.2 + 0.4·affinity/100 + 0.2·faith/100, 0, 0.9)), hiding skips the day's find; ends `found` (messenger becomes a servant at the king's settlement, not killed), `timeout` after 30 days, or `king_dead` (`hunt.ended`).
- **P-DECIDE rows:** aligned denounce/rescue payloads with docs/03-prompts (denounce options `denounce/listen/say_nothing`, rescue options `rescue/stay_back`, exact question texts); added Eco branches for all five kingdom decisions.
- **Tests:** `kingdom.test.ts` (5 tests) and S26/S27/S28 scenario tests; red first saved (the 5 unit tests red against missing mechanics).

## Evidence

| Check | Result | Log |
| --- | --- | --- |
| Red first | kingdom.test 5 failed / 5 (missing functions/events) | `red.log` |
| Targeted green | 4 files passed, 8/8 tests (kingdom 5 + S26/S27/S28) | `green.log` |
| Full suite | 136 files passed, 642/642 tests | `full-test.log` |
| Typecheck | clean | `typecheck.log` |
| Lint | clean | `lint.log` |

## Notes / contract extensions

- `king` added to `ROLES` (COMPILE golden updated for the role list); `Human.status` extended with `free`; `KingdomState`/`HuntState` and the listed People/Human/Belief fields are additive (ext: r3 C-KINGDOM).
- "Feud" is represented by `KingdomState.feuds` (no existing feud system); scarcity triggers naturally from food inventory.
- Missionary affinity probability used: `clamp(0.5 + affinity/200, 0, 1)`; claim for kings is the house claim when divineRight (else main deity/house), for priests the main deity.
- Rescue/denounce payload option ids updated to the P-DECIDE table; P12.5 tests still green.
