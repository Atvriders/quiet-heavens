# GATE-P7 evidence

Fresh clone of `1c3cc80` (pre-squash tip of P7.1–P7.8 + C-HABITS registry fix;
squashed to pushed commit `58763aa`), handoff directory absent from the clone.

| Step | Command | Result |
| --- | --- | --- |
| install | `npm ci` | exit 0 |
| no placeholders | `npm run sweep` | exit 0 |
| style | `npm run lint` | exit 0 |
| types | `npm run typecheck` | exit 0 |
| unit | `npm test` | 493 passed / 93 files |
| build | `npm run build` | exit 0 |
| browser | `npx playwright test` | 9 passed (1.3m) |
| rehearsal | `node scripts/smoke.mjs --local-data …` | 16 PASS, exit 0 (steps 01–15, 18; step 13 "ten years passed") |
| soak | `node scripts/dev/soak.mjs --server --seed 1 --founders 30 --days 3` | 480 ticks in 8.2 s, 58.7 ticks/s, pop 30, db 655,360 B, RSS 265 MB |
| habits | `habits.registry.test.ts` | exact 22 C-HABITS ids (checked in built dist) |

S9: `ages.test.ts` + server `messenger.test.ts` + `world-ages.spec.ts`.
S12: `era.test.ts`, `rematerialize.test.ts` 30-day sweep, server `s16.test.ts`.
S16: `packages/server/test/s16.test.ts` (3 tests: real SIGKILL replay + reuse
with one provider call, in-process replay/reuse, 1x pacing/cadence).
Live check not run (no approval).
CI run: 50226879481 for `58763aa` (see LIVE_STATUS / PROGRESS when complete).
