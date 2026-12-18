# GATE-P5 evidence

Fresh clone of `45e38ca` (`P5: culture`), handoff directory absent.

| Step | Command | Result |
| --- | --- | --- |
| install | `npm ci` | exit 0 |
| no placeholders | `npm run sweep` | exit 0 |
| style | `npm run lint` | exit 0 |
| types | `npm run typecheck` | exit 0 |
| unit | `npm test` | 389 passed / 69 files (first run: 1 wall-clock flake in mindService.test.ts, passed on retry) |
| build | `npm run build` | exit 0 |
| browser | `npx playwright test` | 6 passed |
| rehearsal | `node scripts/smoke.mjs --local-data …` | 14 PASS, exit 0 (step 12 "a people exists") |

S6: religion.test.ts · S7 fidelity: story.test.ts · S8: groups.test.ts ·
S10 full: religion.test.ts · S11: writing.test.ts · S13: mob.test.ts.
Live check not run (no approval).
CI: https://github.com/Atvriders/quiet-heavens/actions/runs/50190963334
