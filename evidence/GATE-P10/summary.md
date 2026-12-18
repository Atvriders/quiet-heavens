# GATE-P10 summary

Fresh clone of `~/quiet-heavens` at `fb14f03` (`P10.7: client, corpus and prompts`;
phase commits P10.1–P10.7), handoff directory absent. Logs in `evidence/GATE-P10/`.

| Step | Command | Result |
|---|---|---|
| install | `npm ci` | exit 0 (`npm-ci.log`) |
| no placeholders | `npm run sweep` | 631 tracked files, 0 violations (`sweep.log`) |
| style | `npm run lint` | exit 0 (`lint.log`) |
| types | `npm run typecheck` | exit 0 (`typecheck.log`) |
| unit | `npm test` | 580 passed / 115 files (`unit.log`); S17–S21 included and green |
| build | `npm run build` | exit 0 (`build.log`) |
| Eco corpus gate | `npm run eco:check` | exit 0; 4,986 fragments; 0 violations; CONVERSE_SCENE 2240, REFLECT 253, REACT 165 (includes r2 event classes), PLAN 216, REPLY 30, MURMUR_PLAN 90, DECIDE 4, CHRONICLE 1 (`eco-check.log`) |
| browser | `npm run e2e` | 18 passed (`e2e.log`), including locked readability at 1280×800 and 1440×900, all axe/keyboard/reduced-motion/focus checks, and `world-pressure.spec.ts` |
| smoke features | `/api/health.features` source + `ci/smoke-features.txt` + smokeFeatures test | `persecution` and `haven` listed in both; test 3 passed (`features.log`) |

Locked-file `cmp` against `~/quiet-heavens-handoff/round2/locked/`: check-lines.mjs,
check-lines.test.ts, creator-messages-heldout.yaml, heldout-intents.test.ts and
readability.spec.ts all exit 0 (`locked-cmp.log`).

S17–S21 are present and green in `unit.log`: `contest.test.ts` 6 + `s17.test.ts` 1,
`persecution.test.ts` 12 + `recant.test.ts` 6 + `s18.test.ts` 2, `exodus.test.ts` 7 +
`s19.test.ts` 1, `relics.test.ts` 5 + `s20.test.ts` 1, `havens.test.ts` 5 +
`s21.test.ts` 1.

C-ECO known failures remain recorded honestly in PROGRESS Known failures
(variety distinct-2 < 0.6; repetition metrics) and were not gamed; fresh gate dump:
0 check-lines violations, 1,146 r2-provenanced records.
