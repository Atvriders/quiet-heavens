# GATE-P4 evidence

Fresh clone of the pushed P4 head, handoff directory absent.

| Step | Command | Result |
| --- | --- | --- |
| install | `npm ci` | exit 0 |
| no placeholders | `npm run sweep` | exit 0 |
| style | `npm run lint` | exit 0 |
| types | `npm run typecheck` | exit 0 |
| unit | `npm test` | 310 passed / 52 files |
| build | `npm run build` | exit 0 |
| browser | `npx playwright test` | 5 passed |
| rehearsal | `node scripts/smoke.mjs --local-data …` | 12 PASS, exit 0 (step 10 "the Creator got a reply") |

S2: threads/reply/ledger/faith chain in `packages/server/src/creator/threads.test.ts` and `faith.test.ts`.
S3: covenant compile and compliance in `packages/server/src/creator/covenant.test.ts`.
S10 (partial): `packages/sim/src/facts/facts.test.ts`.
S14: `packages/sim/src/metrics/awareness.test.ts`.
Live provider checks: live check not run (no approval).
