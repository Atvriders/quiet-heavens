# Phase report: P0 Foundation

**Date:** 2026-12-10 · **Commit:** `972bc0b` (squashed `P0: foundation`) · **Push:** `master` → `Atvriders/quiet-heavens`

## Tasks done (with evidence)

| Task | What | Evidence |
|---|---|---|
| P0.1 | npm-workspace monorepo (5 packages), tsconfig/eslint/prettier/vitest, lint scoped to `packages/sim/src` | `evidence/P0.1/{red,green,mutation}.log` |
| P0.2 | `@qh/contracts`: verbatim time/rng/sigil, world/human/actions/social/culture/covenant/belief/mind/events/settings/api/ws types, 118-concept lexicon | `evidence/P0.2/{red,green,mutation}.log` |
| P0.3 | server core: config, JSON log with redaction, `node:sqlite` wrapper, C-DB migration, secret key (0600), AES-256-GCM secrets, build info, health | `evidence/P0.3/{red,green}.log` |
| P0.4 | setup code, scrypt passphrase, sessions, setup/auth/settings routes, origin check, security headers, CLI | `evidence/P0.4/{red,green}.log` |
| P0.5 | React shell: C-THEME, setup wizard, login, worlds, settings (six preset cards), static serving, Playwright + axe | `evidence/P0.5/{red,green,wired}.log` |
| P0.6 | Dockerfile, compose (verbatim), `.dockerignore`, five deploy guards with planted offenders, secret sweep with self-test | `evidence/P0.6/{green,mutation}.log` |
| P0.7 | CI workflow (verbatim), `scripts/smoke.mjs` with feature gating, `ci/smoke-features.txt`, smokeFeatures test, local production rehearsal | `evidence/P0.7/{green,rehearsal}.log` |
| GATE-P0 | fresh clone gate: npm ci, sweep, lint, typecheck, test, build, e2e, compose config, rehearsal | `evidence/GATE-P0/gate.log` |

## Gate results (fresh clone `/tmp/qh-gate-p0`)

- `npm ci` — 0
- `npm run sweep` — `sweep: 156 tracked files, 0 violation(s)`
- `npm run lint` — 0
- `npm run typecheck` — 0
- `npm test` — 26 files, 115 tests passed
- `npm run build` — 0
- `npm run e2e` — 1 test passed (setup → worlds → logout/login → settings key → axe contrast → no key in any response)
- `docker-compose config --quiet` — 0
- local production rehearsal (`smoke.mjs --local-data`, health → setup → settings → status → restart/re-login → log hygiene) — `SMOKE OK`

## Contract extensions / deviations / disagreements

- **Agreement with the kit, recorded:** `GET /api/status` and `GET /api/worlds` exist in P0 as truthful stubs (`worlds: []`, AI status derived from settings) because the client shell and `smoke.mjs` call them before P1/P3. They are replaced by real ones in P1.3/P3.2 respectively.
- **Deviation:** the smoke's local mode needs a real restart to match O-SMOKE. It kills only a PID passed with `--server-pid` (a process the operator started), never a foreign process.
- **Test-time build:** `boot.test.ts` and `cli.test.ts` run the built server, while CI runs `npm test` before `npm run build`; both now share `ensureServerBuild()` (a lock file), so the build happens once.
- No contract type was changed; no hash or golden was re-pinned.

## Decisions (design §18)

- Router: a 40-line history-API router instead of a dependency; client tests are e2e only.
- `SettingsStore` keeps the write-only key out of the stored AI settings row; P0.4's deep-scan test caught the leak once and now pins it.
- The server binds `127.0.0.1` outside production and `0.0.0.0` under `NODE_ENV=production` (the container).

## Blockers

None.

## Push and CI

- Push: `972bc0b` → `origin/master` (first push, repo created public with the builder token).
- CI: see `PROGRESS.md` "Pushes and CI" for the run URL and result. The gate row becomes `done` when the run is green.

## Owner actions opened

- Make the GHCR package public after the first image push (Profile → Packages → quiet-heavens → Package settings → Change visibility → Public).
