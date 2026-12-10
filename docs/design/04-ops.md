# Quiet Heavens: Operations Contract (v1)

> Part of the contract. Files marked **verbatim** are created exactly as written, apart from formatting a linter requires; a deploy-guard test (§O-GUARDS) pins their meaning.
> **The owner's standing rule: there is never a `.env` file.** That means no `.env`, no `.env.example`, no `env_file:`, no `${…}` interpolation in compose, and no secrets anywhere in the image, the repo, the compose file or the CI logs. AI keys are entered in the browser. Secrets are generated inside the data volume on first start.

## O-COMPOSE (verbatim → `docker-compose.yml`)

```yaml
# Quiet Heavens
#   docker compose up -d
#   docker compose logs quiet-heavens | grep "setup code"     # one-time setup code
#   then open http://<this-host>:3060
# No .env file is used or needed: settings and AI keys are entered in the browser and kept in the volume.
# Port taken? Change only the left number, e.g. "8080:3060".
services:
  quiet-heavens:
    image: ghcr.io/atvriders/quiet-heavens:latest
    pull_policy: always
    container_name: quiet-heavens
    restart: unless-stopped
    init: true
    stop_grace_period: 30s
    ports:
      - "3060:3060"
    volumes:
      - quiet-heavens-data:/data

volumes:
  quiet-heavens-data:
    name: quiet-heavens-data
```

The volume's `name:` is pinned so the volume is always `quiet-heavens-data`, whatever folder the compose file sits in. Otherwise Compose would prefix it with the folder name, and the backup commands below would hit an empty volume.

## O-DOCKERFILE (verbatim → `Dockerfile`)

```dockerfile
# syntax=docker/dockerfile:1.7
ARG NODE_IMAGE=node:24-bookworm-slim

FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY packages/contracts/package.json packages/contracts/
COPY packages/sim/package.json packages/sim/
COPY packages/mind/package.json packages/mind/
COPY packages/server/package.json packages/server/
COPY packages/client/package.json packages/client/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages ./packages
ARG GIT_SHA=unknown
RUN QH_GIT_SHA="$GIT_SHA" npm run build
RUN npm ci --omit=dev --no-audit --no-fund --ignore-scripts \
 && if find node_modules -name '*.node' | grep -q .; then echo "native module in production deps" >&2; exit 1; fi

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production PORT=3060 DATA_DIR=/data
WORKDIR /app
COPY --from=build --chown=node:node /src/package.json /src/package-lock.json ./
COPY --from=build --chown=node:node /src/node_modules ./node_modules
COPY --from=build --chown=node:node /src/packages/contracts/package.json ./packages/contracts/package.json
COPY --from=build --chown=node:node /src/packages/contracts/dist ./packages/contracts/dist
COPY --from=build --chown=node:node /src/packages/sim/package.json ./packages/sim/package.json
COPY --from=build --chown=node:node /src/packages/sim/dist ./packages/sim/dist
COPY --from=build --chown=node:node /src/packages/mind/package.json ./packages/mind/package.json
COPY --from=build --chown=node:node /src/packages/mind/dist ./packages/mind/dist
COPY --from=build --chown=node:node /src/packages/server/package.json ./packages/server/package.json
COPY --from=build --chown=node:node /src/packages/server/dist ./packages/server/dist
COPY --from=build --chown=node:node /src/packages/client/dist ./packages/client/dist
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3060
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3060/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "--disable-warning=ExperimentalWarning", "packages/server/dist/main.js"]
```

