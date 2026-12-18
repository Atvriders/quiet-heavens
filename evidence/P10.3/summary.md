# P10.3 Recant or stand

## What changed
- `persecution.ts`: pure `recantProbability` formula (clamp 0.05–0.95), live `recantChance` (fear from recent emotions, stake, household non-follower, trust, faith, relic stub), `rollEcoRecant` on the religion stream (recant → flee p0.15 → stand), `resolveRecantOrStand` recant/stand/flee effects:
  - recant: `recanted` follower status + `follower.changed`, removed from tally/done, property spared, walks to deity site and offers food, devotion +0.2, witnesses' respect for P +5, memory importance 9, `recantedUntilTick` blocks following for 1 year in `followChance`/`setFollowerStatus`.
  - stand: stays follower, respect +10 from every other follower, memory importance 9, `recantPenalty` +0.15 lowers the next p_recant.
  - flee: moves to the messenger's household (and to the messenger), stays follower, memory importance 9.
- Marking now issues DECIDE `recant_or_stand` for FOCAL/ACTIVE (with `pRecant`), otherwise resolves the Eco roll on the religion stream (`Eco` engine also has the recant branch); `applyDecide` handles the decision.
- Chronicle/publicLog entries for recant, persecution list/mark/burn/end; server Ledger rows for persecution events and `persecution.recanted`; `Human` adds additive `recantedUntilTick`, `recantPenalty`, `relicHeld` stub.

## Tests
- `recant.test.ts` 6 tests: formula table + religion stream (recant/flee/stand), recant effects + property spared + 1y block, stand effects + next p_recant −0.15, flee household, relic −0.2, direct resolution; S18 completed (2 tests) with ≥1 recant, ≥1 stand, dwelling burn, followers count falls.
- Mutation: dropping the −0.15 stand penalty fails `standing keeps them a follower and lowers their next p_recant` (`mutation-stand.log`); restored.
- Full suite 554 passed / 108 files; typecheck/lint/build green; `eco:check` 4,762 fragments, 0 violations.
