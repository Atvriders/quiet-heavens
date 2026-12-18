# CI fix-forward gate (2026-12-17)

Commits pushed: `c0eb4e2` fix(ci): copy scripts/ into the image build, `c416e90` test: give S1 a load-safe wall-clock timeout (carries the four local P5.1 commits `bd2e3b9`, `b777402`, `2af1a64`, `0fcc29b`).

## Docker build context (the fix)

Reproduced the Dockerfile build stage file set in `/tmp/qh-docker-ctx` (package.json, package-lock.json, tsconfig.base.json, packages/ minus node_modules/dist, scripts/):

- `npm ci` -> 0 (`ci.log`)
- `npm run build` -> 0 (`build.log`)
- mutation: `scripts/` removed, `packages/mind/dist` removed -> build exit 1, fails at `node ../../scripts/copy-corpus.mjs` (`build-noscripts.log`)
- restored -> build exit 0 (`build-restored.log`)

## Fresh clone `/tmp/qh-gate-ci2` (head `c416e90`)

- npm ci -> 0, sweep -> 0, lint -> 0, typecheck -> 0
- `npm test` -> 319 passed / 59 files (`ci2-test.log`)
- `npm run build` -> 0 (`ci2-build.log`)
- `npx playwright test` -> 5 passed (`ci2-e2e.log`)
- smoke rehearsal on :3160 with a fresh data dir -> 12 PASS, SMOKE OK (`ci2-smoke.log`, `ci2-server.log`)

## Flake found and fixed while gating

First fresh clone (`/tmp/qh-gate-ci`, head `c0eb4e2`) ran the suite twice and S1 timed out both times at ~5.18 s under the parallel runner (passes alone in 1.9 s: `s1-rerun.log`). Cause: wall-clock simulation test with the default 5 s timeout; every other wall-clock server test already sets `20_000`. Fix: explicit `20_000` timeout on the S1 `it`, assertions untouched (`c416e90`). Evidence: `test.log`, `test-rerun.log`, `s1-rerun.log`.

Also stopped a leftover gate-P4 server (pid 1162624, cwd `/tmp/qh-gate-p4`) that still held port 3160 from the P4 gate.
