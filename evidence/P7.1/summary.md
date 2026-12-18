# P7.1 Messenger mode and ages — evidence

- `red.log` — `packages/sim/src/ages/ages.test.ts` + `packages/server/src/creator/messenger.test.ts` against HEAD `3609a37`: all 7 fail (modules missing).
- `green.log` — P7.1 files: 7/7 pass; full `npm test`: 439 tests / 80 files; `npm run lint`, `npm run typecheck` clean (`sweep.log`).
- Mutations — 10/10 killed (see `mutation-*.log`): no active-age guard, index frozen, no 50-year end, mode switch leaves age open, death leaves age open, followChance faith weight 0.2→0.1, reject chance 0.3→0.6, no FOCAL DECIDE, follow_messenger not applied, chooseMessenger silent on bad result.
- `wired.log` — modules, sim wiring, apply/utility/actions, routes, features/smoke list.

Tests (6 sim + 1 server):
- **S9 preach:** messenger chosen (age 0), second selection refused (`SimError('messenger_already_chosen')`), `messenger.chosen` event; `preach` reaches listeners within 6 tiles (age ≥ 12) only; each listener hears the story (memory true, fromId speaker) and emits `preaching.heard`; FOCAL listener stays 'heard' awaiting DECIDE, background listeners roll follower/rejecter/undecided; followersCount matches living followers.
- **Eco probability:** followChance formula pinned (0.15 + 0.3·1 + 0.2·1 + 0.2·1 − 0.2·0.5 = 0.75); 2,000-trial empirical rate of `rollEcoFollow` within 3σ of the formula (p = 0.36 case); high chance rolls ≥ 1 follower among 20 listeners.
- **Irreversibility:** snapshot save/restore keeps the age state; a second selection after restore is still refused; messenger death ends the age (endTick set, messenger cleared) and a new selection starts age index 1; 50-year age end (AGE_LENGTH_TICKS) ends the age; switching messenger → anyone ends the age as well.
- **Server S9:** POST address-mode messenger; thread to unreachable person 409 `not_reachable`; choose messenger 200 → age view; ledger row messenger.chosen; second choice 409 `messenger_already_chosen`; thread with the non-messenger 409, with the messenger 200; preach then `views.stats().followers` equals the manual living-follower count.