- **The build stage runs on the build platform.** Production dependencies are pure JS, which the native-module check enforces, so the same `node_modules` is valid on both amd64 and arm64. No QEMU compilation is needed.
- **Build info.** `npm run build` writes `packages/server/dist/build-info.json` = `{ version: <root package.json version>, gitSha: process.env.QH_GIT_SHA ?? 'unknown' }`. `/api/health` reads it, so there is never a hand-maintained version constant (VoltLink's `APP_VERSION` bug).
- **The only `process.env` reads** in production code are `PORT`, `DATA_DIR` and `NODE_ENV`, plus `QH_TEST_*` behind `NODE_ENV === 'test'`. §O-GUARDS enforces this.

## O-DOCKERIGNORE (verbatim → `.dockerignore`)

```
.git
**/node_modules
**/dist
coverage
test-results
playwright-report
e2e/.tmp
*.log
.env
.env.*
data
docs
```

## O-CI (verbatim → `.github/workflows/ci.yml`)

```yaml
name: ci
on:
  push:
    branches: [master]
    tags: ['v*']
  pull_request:
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
env:
  IMAGE: ghcr.io/atvriders/quiet-heavens
jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 40
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm run sweep
      - run: npm run lint
      - run: npm run typecheck
      - run: npm test
      - run: npm run build
      - run: npx playwright install --with-deps chromium
      - run: npm run e2e
      - if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: playwright-report
          path: playwright-report
  image:
    needs: verify
    if: github.event_name != 'pull_request'
    runs-on: ubuntu-latest
    timeout-minutes: 40
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v4
      - uses: docker/setup-qemu-action@v3
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - id: meta
        uses: docker/metadata-action@v5
        with:
          images: ${{ env.IMAGE }}
          tags: |
            type=raw,value=latest,enable={{is_default_branch}}
            type=sha,format=long,prefix=
            type=semver,pattern={{version}}
      - uses: docker/build-push-action@v6
        with:
          context: .
          platforms: linux/amd64,linux/arm64
          push: true
          tags: ${{ steps.meta.outputs.tags }}
          labels: ${{ steps.meta.outputs.labels }}
          build-args: |
            GIT_SHA=${{ github.sha }}
          cache-from: type=gha
          cache-to: type=gha,mode=max
  compose-smoke:
    needs: image
    if: github.event_name != 'pull_request'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    permissions:
      contents: read
      packages: read
    steps:
      - uses: actions/checkout@v4
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - name: Pin the image this run built
        run: printf 'services:\n  quiet-heavens:\n    image: %s:%s\n' "$IMAGE" "$GITHUB_SHA" > ci/compose.smoke.yml
      - run: docker compose -f docker-compose.yml -f ci/compose.smoke.yml up -d
      - run: node scripts/smoke.mjs --base http://127.0.0.1:3060 --compose "docker compose -f docker-compose.yml -f ci/compose.smoke.yml" --service quiet-heavens
      - if: always()
        run: docker compose -f docker-compose.yml -f ci/compose.smoke.yml logs --no-color > compose-smoke.log 2>&1 || true
      - if: always()
        uses: actions/upload-artifact@v4
        with:
          name: compose-smoke-log
          path: compose-smoke.log
      - if: always()
        run: docker compose -f docker-compose.yml -f ci/compose.smoke.yml down -v
```

- **`ci/compose.smoke.yml`** is generated in CI and listed in `.gitignore`. The repo keeps `ci/.gitkeep` and `ci/README.md` explaining why.
- **The GHCR package is private on its first push.** The owner makes it public once, by hand: GitHub → Profile → Packages → quiet-heavens → Package settings → Change visibility → Public. The token can't do this. Until then `docker compose pull` needs `docker login ghcr.io` on the host.

## O-SMOKE (`scripts/smoke.mjs`, Node 24, no dependencies)

Usage: `node scripts/smoke.mjs --base <url> --compose "<compose cmd>" --service quiet-heavens`. It exits 0 only if every step passes, and prints one line per step (`PASS 03 setup`).

**Feature gating.** The committed file `ci/smoke-features.txt` lists, one per line, the features the smoke must exercise. Phase 0 lists `setup`; each later phase appends its own.
- The smoke reads `/api/health.features` and **fails** if any listed feature is missing from the server.
- It runs the steps for every listed feature, and **only** those. World steps 5–8 need `worlds` (from P1).
- A unit test (`smokeFeatures.test.ts`) fails if the server reports a feature that `ci/smoke-features.txt` doesn't list. So a phase can't ship a capability the smoke doesn't exercise, and the smoke can't silently skip one.

Steps:

1. **Health.** Poll `GET /api/health` until 200 (90 s max). Assert `name === 'quiet-heavens'` and that `gitSha` is a 40-hex string (in CI).
2. **Setup code.** Read `<compose> logs <service>` and match `/Quiet Heavens setup code: ([A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4})/`.
3. **Setup.** `POST /api/setup` with `{ setupCode, passphrase: <random 24 chars>, ai: { preset: 'eco' } }` and the header `Origin: <base>` → 204. Keep the cookie.
4. **Settings.** `GET /api/settings`: `ai.preset` is `eco`, and no field named `apiKey` exists anywhere in the JSON.
5. **World** *(feature `worlds`)*. `POST /api/worlds` `{ config: { ...DEFAULT_WORLD_CONFIG, seed: 1, size: 'S' } }` → `GET /api/worlds/:id/map`.
   - 5b *(feature `humans`)*: `POST …/humans` twice at the meadow tile.
6. **Run** *(feature `worlds`)*. `POST …/control {speed: 5}`. Poll `GET /api/worlds/:id` until `tick ≥ 288` (60 s max), then set speed 0.
   - 6b *(feature `minds`)*: `GET …/humans/<first id>` has a non-null `plan` (source `template`).
   - 6c *(feature `creator`)*: post `"Do you hear me?"` to the first human; a reply message appears within 60 s.
   - 6d *(feature `murmur`)*: after 6c, `GET /api/worlds/:id` shows the Murmur awake.
   - 6e *(feature `culture`)*: `GET …/peoples` returns ≥ 1 people with population ≥ 2.
   - 6f *(feature `ages`)*: `POST …/control {fastForwardYears: 10}` completes within 60 s, and the world is paused with year ≥ 11.
7. **Status.** `GET /api/status`: `ai.mode === 'eco'`, `ai.spentTodayUsd === 0`.
8. **Restart** *(feature `worlds`)*. `<compose> restart <service>`, wait for health, `POST /api/auth/login`, `GET` the world: its tick ≥ the last snapshot tick. With feature `humans`, humans still exist.
9. **Setup code consumed.** `<compose> exec -T <service> sh -c 'test ! -e /data/setup-code.txt'`.
10. **Secret permissions.** `<compose> exec -T <service> sh -c 'stat -c %a /data/secret.key'` prints `600`.
11. **Log hygiene.** The logs don't contain the passphrase, and nothing matches the O-SWEEP secret patterns.

## O-FIRSTRUN (server boot and auth)

1. **Boot.**
   - Ensure `DATA_DIR` exists and is writable; otherwise log a clear error and exit 1.
   - Open `/data/quiet-heavens.db` (WAL, `busy_timeout` 5000) and run migrations.
   - Create `/data/secret.key` (32 random bytes, mode 0600) if it is absent.
2. **Setup code.** If `settings.auth` is absent, generate an 8-character code from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`, formatted `XXXX-XXXX`.
   - Write it to `/data/setup-code.txt` (0600).
   - Log exactly: `Quiet Heavens setup code: XXXX-XXXX  (open http://<this-host>:3060 to finish setup)`.
   - Every boot generates a fresh code until setup completes.
3. **`POST /api/setup`.**
   - Constant-time compare of the code.
   - Passphrase ≥ 10 characters, hashed with scrypt (N = 2¹⁵, r = 8, p = 1, 32-byte key, 16-byte salt, **`maxmem: 64 * 1024 * 1024`**, since Node's default 32 MiB throws `ERR_CRYPTO_INVALID_SCRYPT_PARAMS` for these parameters) and stored in `settings.auth`.
   - Save the AI settings. The key is encrypted with AES-256-GCM in `secrets`, using the key `HKDF-SHA256(secret.key, salt='qh', info='secrets')`.
   - Delete `setup-code.txt` and start a session.
4. **Sessions.**
   - Cookie `qh_session`: 32 random bytes, base64url. `sessions.id` stores its SHA-256, never the raw value.
   - HttpOnly, SameSite=Lax, Path=/, Max-Age 30 days.
   - Secure when the request arrived over HTTPS, as reported by a trusted proxy's `X-Forwarded-Proto`.
5. **Login rate limit.** 5 failures per 10 minutes per client IP. The client IP is the socket address, or the first `X-Forwarded-For` hop only if `trustProxy` is on and the socket peer is in `trustedProxies`.
6. **CLI** (`node packages/server/dist/cli.js`):
   - `reset-access`: deletes `settings.auth` and every session, writes and prints a new setup code, and keeps the AI settings and worlds.
   - `export-world <id> <file>`.
   - `list-worlds`.
7. **Security headers on every response:**
   - `Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ws: wss:; font-src 'self'; frame-ancestors 'none'; base-uri 'self'`
   - `X-Content-Type-Options: nosniff`
   - `Referrer-Policy: no-referrer`
8. **Origin check.** Every POST, PUT and DELETE request and every WS upgrade must carry an `Origin` equal to `http(s)://<Host>` or listed in `allowedOrigins`; otherwise 403 `bad_origin`.
9. **Settings API.** It never returns a key, only `{ hasKey: boolean, keyLast4: string | null }`. Keys never appear in logs, errors, `llm_calls.error`, `mind_log`, exports or evidence. Provider error messages are scrubbed of anything matching the O-SWEEP patterns before they are stored.

## O-SWEEP (`scripts/sweep-secrets.mjs`; `npm run sweep`)

The script scans every git-tracked file and exits 1 on any match, printing the file, line and the rule (never the matched value).

| Rule | Pattern |
|---|---|
| env file | tracked path matching `(^|/)\.env(\..*)?$` |
| private LAN address | `\b(10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)\b` (allow `docs/` prose to use RFC 5737 ranges `192.0.2.x`, `198.51.100.x`, `203.0.113.x` only) |
| host path | the Unraid share prefix and the dev machine's home-directory path. Both exact strings are given to the builder in START_HERE §1 rule 8, never written in repo docs, and stored in the script as split string parts so the script doesn't match itself |
| Anthropic key | `sk-ant-[A-Za-z0-9_-]{20,}` |
| generic key | `\bsk-[A-Za-z0-9]{24,}` |
| GitHub token | `\bgh[pousr]_[A-Za-z0-9]{30,}` |
| private key | `-----BEGIN [A-Z ]*PRIVATE KEY-----` |
| compose interpolation | `\$\{` in `docker-compose.yml` or `ci/*.yml` |

The script has a `--self-test` mode that runs every rule against planted offenders kept in the script itself (fixtures stored split or escaped, so the sweep doesn't match its own source). Each rule must fire. CI's `npm test` runs `node scripts/sweep-secrets.mjs --self-test`.

## O-GUARDS (`packages/server/src/deploy/*.test.ts`)

Each guard is a function tested twice: once against the real file (must pass) and once against a **planted offender** (must fail). A guard that can't fail is not a guard (GrantSpotter lesson).

| Guard | Checks |
|---|---|
| composeGuard | The parsed YAML has exactly one service, `quiet-heavens`. image = `ghcr.io/atvriders/quiet-heavens:latest`; `pull_policy: always`; `init: true`; `restart: unless-stopped`; ports `["3060:3060"]`; volume `quiet-heavens-data:/data`, declared with `name: quiet-heavens-data`. **No** `environment`, **no** `env_file`, **no** `${` anywhere in the file text. Comments that are commented-out YAML keys count as present (regex on raw text), so a commented line can't hide a violation. |
| dockerfileGuard | Has `USER node`, `HEALTHCHECK`, `VOLUME ["/data"]`, `EXPOSE 3060` and the exact CMD. No `ENV` key matching `/KEY|SECRET|TOKEN|PASS/`. The native-module check is present. Every check is evaluated on **uncommented** lines only, so commenting a line out makes the guard fail. |
| workflowGuard | Has the jobs verify → image → compose-smoke; `platforms: linux/amd64,linux/arm64`; tag rules for latest, sha and semver; `npm run sweep` in verify; no `.env` and no `env_file` anywhere. Same uncommented-only rule. |
| envReadGuard | Every `process.env.X` in `packages/*/src/**` (excluding tests) is in the allowlist `PORT`, `DATA_DIR`, `NODE_ENV`, `QH_TEST_*`, `QH_GIT_SHA` (build script only). |
| noEnvFilesGuard | `git ls-files` has no `.env*` path, and `.gitignore` contains `.env*`. |

## O-LOCAL (what the builder can verify on this machine)

- **No Docker daemon on the dev box.** Validate compose with the standalone binary: `~/.local/bin/docker-compose -f docker-compose.yml config --quiet`, which needs no daemon. Docker image proof happens **only** in CI (`image` + `compose-smoke`).
- **Rehearse the production server locally.**
  1. `npm run build`.
  2. `NODE_ENV=production PORT=3160 DATA_DIR=$(mktemp -d) node --disable-warning=ExperimentalWarning packages/server/dist/main.js`.
  3. Run `scripts/smoke.mjs` with a `--local-data <dir>` flag. It reads the setup code from `<dir>/setup-code.txt` instead of compose logs, replaces the restart step with kill and restart of the process, and skips steps 9–10.
- **Ports:** dev uses 3060 and 5180, e2e uses 3160. Before binding, check `ss -ltn | grep -E ':(3060|3160|5180)\b'`.

## O-OPERATIONS (owner-facing; goes into README / docs/OPERATIONS.md)

- **Install.**
  1. Copy `docker-compose.yml` to a folder.
  2. Run `docker compose up -d`.
  3. Run `docker compose logs quiet-heavens | grep "setup code"`.
  4. Open `http://<host>:3060` and enter the code.
  5. Set a passphrase and choose the AI.
- **Upgrade.** `docker compose pull && docker compose up -d`. Migrations run on boot, and worlds resume paused.
- **Backup.** `docker run --rm -v quiet-heavens-data:/data -v "$PWD":/b busybox tar czf /b/qh-backup.tgz -C /data .` You can also export single worlds from the UI.
- **Restore.** Stop the stack, extract into the volume, and start it.
- **Forgotten passphrase.** `docker compose exec quiet-heavens node packages/server/dist/cli.js reset-access`.
- **Behind a tunnel or reverse proxy.** In Settings → Network, turn on "trust proxy", enter the connector's address (use a placeholder in docs, e.g. `203.0.113.10`), and add `https://your-domain.example` to allowed origins.
- **Costs.** In Settings → AI, the estimate next to each model and the daily cap control spending. Eco mode costs nothing.
