# P5.3 Religion — evidence

Commits: `501326e` P5.3: religion (with `cde853d` test: raise the default timeout to 30s for load-sensitive suites).

- `red.log` — `religion.test.ts` against the pre-P5.3 tree (worktree at `cde853d`): fails to load (religion modules missing).
- `green.log` — full `npm test`: 351 tests / 64 files pass; lint and typecheck clean.
- `mutation.log` — 5 of 5 caught: idol flaw mapping, WORSHIP 0.05→0.10, rain_within never fulfilled, ancestor needs 4 prayers, devotion leaking into faith.
- `wired.log` — the 8 `religion.test.ts` tests (CARVE action → artifact.made + NAME request → deity.born → WORSHIP action → pin; prophecy daily resolution; ancestor prayers; S10 BREAK → revelation.verified).

Tests (`packages/sim/src/religion/religion.test.ts`, 8):
- **S6:** CARVE (stone 4 + stone_knife, 24 ticks) → `artifact.made`; NAME request carries `artifactId` and `nearRiver`; the Eco NAME result with domain `river` → `deity.born`; artifact.deityId set; WORSHIP action (+0.05 devotion); map pin label `first idol · Year 1`.
- Far-from-river idol: NAME with null domain → sim's religion stream picks `sun|stone|sky`.
- **Prophecy:** claimed on a day with a front in 2 days → `prophecy.resolved {fulfilled:true}` at dueTick; witnesses devotion +0.1, respect +10. False claim (dry window) → respect 50→35, devotion 0.2→0.15.
- **Ancestors:** entombed person, mean respect 80, 3 distinct pray-ers → ancestor deity (one only); respect 69 → none.
- **Devotion doesn't touch Creator faith:** two identical runs, one with devotion 0.9 → identical faith rows and ledger.
- **S10 full:** the stone's flaw `a crack runs from its upper left to its centre` maps to the idol's `a crack runs inside from the left shoulder to the heart`; the Creator tells the messenger-to-be with the fact attached; BREAK on the artifact → `revelation.verified` and trust +0.3.

Implementation: `religion/{deities,devotion,worship,offerings,priests,prophecy,ancestors}.ts`; state gains `artifacts`, `deities`, `prophecies`, `ancestorPrayers`, `habitRolls`, counter `prophecy`; `TargetRef` gains `artifact`; actions CARVE/WORSHIP/OFFER/PROPHESY/PRAY/BREAK wired; habits `worship_morning`, `worship_evening`, `offering`, `ancestor_prayer` with a once-per-day/window roll gate; `applyName` creates a deity for an idol; Eco NAME marks river idols; `views.pins()` + `PinView` contract (additive); devotion decays 0.005/day and children inherit 0.5× parents' mean at 12.

Note: `vitest.config.ts` now sets `testTimeout: 30_000` (two route tests were timing out at 5 s under the parallel suite; same class as the earlier S1 flake; assertions unchanged).
