# GATE-P8 evidence

Fresh clone of `5857f65` (`P8.7: version 1.0.0`, pre-squash tip of P8.3–P8.7;
squashed to the pushed release commit), handoff directory absent from the clone.
No private data, keys, or `.env` were present in the clone.

| Step | Command | Result |
| --- | --- | --- |
| install | `npm ci` | exit 0 |
| no placeholders | `npm run sweep` | exit 0 — 570 tracked files, 0 violations |
| style | `npm run lint` | exit 0 |
| types | `npm run typecheck` | exit 0 |
| unit | `npm test` | 501 passed / 96 files (62.8 s) |
| build | `npm run build` | exit 0 |
| browser | `npm run e2e` | 15 passed (2.5 m), including production CSP, axe, perf 20×/60 humans (0 long tasks > 200 ms) |
| rehearsal | `node scripts/smoke.mjs --base http://127.0.0.1:3160 --local-data <tmp> --server-pid <pid> --restart-cmd <production server> --log-file <log>` | 16 PASS, exit 0 (`SMOKE OK`; steps 01–15 + 18: health, all 8 features, setup, settings, world, humans, 2 game days, plan, Creator reply, Murmur awake, people, ten years fast-forward, status, restart/re-login local, log hygiene) |

Production rehearsal ran `NODE_ENV=production` from `packages/server/dist/main.js`
with a clean temp `DATA_DIR`. `/api/health` returned
`{"name":"quiet-heavens","version":"1.0.0","features":["setup","worlds","humans","minds","creator","murmur","culture","ages"]}`.

P8 checks covered in the fresh clone: C-ECO quality evidence `evidence/P8.6/quality.md`;
C-PERF evidence `evidence/P8.3/perf.md`; docs commands test in `scripts/docs.test.ts`;
all 16 acceptance scenarios are automated in the unit/e2e suites (mapping in
`FINAL_REPORT.md`). Paid live acceptance and blind check: not run (no approval).
Release tag: see `FINAL_REPORT.md` / PROGRESS.

Logs: `npm-ci.log`, `sweep.log`, `lint.log`, `typecheck.log`, `unit.log`,
`build.log`, `e2e.log`, `smoke.log` (ignored build logs kept in this directory).
