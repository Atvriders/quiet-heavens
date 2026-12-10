# P0 Foundation: Implementation Plan

> **For agentic workers (DeepSeek):**
> - Do the tasks in the order of `docs/plans/00-INDEX.md`, each with the standard task loop (START_HERE §3.2). When a task is done, start the next one immediately.
> - **Never stop here.** No task, gate, report or push in this plan is a stopping point (START_HERE RULE 0). The phase gate at the end is a step: run it, squash, push, write the phase report, then go straight on to P1.1.
> - If something blocks a task, follow START_HERE §3.5 and keep going.
> - Track progress in `PROGRESS.md`. The checkboxes below are the steps.
> - "Tests" lists test names and their key assertions. Write them first, and save the failing run.

**Goal:** A repo whose CI builds, tests and pushes a multi-arch GHCR image. The image boots with zero configuration, prints a one-time setup code, accepts first-run setup in the browser (passphrase plus AI settings, keys encrypted), and passes the compose smoke test.

**Architecture:** An npm-workspace monorepo with five packages (C-STACK). In this phase only `contracts`, `server` and a minimal `client` have real code; `sim` and `mind` are empty stubs that export nothing yet.

**Tech stack:** Node 24, TypeScript 5.8+, Fastify 5, `node:sqlite`, React 19 + Vite 7, Vitest 3, Playwright, Docker Buildx, GitHub Actions.

**Spec:**
- `docs/02-contracts.md`: C-STACK, C-RULES, C-TIME, C-RNG, C-SIGIL, C-SETTINGS, C-DB, C-API (setup, auth, settings, health), C-THEME, C-STRINGS
- `docs/04-ops.md`: all sections
- `docs/01-design.md` §15

## Global constraints
- **No `.env`, `env_file` or `${…}`.** Secrets exist only in `/data` (owner rule; O-* intro).
- **Allowed environment variables:** `process.env` reads only `PORT`, `DATA_DIR`, `NODE_ENV`, `QH_TEST_*` (test only) and `QH_GIT_SHA` (build script only).
- **Files marked verbatim** in the contract or ops docs are copied exactly.
- **Ports:** dev 3060, e2e and rehearsal 3160, Vite 5180. Never touch another project's ports (START_HERE §2).
- **Package names:** `@qh/contracts`, `@qh/sim`, `@qh/mind`, `@qh/server`, `@qh/client`. Everything is ESM.

## Review focus (failure modes no single test owns; each has a pinning test in its task)
1. **A secret leaks into a response or log.** Pinned by the P0.4 deep-scan test, which asserts that no response JSON contains `apiKey` or the key text.
2. **A deploy guard that can't fail.** Every guard has a planted-offender test (P0.6).
3. **A setup code that stays usable after setup**, or setup that can be redone. Pinned by the P0.4 tests `setup twice → 409` and `setup-code.txt deleted`.
4. **A mismatch between the smoke test and the server's features.** Pinned by `smokeFeatures.test.ts` (P0.7).
5. **`node:sqlite` unavailable in the image's Node version**, or its ExperimentalWarning turning into an error. Pinned by the P0.3 boot test running `dist/main.js` under `--disable-warning`.

---

### Task P0.1: Workspace and tooling

