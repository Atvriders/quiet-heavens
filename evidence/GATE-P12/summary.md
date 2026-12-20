# GATE-P12 summary

Fresh clone of `~/quiet-heavens` at squashed commit `3371c71` (`P12: world, not
people`), 2026-12-19/20.

| Check | Result |
| --- | --- |
| `npm ci` | exit 0 |
| `npm run sweep` | 705 tracked files, 0 violations |
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | 648 passed / 138 files |
| `npm run build` | exit 0 |
| `npm run e2e` | 20 passed (3.4 m), including locked readability both viewports |
| `npm run eco:check` | 0 violations; 5,968 fragments; records CS 1804 / REFLECT 253 / REACT 198 / PLAN 216 / REPLY 30 / MURMUR_PLAN 90 / DECIDE 10 / CHRONICLE 2 |
| r3 dump | react-line 11 / react-memory 11 / decide-reason 6 / chronicle 9 |
| S22–S29 | 8 files / 8 tests passed (no s30.test.ts in tree) |
| `/api/health.features` | includes `interventions`, `herald`, `kingdom` |
| locked files | 20/20 byte-identical (`cmp`) |

CI run <https://github.com/Atvriders/quiet-heavens/actions/runs/50566789205>
— **SUCCESS** (verify with `eco:check`, image, compose-smoke; 2026-12-20
01:47:26–01:56:47 UTC). Raw logs are gitignored `*.log` files in this folder;
structured `health-features.json` and `locked-cmp.log` are alongside. See
`PHASE_REPORT_P12.md` for the full gate report.
