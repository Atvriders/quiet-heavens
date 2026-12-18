# GATE-P9 summary

Fresh clone of `~/quiet-heavens` at final gate HEAD `d47eb76` (`P9: polish echo
frame grammar`; squashed phase commit `857e74b` `P9: honest Eco and readable UI`
and one wording fix-forward), handoff directory absent.

| Step | Command | Result |
|---|---|---|
| install | `npm ci` | exit 0 (`npm-ci.log`) |
| no placeholders | `npm run sweep` | 601 tracked files, 0 violations (`sweep.log`) |
| style | `npm run lint` | exit 0 (`lint.log`) |
| types | `npm run typecheck` | exit 0 (`typecheck.log`) |
| unit | `npm test` | 526 passed / 103 files (`unit.log`); all locked tests green |
| build | `npm run build` | exit 0 (`build.log`) |
| Eco corpus gate | `npm run eco:check` | exit 0; 4,746 corpus fragments; 0 violations; all required kinds present — CONVERSE_SCENE 2240, REPLY 30, PLAN 216, MURMUR_PLAN 90, REFLECT 253, REACT 147, DECIDE 4, CHRONICLE 1 (`eco-check.log`) |
| browser | `npm run e2e` | 17 passed (`e2e.log`), including locked readability at 1280×800 and 1440×900 and all axe/keyboard/reduced-motion/focus checks |

Locked-file `cmp` against `~/quiet-heavens-handoff/round2/locked/`: check-lines.mjs,
check-lines.test.ts, creator-messages-heldout.yaml, heldout-intents.test.ts,
readability.spec.ts all exit 0 (byte-identical).

C-ECO numbers measured in this gate (`eco-check.log`, never gamed):
- grounding: conversation 78.9% (2240 lines), replies 100% (30) — PASS
- understanding: 100% fixtures (60/60), entity mentions 100% (15/15) — PASS
- consistency: Spearman 0.980 (118 observations) — PASS
- pacing: on 3871 ms / off 485 ms with typing indicator — PASS (from P9.2/P9.3 measured run; see `evidence/P9.2/`)
- **Known failures (C-ECO-R2 §4 after 3 recorded corpus-growth rounds):** distinct-2 0.102 (2,754 / 27,107 bigrams) < 0.6; repetition 8 per-person repeats across 5 people, 24.47% repeated anywhere. Documented in `evidence/P9.2/attempts.md` and PROGRESS Known failures.

30 sample lines copied from the fresh-clone `eco:check` dump are in
`PHASE_REPORT_P9.md`.
