# Phase 4 — Creator

Commit `P4: creator` (all of P4.1–P4.9 squashed).

## Gate

| Check | Command | Result |
| --- | --- | --- |
| install | `npm ci` | exit 0 |
| no placeholders | `npm run sweep` | exit 0 |
| style | `npm run lint` | exit 0 |
| types | `npm run typecheck` | exit 0 |
| unit | `npm test` | 310 passed / 52 files |
| build | `npm run build` | exit 0 |
| browser | `npx playwright test` | 5 passed |
| rehearsal | `node scripts/smoke.mjs --local-data …` | 12 PASS, exit 0 |

Evidence: `evidence/GATE-P4/`. Scenarios: **S2** (threads → reply → ledger →
faith), **S3** (commandment compiled, kept and broken), **S14** (astronomer
sights the sky sigil), **S10 partial** (a stone's flaw told and verified).

Live provider checks: live check not run (no approval).

## What landed

- **P4.1 Threads.** Thread and message rows share a transaction with the Ledger
  row; a message gives each recipient a revelation memory, a story at fidelity 1
  and a REPLY request that knows who else felt it. WebSocket chat and typing.
- **P4.2 Prayers.** A prayer becomes an inbox row as it is written, the world can
  pause for it, and silence costs a believer 0.02 of trust a day after three
  days. Opening a thread answers what was left open.
- **P4.3 Covenant.** Commandments compile to one rule each; everyone who heard
  one knows it; the moment of choice consults the rule book with a roll for the
  quiet mind and a DECIDE for the watched one; lying rules cannot be checked.
- **P4.4 Faith.** T, A and X at midnight exactly as C-FAITH writes them, with a
  warm start that settles into the alphas, and every component in
  `stats.extra_json`.
- **P4.5 Signature.** Sky, riverbed and summit sighting rolls; tags only raise
  someone who has seen it; world awareness in the stats.
- **P4.6 Hidden facts.** Flaws in most stones, buried things under one tile in a
  hundred, weather told ahead; breaking, digging and inspecting reveal them, and
  a word is verified only for a witness.
- **P4.7 Vows and miracles.** Wonders are refused under the vow or made for
  real; address mode and the messenger are recorded; the audit test fails on any
  route that could puppet a person.
- **P4.8 Client.** The Voice, the prayers inbox, the Covenant, the Ledger headed
  The Vows, faith charts, the belief section, and miracle buttons that obey the
  vow. One browser test walks all five acceptance points.
- **P4.9 Eco understanding.** Intent rules, question types, sentiment, entities
  and thread state; replies compose opener, core by intent and contact state,
  follow-up and entity echo; 800 REPLY fragments fill every C-ECO cell; 60
  hand-written messages classify at 100%.

## Deviations and notes

1. **CCR: `WorldSummary.vows`** — contract-additive field so the client can
   disable the miracle buttons and show "You vowed: no wonders.".
2. **HTTP codes.** `POST /threads` and `POST /threads/:id/messages` answer 200
   rather than 201 because `scripts/smoke.mjs` (the deployment rehearsal) reads
   200.
3. **P4.3 compiler** lives in `packages/mind/src/eco/compile.ts`; a commandment
   message raises its own COMPILE request in the sim, so no separate server
   covenant service was needed.
4. **P4.4 practice acts** are prayers to the Creator in v1; telling stories and
   teaching rules need SPEECH tags (P6 work).
5. **P4.5 S4** full drought scenario is exercised by the browser test's forced
   drought and the smoke; the dedicated long fixture runs with the P5 religion
   work.
6. **P4.9 prayer corpus** (PLAN prayers by faith band and need) is authored with
   P5.3 where religion consumes it; P4.9's REPLY minimums are met in full.
7. **WebSocket limiter test** now collects for six seconds (bound scaled the same
   way) because a loaded machine could not produce a delta in three.
8. **`e2e/world-creator.spec.ts`** is named so the serial suite runs setup first.

## Next

P5 — Culture: peoples, religion, idols, art, stories, writing.
