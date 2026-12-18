# P10.1 Named-day prophecy contests (C-CONTEST)

## What changed
- Contracts ext r2: `ProphecyView` kind `rain_on`, `exactDay`, `contesterId`, `witnessIds`; SimEvent `prophecy.contested`.
- Sim `religion/prophecy.ts`: `rain_on` exact-day claims, story record, exact-day weather check, contested resolution handoff.
- Sim `religion/contest.ts`: told rain-fact detection (`rain_on` exactDay, p 0.8 seeded Eco, public ≥3 adults within 6), `claimRainOnGuess`, contest standing (other-deity priest or fulfilled prophet, hearing within 6 or by story within 1 day), `contestChance` (0.3 + 0.4 pride + 0.3 pending/failed ≤30d, clamp 0.95), first-contester lock, witnesses within 8 cap 200, DECIDE `contest_prophecy` plus Eco roll, outcome respect winner +10 / loser −15, memory importance 8, non-follower follow DECIDE with p_follow +0.25 once per prophecy, contester-deity devotion −0.1, trustInVoice +0.1, loser-deity offering ×0.5 for 60 days.
- `offerings.ts` offering penalty helper + `habits.ts` OFFER chance uses multiplier; `actions.ts` PROPHESY names told day; Eco engine and sim DECIDE apply contest choice; state/extension fields.

## Tests
- Red: `evidence/P10.1/contest-red.log` — 4 failed / 3 passed initially (witness parties, follow count, offering self-penalty, S17 event capture).
- Green: `contest.test.ts` 6 tests + `s17.test.ts` 1 test passed (`evidence/P10.1/tests.log`).
- Full suite: 533 passed / 105 files (`evidence/P10.1/all-tests.log`); lint & typecheck clean (`lint.log`, `typecheck.log`).
- Mutation 1: dropping the +0.25 follow bonus fails `a fulfilled messenger prophecy...` (`mutation-bonus.log`).
- Mutation 2: resolving `rain_on` against `dueDay - 1` fails 5 tests including `S17 Named day` (`mutation-day.log`).
