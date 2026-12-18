# Phase 8 — Hardening, docs, quality, release

Release commit `0c3bd92` (`P8: release 1.0.0`), annotated tag `v1.0.0`, pushed
2026-12-18. All P8.1–P8.7 tasks are `done`; the full details, acceptance-scenario
mapping, C-PERF/C-ECO numbers, pushes, CI runs and image tags are in
`FINAL_REPORT.md` and `evidence/`.

## Tasks

- **P8.1 Security hardening** — production-CSP e2e, planted-key route fault
  injection, CSRF origin and session-age checks, WS origin refusal, audit.
  Evidence: `evidence/P8.1/`.
- **P8.2 Accessibility/UX polish** — focus traps, keyboard-only flow, reduced
  motion, axe on every page/panel. Evidence: `evidence/P8.2/`.
- **P8.3 Performance** — C-PERF before/after, spatial indexes, typed-array A*,
  LOD cooldowns, client long-task e2e. Evidence: `evidence/P8.3/perf.md`.
- **P8.4 Documentation** — README, USER_GUIDE, OPERATIONS, CHANGELOG, SECURITY,
  seeded Eco screenshots, docs command test, Settings Network. Evidence:
  `evidence/P8.4/summary.md`.
- **P8.5 Live acceptance script** — `scripts/live-acceptance.mjs` with temp test
  server, scripted mock dry run and paid approval guard (max $1). Dry run passed;
  live not run (no approval). Evidence: `evidence/P8.5/` (kept local per
  script-only commit rule).
- **P8.6 Eco quality gate** — `scripts/eco/quality.mjs`, `scripts/eco/variety.ts`
  rich composer, `scripts/eco/blind-check.mjs`; all C-ECO metrics pass; blind
  check not run (no approval). Evidence: `evidence/P8.6/quality.md`,
  `evidence/P8.6/blind-check.md`.
- **Blocker sweep** — no blocked rows; full suite re-ran green. Evidence:
  `evidence/GATE-P8/`.
- **P8.7 Release** — version 1.0.0, CHANGELOG, fresh-clone gate, squash, push,
  annotated tag, tag CI, image tags. Evidence: `evidence/GATE-P8/summary.md`.

## Gate (GATE-P8)

Fresh clone of pre-squash tip `5857f65` (tree shared with release commit):
`npm ci` ok; `npm run sweep` 570 tracked / 0 violations; lint/typecheck ok;
501 tests / 96 files; build ok; 15 e2e pass; production rehearsal smoke 16 PASS
(`/api/health.version = 1.0.0`). Squashed to `0c3bd92` and pushed; master CI
run 50267905319 green; tag `v1.0.0` CI run 50269546557 green (verify, image,
18-step compose-smoke). Images: `ghcr.io/atvriders/quiet-heavens:1.0.0`,
`:latest`, `:0c3bd92d969c71cf6e70e1552e3cb220e4225277` (linux/amd64, linux/arm64).

## Corrections (round 2)

- The GHCR package was already public; the recorded 401 came from a tokenless
  manifest request. With an anonymous token the `1.0.0` manifest returns 200
  (`evidence/P9.8/ghcr-public.log`).
- The P8.6 C-ECO numbers were measured on generated word chains from
  `variety.ts`, not written corpus fragments (F1); round 2 replaces that
  composer and reports the honest C-ECO-R2 numbers with residual variety and
  repetition Known failures recorded.
- Grounding and consistency in P8.6 were partly guaranteed by Eco's composer
  and stance construction; intent accuracy was measured on builder-written
  fixtures only (held-out was 47.1% on v1.0.0, now 100% after P9.5).

## Deviations / open items

- Live P3/P8.5 provider checks and the P8.6 blind check: not run (no approval);
  dry-run mock acceptance and blind-check guard are implemented.
- Anonymous GHCR pull returned HTTP 401 (package private): owner action open to
  make the package public.
- Remaining blockers: none.
