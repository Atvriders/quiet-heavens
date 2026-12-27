# Gate on commit 54cfd15

Only sweep, lint, typecheck, test, build, e2e, eco, live, so this is not the whole gate; a fresh clone, made by `codex/gate.mjs` in 7.2 minutes: **passed**.

| Check | Result | |
|---|---|---|
| `npm ci` | passed |  |
| `npm run sweep` | passed | 986 tracked files, 0 violation(s) |
| `npm run lint` | passed |  |
| `npm run typecheck` | passed |  |
| `npm test` | passed, with a second run | 1 failed, 1143 passed (1144) in 226 files |
| `npm run build` | passed |  |
| `npm run eco:check` | passed | 16224 written lines, 0 broken rules |
| `npm run e2e` | passed | 44 browser tests passed |
| `live.mjs` | passed | 6 of 6 checks ok |

Failed beside the other checks and passed in a second run by itself:

- npm test: × P7.6 performance soak > C-PERF row 1 (AI excluded): a 30-person seeded world steps at >= 2,400 ticks/s 2141ms; ✓ P8.1 security hardening > redacts provider keys from a thrown error response and from the log  916ms; ✓ P8.1 security hardening > every registered route error path returns and logs no planted key  517ms; FAIL  |@qh/server| test/soak.test.ts > P7.6 performance soak > C-PERF row 1 (AI e
