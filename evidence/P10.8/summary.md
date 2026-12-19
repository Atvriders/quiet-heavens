# P10.8 — Release v1.1.0

- **Version:** root `package.json`, all five `packages/*/package.json`, their
  internal `@qh/*` dependency entries and `package-lock.json` workspace entries
  are 1.1.0. `CHANGELOG.md` has the 1.1.0 release notes and README has
  "What's new in 1.1.0".
- **Release commit:** `3d15ba6c262f43c3acb5e21fbe5cc176993ea1a1`
  (`P10: release 1.1.0`), pushed plain to `origin/master` (base `dff5f7f`).
  CI run <https://github.com/Atvriders/quiet-heavens/actions/runs/50411962687>
  — **SUCCESS** (verify with `eco:check`, image, compose-smoke; 23:39:17–23:47:17 UTC).
- **Annotated tag:** `v1.1.0` tag object
  `7edee432a014327d3159d671a85c85fe0c520378` → commit `3d15ba6`, pushed once.
  Tag CI run <https://github.com/Atvriders/quiet-heavens/actions/runs/50413084446>
  — **SUCCESS** (verify with `eco:check` 23:47:48–23:53:18 UTC, image
  23:53:24–23:54:06 UTC, compose-smoke 23:54:11–23:54:32 UTC). No tag move or
  force-push.
- **Local release validation:** `npm ci` exit 0; `npm run sweep` 631 tracked
  files / 0 violations; lint/typecheck exit 0; unit 580/115 green; build exit 0
  with `packages/server/dist/build-info.json` version `1.1.0`; `eco:check`
  4,986 fragments / 0 violations; e2e 18 passed. One intermediate local e2e run
  timed out at 60 s in `world-ages.spec.ts` while its page snapshot showed the
  era already at Year 51 / Pop 36; the test passed standalone (6.9 s), the full
  e2e rerun passed 18/18, and tag CI verify passed; recorded as a timing flake
  (no product failure).
- **Image 1.1.0 (from tag CI):**
  - OCI index digest `sha256:e1edba643927f914566d31fbee967fbb05e812874680c46d5782a864d5a8bd7d`
  - `linux/amd64`: manifest `sha256:7edda3b117c0f1f4dfbad2167d99d67b2f20a34bfc3878b9cb728dac5eca9864`,
    config `sha256:9af4bd2afe31a47c6c2f675f83ff8ec75804ad4b4fe91903c51921594031a6a0`
  - `linux/arm64`: manifest `sha256:eb22f4cc8af172ff6079f47795739169d7e0a2799e4cbc75c52ebb6e24dce9d4`,
    config `sha256:cc621c8631cbeb37a53c706a961fa088590cd12c70dde06476fa733577e60970`
  - Both platform configs report `architecture`/`os` (`amd64/linux`,
    `arm64/linux`) and OCI labels
    `org.opencontainers.image.version=1.1.0`,
    `org.opencontainers.image.revision=3d15ba6c262f43c3acb5e21fbe5cc176993ea1a1`.
    Root/package version 1.1.0 is also what `packages/server/src/http/health.test.ts`
    asserts from root `package.json` and what `write-build-info.mjs` writes into
    `/api/health.version`.
- **Anonymous pull check (done like `docker pull`, token first):**
  `GET https://ghcr.io/token?scope=repository:atvriders/quiet-heavens:pull`
  → HTTP 200 (anonymous bearer left unlogged), then
  `GET https://ghcr.io/v2/atvriders/quiet-heavens/manifests/1.1.0` with that
  bearer and OCI index/list Accept headers → **HTTP 200**, content type
  `application/vnd.oci.image.index.v1+json`; both platform manifests and config
  blobs HTTP 200; `tags/list` HTTP 200 containing `1.1.0` and `latest`.
  Raw log: `evidence/P10.8/pull.log` (gitignored log) and structured
  `evidence/P10.8/image-verification.json`.
- **Compose:** multi-arch image is the one consumed by `docker-compose.yml`;
  tag CI compose-smoke passed with the tag-built image and `docker compose up -d`
  still needs no other file.
