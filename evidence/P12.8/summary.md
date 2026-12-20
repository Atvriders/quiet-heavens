# P12.8 — Release v1.2.0

- **Version:** root `package.json`, all five `packages/*/package.json`, their
  internal `@qh/*` dependency entries and the workspace entries in
  `package-lock.json` are 1.2.0. `CHANGELOG.md` has the 1.2.0 release notes and
  README has "What's new in 1.2.0".
- **Release commit:** `3336828b5b7a902e9eeb9196ccd9e388e9507daa`
  (`P12: release 1.2.0`), pushed plain to `origin/master` (base `3371c71`);
  includes `PHASE_REPORT_P12.md` and `evidence/SWEEP-3/summary.md`.
- **Local release validation:** sweep 705 tracked files / 0 violations; lint
  exit 0; typecheck exit 0; unit 648 tests / 138 files green; build exit 0 with
  `packages/server/dist/build-info.json` version `1.2.0`; `eco:check` 5,968
  fragments / 0 violations; e2e 20 passed (3.5 m, including locked readability
  both viewports). Logs: `evidence/P12.8/{sweep,lint,typecheck,test,build,eco-check,e2e}.log`.
- **CI:**
  - release commit `3336828` push run
    <https://github.com/Atvriders/quiet-heavens/actions/runs/50567846656> —
    **SUCCESS** (verify 01:59:51–02:07:51 UTC, image 02:07:58–02:10:32 UTC,
    compose-smoke 02:10:38–02:11:07 UTC).
  - annotated tag `v1.2.0` (tag object
    `01ff766667288563cbdc2b278c9d3d8f26efe276` → commit `3336828`) pushed once;
    tag run <https://github.com/Atvriders/quiet-heavens/actions/runs/50567849203>
    — **SUCCESS** (verify 01:59:53–02:08:40 UTC, image 02:08:45–02:10:38 UTC,
    compose-smoke 02:10:45–02:11:14 UTC). No tag move or force-push.
- **Image `ghcr.io/atvriders/quiet-heavens:1.2.0`:**
  - OCI index digest
    `sha256:9235b9d762251b7383fbb0ac610465eb06ea9e47b2ff7be799b311206a339b59`.
  - `linux/amd64`: manifest
    `sha256:a2317b4375397c1276608f2c4d468a06fdf72e2d7a59f0374f1e88e7d4bc34a3`,
    config
    `sha256:030bae86297e5ac529eb8f2f6c99aae2248b4ee3605fd708794f7832304dd55f`.
  - `linux/arm64`: manifest
    `sha256:22d00e6fa3ce2536ec2ec7ff83ff2b225901d7f86f18094eb63f64f8f0c7aa82`,
    config
    `sha256:3681e04a0742366aaea8dfc5150f59d3bb802aaf187ba3dffbb6edd2a663f222`.
  - Both platform configs report `amd64/linux` and `arm64/linux` and OCI labels
    `org.opencontainers.image.version=1.2.0`,
    `org.opencontainers.image.revision=3336828b5b7a902e9eeb9196ccd9e388e9507daa`;
    tags/list contains `1.2.0`, `latest` and the release digest.
- **Anonymous pull check (`docker pull` way, token first):** token request HTTP
  200; manifest `1.2.0` HTTP 200 with content type
  `application/vnd.oci.image.index.v1+json`; amd64/arm64 manifests and config
  blobs HTTP 200; tags/list HTTP 200. Logs: `pull.log` and structured
  `image-verification.json`.
- **Seeded demo screenshots (sim names only):**
  `evidence/P12.8/screenshots/01-interventions.png`, `02-sign.png`,
  `03-herald.png`, `04-recitation.png`, `05-kingdom.png`, `06-hunt.png` — from
  demo world `w_she3q37psple` (seed 27, size S; Ash, Birch, Cedar, Dara) with
  the P12.7 seeded setup plus real miracle/Herald/sign-move acts recorded in the
  `demo-shots.log`.
