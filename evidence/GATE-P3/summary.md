# GATE-P3 evidence

Fresh clone of this repository at the P3 head, no handoff files present.

| Step | Command | Result |
| --- | --- | --- |
| install | `npm ci` | exit 0 |
| no placeholders | `npm run sweep` | exit 0 |
| style | `npm run lint` | exit 0 |
| types | `npm run typecheck` | exit 0 |
| unit | `npm test` | 277 passed / 48 files |
| build | `npm run build` | exit 0 |
| browser specs | `npx playwright test` | 4 passed |
| production rehearsal | `node scripts/smoke.mjs --local-data …` | 12 PASS, exit 0 |

S1 (Eco runs three days, no spend) proves in `packages/server/src/ai/s1.test.ts`.
S15 (kill mid-write loses nothing) proves in `packages/mind/src/governor/governor.test.ts`.
Live provider checks: live check not run (no approval).