**Files:**
- Create the root files: `package.json`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc`, `vitest.config.ts`, `.gitignore`, `LICENSE` (MIT, holder "Atvriders"), `README.md` (stub: name plus "see docs/design").
- Copy the kit's `docs/01–04` and `docs/plans/*` into `docs/design/`, removing any local filesystem paths.
- Per package `packages/{contracts,sim,mind,server,client}`: `package.json` (name, `"type":"module"`, exports per C-STACK, scripts `build`, `typecheck`), `tsconfig.json`, and `src/index.ts` (`export {};` for now).
- Test: `packages/contracts/src/workspace.test.ts`. Lint self-test: `scripts/lint-selftest.test.ts`.

**Interfaces:** Produces the root scripts `lint`, `typecheck`, `test`, `build`, `e2e`, `dev`, `sweep` (exact names, C-STACK).

- [ ] **Tests:**
  - `workspace.test.ts › every @qh package resolves through the vitest alias`: `await import('@qh/contracts')` etc. resolve without throwing.
  - `lint-selftest.test.ts › sim determinism rule fires`: lint the fixture text `const x = Math.random(); Date.now(); performance.now(); import fs from 'node:fs';` as if it were at `packages/sim/src/fixture.ts`, using the ESLint Node API. The error count must be ≥ 4. The same text at `packages/server/src/fixture.ts` gives 0 determinism errors.
- [ ] **Implement:**
  - In `eslint.config.js`, scope `no-restricted-globals` (`Date`, `performance`, `setTimeout`, `setInterval`, `crypto`), `no-restricted-properties` (`Math.random`) and `no-restricted-imports` (patterns `node:*`, `fs`, `path`) to `packages/sim/src/**`, excluding `**/*.test.ts`.
  - `.gitignore` contains `node_modules`, `dist`, `.env*`, `ci/compose.smoke.yml`, `test-results`, `playwright-report`, `e2e/.tmp`, `coverage`.
- [ ] **Verify:** `npm install && npm run lint && npm run typecheck && npm test` all exit 0.
- [ ] **Evidence and commit:** `evidence/P0.1/{red,green}.log`, then commit `P0.1: workspace and tooling`.

### Task P0.2: Contracts package

**Files:** Create in `packages/contracts/src/`:
- verbatim from the contract: `time.ts`, `rng.ts`, `sigil.ts`;
- `world.ts`, `human.ts`, `actions.ts`, `social.ts`, `culture.ts` (lexicon concepts, keywords, `StoryView`, `PeopleView`, deity domains), `covenant.ts`, `belief.ts`, `mind.ts`, `events.ts`, `settings.ts` (with the zod `SettingsSchema`), `api.ts` (`WorldSummary`, `ThreadView`, `MessageView`, `PrayerView`, `LedgerEntry`, `AiStatus` and the other C-API views), `ws.ts`;
- `index.ts` re-exporting everything;
- tests alongside: `time.test.ts`, `rng.test.ts`, `sigil.test.ts`, `lexicon.test.ts`, `settings.test.ts`, `mind.test.ts`.

**Interfaces:** Produces every exported name in C-TIME, C-RNG, C-SIGIL, C-WORLDGEN types, C-HUMAN, C-ACTIONS, C-TECH (`DISCOVERIES`), C-MEMORY types, C-MIND, C-BELIEF, C-STORY, C-COVENANT, C-REVELATION types, C-MESSENGER, C-EVENTS, C-SETTINGS, C-API and C-WS.

- [ ] **Tests:**
  - **time:**
    - `calendarAt(0)` → `{year:1, season:'spring', dayOfSeason:1, hour:6, minute:0, isNight:false, dayIndex:0}`.
    - `calendarAt(108)` → `dayIndex 1, hour 0, isNight true`.
    - `calendarAt(17280).year === 2`.
    - `crossesMidnight(107,108) === true` and `crossesMidnight(108,109) === false`.
    - `tickAt(1, 0) === 108`.
    - `TICKS_PER_YEAR === TICKS_PER_DAY * DAYS_PER_YEAR`.
  - **rng:**
    - The first three `next()` values of `Rng.fromSeed(1,'worldgen')` equal the literals in C-RNG "Fixture" (`0.9294049604795873`, `0.867577503900975`, `0.3116426835767925`). If they don't, your copy of the verbatim block is wrong; fix the copy, never the literals.
    - The same seed and stream give an identical sequence of 1,000 values.
    - A different stream differs within 3 values.
    - `int(3,5)` stays in [3,5] over 10,000 draws and hits all three values.
    - **Multi-call state round-trip:** `const b = new Rng([...a.s] as RngState)` continues identically for 100 values.
    - `pick([])` throws.
  - **sigil:** every glyph's `sigilVertices` count is in [6,9], with coordinates in 0..4. `custom` returns its cells.
  - **lexicon:** exactly 118 core concepts (C-LEXICON), all unique, and identical to the concept list inside P-STABLE-HUMAN. Every concept has ≥ 1 keyword. No keyword maps to two concepts.
  - **settings:** `SettingsSchema.parse(DEFAULT_SETTINGS)` succeeds. Every default model id in `ai.*Model` has a price entry. The default provider is `anthropic` and both anthropic models are `claude-opus-5-5`.
  - **mind:** `KIND_TIER` has a key for every `MIND_KINDS` member.
- [ ] **Implement:** Types as written in the contract. For `lexicon.ts`, write the 118 concepts' keyword lists yourself: lowercase, 1–4 each, no overlaps.
- [ ] **Verify:** `npx vitest run packages/contracts` → all pass.
- [ ] **Evidence and commit:** `P0.2: contracts`.

### Task P0.3: Server core (config, database, secret key, build info, health)

**Files:**
- `packages/server/src/main.ts`, `config.ts`, `log.ts` (JSON lines to stdout, with a `redact()` helper);
- `db/db.ts` (wrapper over `DatabaseSync`), `db/migrate.ts`, `db/migrations/001_init.sql` (C-DB verbatim);
- `crypto/secretKey.ts`, `crypto/secrets.ts`;
- `buildInfo.ts`, `http/app.ts`, `http/health.ts`;
- `scripts/write-build-info.mjs` (run by the server package's `build` script after `tsc`).
- Tests: `db.test.ts`, `secretKey.test.ts`, `secrets.test.ts`, `health.test.ts`, `config.test.ts`, `boot.test.ts`.

**Interfaces:**
- Produces `loadConfig(env): { port: number; dataDir: string; nodeEnv: string }`, with defaults 3060 and `/data`.
- Produces `openDb(path): Db`, where `Db = { exec(sql): void; prepare(sql): Stmt; tx<T>(fn: () => T): T; close(): void }`, plus `migrate(db): void`.
- Produces `loadOrCreateSecretKey(dataDir): Buffer` (32 bytes), `deriveKey(secret, info: 'secrets' | 'cookie'): Buffer` (HKDF-SHA256, salt `'qh'`), `encryptSecret(key, text) → { iv, tag, ciphertext }` and `decryptSecret(key, rec) → string`.
- Produces `createApp(deps: AppDeps): FastifyInstance`.
- Produces `features: string[]` in the app deps. In P0 it is `['setup']`; later phases push into it.

- [ ] **Tests:**
  - `db.test.ts`:
    - `migrate creates exactly the C-DB tables`: compare the set of names from `sqlite_master` with the list in the contract.
    - `migrate twice is a no-op`.
    - `meta.schema_version === '1'`.
  - `secretKey.test.ts`: a fresh directory gets a 32-byte file with mode `0o600` (`statSync().mode & 0o777`); a second call returns equal bytes.
  - `secrets.test.ts`: round-trip; flipping one ciphertext byte → decrypt throws.
  - `health.test.ts`: `GET /api/health` → 200 with `{ ok: true, name: 'quiet-heavens', version: <root package.json version>, gitSha: 'unknown' | 40-hex, features: ['setup'] }` and `uptimeS ≥ 0`.
  - `config.test.ts`: defaults, and env overrides.
  - `boot.test.ts`:
    - Spawn `node --disable-warning=ExperimentalWarning packages/server/dist/main.js` with `PORT=3160` and a temp `DATA_DIR`. Health returns 200 within 10 s. Stderr contains no `ExperimentalWarning`.
    - With `DATA_DIR` read-only (chmod 0o500 on the temp directory), the process exits with code 1 and its stderr contains `DATA_DIR`.
- [ ] **Implement:**
  - Fastify with `logger: false`; our own JSON logger.
  - Set `busy_timeout` to 5000 and `journal_mode=WAL`.
  - `write-build-info.mjs` reads the root `package.json` version and `QH_GIT_SHA`.
- [ ] **Verify:** `npm run build -w @qh/contracts -w @qh/server && npx vitest run packages/server` → pass.
- [ ] **Evidence and commit:** `P0.3: server core`.

### Task P0.4: First run, auth, sessions, settings API, CLI

**Files:**
- `packages/server/src/auth/setupCode.ts`, `auth/passphrase.ts` (scrypt), `auth/sessions.ts`, `auth/rateLimit.ts`, `auth/origin.ts`;
- `http/security.ts` (headers), `http/routes/setup.ts`, `http/routes/auth.ts`, `http/routes/settings.ts`;
- `settings/store.ts` (defaults merge, secrets via `crypto/secrets.ts`), `cli.ts`.
- Tests: `setupCode.test.ts`, `setup.test.ts`, `login.test.ts`, `settings.test.ts`, `origin.test.ts`, `headers.test.ts`, `cli.test.ts`.

**Interfaces:**
- Produces `ensureSetupCode(db, dataDir, log): string | null`, which returns null when setup is already done.
- Produces the `POST /api/setup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET`/`PUT /api/settings` and `POST /api/settings/test-provider` routes. In P0 the test-provider route answers Eco → `{ ok: true, model: 'eco', latencyMs: 0 }`; any other provider → 501 `not_implemented_until_P3`.
- Produces `requireSession` and `requireOrigin` preHandlers.

- [ ] **Tests:**
  - `setupCode.test.ts`:
    - The code matches `^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$`.
    - `setup-code.txt` has mode 0600.
    - The logged line equals `Quiet Heavens setup code: ${code}  (open http://<this-host>:3060 to finish setup)` exactly.
    - Two boots before setup produce different codes, and the file holds the latest.
  - `setup.test.ts`:
    - wrong code → 403 `bad_setup_code`;
    - passphrase shorter than 10 → 400 `weak_passphrase`;
    - valid → 204 with `Set-Cookie` containing `qh_session=`, `HttpOnly` and `SameSite=Lax`;
    - after that, `setup-code.txt` no longer exists, `settings.auth` holds `scrypt$`-prefixed parameters, and the stored hash ≠ the passphrase;
    - a second setup → 409 `already_setup`;
    - `GET /api/setup/state` → `{needsSetup:false}`.
  - `login.test.ts`: wrong passphrase → 401; five wrong then a sixth within 10 minutes → 429 (injectable clock); logout → the cookie no longer works (`/api/settings` → 401).
  - `settings.test.ts`:
    - PUT (the C-VIEWS `SettingsInput` shape) `{ ai: { provider: 'deepseek', key: { provider: 'deepseek', apiKey: 'test-key-abcdef1234' } } }` → GET shows `keys.deepseek = { hasKey: true, keyLast4: '1234' }`. Setup's `POST /api/setup` uses the `AiSettingsInput` shape instead (C-SETTINGS).
    - **Deep scan:** the GET response text contains neither `test-key-abcdef1234` nor the substring `apiKey`.
    - The `secrets` row's ciphertext doesn't contain the plaintext bytes.
    - The log output captured during the test doesn't contain the key.
    - **Presets:**
      - PUT `{ ai: { preset: 'balanced' } }` → GET `ai.routes` equals `PRESETS.balanced`.
      - PUT `{ ai: { preset: 'custom', routes: <a mixed set> } }` keeps those routes.
      - Setup with `ai: { preset: 'eco' }` needs no key.
  - `origin.test.ts`: POST without `Origin` → 403 `bad_origin`; with `Origin: http://evil.test` → 403; with `http://localhost:3160` (matching Host) → passes. An entry in `allowedOrigins` is honoured.
  - `headers.test.ts`: every response carries the three headers from O-FIRSTRUN step 7, with exact values.
  - `cli.test.ts`: `node dist/cli.js reset-access` against a setup-done DB removes `settings.auth` and every session, prints a new code, and keeps the AI settings.
- [ ] **Implement:** Follow O-FIRSTRUN. Compare codes and passphrase hashes with `timingSafeEqual`. Sessions store `sha256(cookie)`.
- [ ] **Verify:** the server tests pass.
- [ ] **Evidence and commit:** `P0.4: first run, auth, settings`.

### Task P0.5: Client shell (theme, setup wizard, login, worlds placeholder, settings)

**Files:**
- `packages/client/index.html`, `vite.config.ts` (dev port 5180, proxy `/api` and `/ws` to 3060);
- `src/main.tsx`, `src/theme.css` (C-THEME verbatim), `src/strings.ts` (C-STRINGS);
- `src/api/http.ts` (fetch wrapper; sends credentials; surfaces `{error,message}`);
- `src/store/session.ts` (zustand);
- `src/app/App.tsx` (routes: `/setup`, `/login`, `/worlds`, `/settings`);
- `src/ui/SetupWizard.tsx`, `Login.tsx`, `WorldsPage.tsx` (empty state "No worlds yet."), `SettingsPage.tsx` (AI section: six preset cards with Rich pre-selected, a key field per paid provider, the Custom per-tier editor, budget fields);
- server `http/static.ts` (serves `packages/client/dist`, with an SPA fallback to `index.html` for non-`/api` paths);
- `e2e/setup.spec.ts`, `playwright.config.ts`.

**Interfaces:** Consumes the C-API setup, auth and settings routes. Produces the Playwright `webServer`: build, then start `dist/main.js` with `PORT=3160`, `NODE_ENV=test` and `QH_TEST_DATA_DIR=e2e/.tmp/<run>` (`config.ts` maps `QH_TEST_DATA_DIR` to `DATA_DIR` only when `NODE_ENV=test`).

- [ ] **Tests:** `e2e/setup.spec.ts`, using the test's data directory to read the code:
  1. `/` redirects to `/setup`.
  2. Read `setup-code.txt` and enter it with passphrase `correct horse battery`. Choose **Eco (no AI)**, finish, and land on `/worlds` showing "No worlds yet.".
  3. Log out → `/login`. A wrong passphrase shows an error; the right one returns to `/worlds`.
  4. In Settings choose the **DeepSeek** preset, type the DeepSeek key `e2e-key-0000abcd`, and save. The page shows `•••• abcd`.
  5. Using `page.on('response')`, assert that no response body contains `e2e-key-0000abcd`.
  6. **Contrast:** run axe-core (`@axe-core/playwright`, added as a devDependency) on `/setup` and `/settings`; there are no `color-contrast` violations.
- [ ] **Implement:** Fonts come from `@fontsource/cormorant-garamond` and `@fontsource/inter` imported in `main.tsx`, so no CDN is used. The visual layout follows design §13; it is only the shell in P0.
- [ ] **Verify:** `npm run build && npm run e2e -- e2e/setup.spec.ts` → passes.
- [ ] **Evidence and commit:** `P0.5: client shell`.

### Task P0.6: Docker, compose, guards and secret sweep

**Files:**
- `Dockerfile`, `docker-compose.yml`, `.dockerignore` (verbatim from ops);
- `scripts/sweep-secrets.mjs` (O-SWEEP, including `--self-test`);
- `packages/server/src/deploy/composeGuard.ts`, `dockerfileGuard.ts`, `workflowGuard.ts`, `envReadGuard.ts`, `noEnvFilesGuard.ts`, with a `*.test.ts` for each;
- `ci/README.md`, `ci/.gitkeep`;
- root `package.json` script `"sweep": "node scripts/sweep-secrets.mjs"`.

**Interfaces:** Produces `checkCompose(text): string[]`, `checkDockerfile(text): string[]`, `checkWorkflow(text): string[]`, `checkEnvReads(files: Array<{path, text}>): string[]` and `checkNoEnvFiles(trackedPaths: string[], gitignore: string): string[]`. Each returns a list of violations, empty meaning OK.

- [ ] **Tests:** For each guard, two tests:
  - `<guard> passes on the real file` (it reads the repo file);
  - `<guard> fails on planted offender: <case>`. Cases:
    - compose: `env_file: .env` added; `environment:` block added; `image: ghcr.io/atvriders/quiet-heavens:${TAG}`; the env_file line commented out (`# env_file: .env`) still fails; ports changed to `"3061:3061"`.
    - dockerfile: the `USER node` line commented out; `ENV API_KEY=x`; `HEALTHCHECK` removed; the native-module check removed.
    - workflow: the `compose-smoke` job removed; `platforms: linux/amd64` only; `npm run sweep` removed; the line commented out.
    - envReads: `process.env.ANTHROPIC_API_KEY` in a server file.
    - noEnvFiles: the tracked path `.env.example`.
  - `sweep self-test` runs `node scripts/sweep-secrets.mjs --self-test`, which exits 0 and reports every rule as fired.
  - `sweep clean repo`: `npm run sweep` exits 0.
- [ ] **Implement:** Parse YAML with the `yaml` package (a devDependency). Raw-text regex checks run on uncommented lines for the Dockerfile and workflow, and on all text (comments included) for compose interpolation and `env_file`.
- [ ] **Verify:** `npx vitest run packages/server/src/deploy`, then `node scripts/sweep-secrets.mjs`, then `~/.local/bin/docker-compose -f docker-compose.yml config --quiet` → all exit 0. Save each output.
- [ ] **Evidence and commit:** `P0.6: docker, compose, guards, sweep`.

### Task P0.7: CI workflow, smoke script and local production rehearsal

**Files:**
- `.github/workflows/ci.yml` (verbatim O-CI);
- `scripts/smoke.mjs` (O-SMOKE, including `--local-data <dir>` mode and feature gating);
- `ci/smoke-features.txt` (contains the single line `setup`);
- `packages/server/src/deploy/smokeFeatures.test.ts`.

**Interfaces:** Consumes `GET /api/health` `features` and `ci/smoke-features.txt`.

- [ ] **Tests:**
  - `smokeFeatures.test.ts › every server feature is listed for the smoke`: build the app the same way `main.ts` does, read `features`, and assert each one is in `ci/smoke-features.txt`.
  - **Planted offender:** a server feature list `['setup','worlds']` checked against the file containing only `setup` → reported.
- [ ] **Implement:**
  - `smoke.mjs` uses only the Node standard library: `fetch`, `child_process` and `fs`.
  - It must exit non-zero on the first failure, and print `PASS nn name` or `FAIL nn name: reason`.
- [ ] **Verify (local rehearsal):**
  1. `npm run build`
  2. `D=$(mktemp -d); PORT=3160 DATA_DIR=$D node --disable-warning=ExperimentalWarning packages/server/dist/main.js & sleep 2`
  3. `node scripts/smoke.mjs --base http://127.0.0.1:3160 --local-data $D` → all PASS
  4. Kill the server and `rm -rf $D`.

  Save the output to `evidence/P0.7/rehearsal.log`.
- [ ] **Evidence and commit:** `P0.7: CI workflow and smoke`.

### Phase 0 gate (a step, not a stop)

Run the standard gate procedure (START_HERE §3.4) in a **fresh clone** (`git clone ~/quiet-heavens /tmp/qh-gate-p0 && cd /tmp/qh-gate-p0`). Save each log under `evidence/GATE-P0/`:

| Step | Command | Pass condition |
|---|---|---|
| 1 | `npm ci` | exit 0 |
| 2 | `npm run sweep && npm run lint && npm run typecheck && npm test && npm run build && npm run e2e` | all exit 0 |
| 3 | `~/.local/bin/docker-compose -f docker-compose.yml config --quiet` | exit 0 |
| 4 | the local production rehearsal (P0.7) | all PASS |

Then, without pausing:
1. Squash P0's local commits into one commit, `P0: foundation`.
2. **First push** (START_HERE §4). If `Atvriders/quiet-heavens` doesn't exist, create it **public** with your own token, set `origin`, and push `master`. If you can't create the repo or push to it, keep the commit local, add the owner action, and continue; retry at every later gate.
3. Write `PHASE_REPORT_P0.md` (START_HERE §5), then **start P1.1 immediately**.
4. **CI, checked between P1 tasks.** The GitHub Actions run for the pushed commit must go green on `verify`, `image` and `compose-smoke`. If it's red, fix forward (START_HERE §4). Save the run URL and the `compose-smoke` log text under `evidence/GATE-P0/`. The gate row becomes `done` when that run is green.
5. **GHCR visibility (owner action, non-blocking).** Add "make the GHCR package public" to "Owner actions needed". The anonymous-pull check is informational: get a token with `curl -s "https://ghcr.io/token?scope=repository:atvriders/quiet-heavens:pull"`, read it with a small Node script (no `jq`), then `curl -sI -H "Authorization: Bearer <tok>" https://ghcr.io/v2/atvriders/quiet-heavens/manifests/latest` should return 200. Re-run it at each later gate and record the result.
