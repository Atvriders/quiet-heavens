# GATE-P6 evidence

Fresh clone of `6580c8e` (`P6: murmur`), handoff directory absent.

| Step | Command | Result |
| --- | --- | --- |
| install | `npm ci` | exit 0 |
| no placeholders | `npm run sweep` | exit 0 |
| style | `npm run lint` | exit 0 |
| types | `npm run typecheck` | exit 0 |
| unit | `npm test` | 432 passed / 78 files |
| build | `npm run build` | exit 0 |
| browser | `npx playwright test` | 7 passed |
| rehearsal | `node scripts/smoke.mjs --local-data …` | 15 PASS, exit 0 (step 11 "the Murmur is awake", step 12 "a people exists") |

S5: murmur.test.ts (sim) + server murmur tests + world-murmur.spec.ts.
Live check not run (no approval).
CI: run for 6580c8e (recorded in PROGRESS).
