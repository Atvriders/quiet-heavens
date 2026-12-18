# Phase 7 — Ages

Commit `P7: ages` (all of P7.1–P7.8 plus the C-HABITS registry fix squashed;
pushed 2026-12-18). Pre-squash tip verified by the fresh-clone gate: `1c3cc80`.

## Gate

| Check | Command | Result |
| --- | --- | --- |
| install | `npm ci` | exit 0 |
| no placeholders | `npm run sweep` | exit 0 |
| style | `npm run lint` | exit 0 |
| types | `npm run typecheck` | exit 0 |
| unit | `npm test` | 493 passed / 93 files |
| build | `npm run build` | exit 0 |
| browser | `npx playwright test` | 9 passed (world-ages included) |
| rehearsal | `node scripts/smoke.mjs --local-data …` | 16 PASS, exit 0 (incl. step 13 "ten years passed", step 15 restart) |
| soak | `node scripts/dev/soak.mjs --server --seed 1 --founders 30 --days 3` | 480 ticks in 8.2 s, 58.7 ticks/s, pop 30, db 655,360 B, RSS 265 MB |
| habits | `habits.registry.test.ts` | 22 C-HABITS ids exactly |

Evidence: `evidence/GATE-P7/` (`unit-e2e.log`, `smoke.log`, `soak.log`,
`summary.md`, `live.md`). CI: run `50226879481` for `58763aa` (recorded in
PROGRESS when complete). Live provider checks: live check not run (no approval).

Phase checks: **S9** (`packages/sim/src/ages/ages.test.ts` + `packages/server/test/messenger.test.ts`
+ `e2e/world-ages.spec.ts`), **S12** (`packages/sim/src/era/era.test.ts`,
`rematerialize.test.ts` 30-day sweep, server `s16.test.ts` kill -9 replay), and
**S16** (`packages/server/test/s16.test.ts`: SIGKILL boot1 → replay once →
boot2 → reuse mind_log → boot3, no duplicate provider call; plus in-process
replay and pacing/cadence) all pass. Soak report saved in
`evidence/GATE-P7/soak.log`.

## What landed

- **P7.1 Messenger mode and ages.** Address mode, choose once per age
  (irreversible; second choose 409 `messenger_already_chosen`; thread
  reachability blocks non-messengers), PREACH within 6 tiles (age ≥ 12) →
  story heard + FOCAL DECIDE / background Eco follow roll, `followChance`
  formula pinned over 2,000 trials (3σ), followers count/StatsView.followers,
  age ends at messenger death or 50 years (6,000 days) or switching back to
  anyone, next selection age index + 1; `ages` feature and smoke step.
- **P7.2 Era model.** C-ERA seasonal aggregate model with `era`+`weather`
  streams: food security (tech, weather, per-people + island crowding),
  demography (Poisson births × island cap, band binomial deaths ×(1+2(1−foodSec))
  and epidemic, 5-year cohort shift), κ/μ/σ among knowers only (Murmur awake,
  devShare, ϕ), logistic devotion with priests/temples, CARVING idols p 0.2 /
  decade + cults, tech growth .15·min(1,pop/20), awareness bands,
  settlements/splits via site search with forked lexicon, merge < 4, 25-year
  drift pass, era events with weather-aligned droughts; `era.started` /
  `era.finished` ledger rows; `runEra`; server fast-forward control (400/409,
  `era_running` 409 on Creator actions) and WS progress. Tests: equations to
  1e-9, drought alignment, S12 500y seed 1 ~2.5 s CPU, season invariants, S8
  drift, bounds seeds 1–10, κ=0, σ→8/16, active-age ϕ, idol ≥7/10 + never
  before CARVING.
- **P7.3 Chronicle.** `ChronicleEntry` contract, ext event `chronicle.written`;
  live one CHRONICLE request per 30-day season (publicLog only, smart tier,
  priority 5, no expiry); era one request per start-of-era people per 100
  years + world summary, tick-aligned, returned by `runEra`; template and Eco
  composers traceable to events (cap 9, quiet line); apply → `state.chronicle`
  + rows; `GET /api/worlds/:id/chronicle?before&limit` newest first.
- **P7.4 Rematerialization.** Era aggregates → living people (cap 300,
  `represented` flags), old living become old-age dead, households / regards /
  ties / versions / structures / artifacts / idols / mobs rebuilt; surviving
  messenger carried over, age stays active; band × sex sampling, phonology-safe
  names + lexicon, roles, huts spaced ≥ 3 on settlement sites, temple, idol
  artifacts + deities, ancestor tomb `bodyId`, beliefs/duties/knowledge/traits,
  3 `memory.write` per person; BIOGRAPHY requests ≤ 6 returned by `runEra` and
  applied immediately when ready; `applyBiography`; perf caches.
- **P7.5 Export and import.** `.qhworld.json.gz` = latest snapshot (base64,
  verbatim so stateHash matches) + events, memories, threads, messages, inputs,
  prayers, covenant_rules, ledger, chronicle, stats; never settings, secrets,
  sessions, meta, llm_calls or mind_log; `GET /api/worlds/:id/export` (session,
  `application/gzip`, attachment); `POST /api/worlds/import` (session + origin,
  64 MB, raw gzip, always a new world id, 201); validation before write, one
  transaction, `bad_world_file` 400 with zero partial rows; CLI `export-world`.
- **P7.6 Restart safety and the soak.** `durability.ts`: creator message + ledger
  committed before 200; `loadAll` replays undelivered messages against the
  snapshot (reset pending, re-deliver, re-request MURMUR_CHAT, drain requests),
  reuses valid `mind_log` output via `recoverMindResult` (no provider call),
  submits the rest; C-DB retention pruning on `day.started` (ephemeral events
  5y, human stats 2y, mind_log 60d, prayers 2y) and no duplicate
  `memory.write`/`prayer` event rows; C-MEMORY 300 non-core cap (50 oldest
  ≤ 4 → summary); pump `tickAcc` carry, snapshot day init/update; server soak
  script mode; S16 real SIGKILL replay; soak test (sim 30-person ≥ 2,400
  ticks/s, Eco at Max 100y projection 42.9 MB ≤ 50 MB, RSS < 1 GB).
- **P7.7 Client (ages).** MessengerPanel (mode switch, candidates, confirm
  "Select {name} as messenger? · cannot be undone", locked state), FastForwardDialog
  (1–1000 years, preview, Silence notice, WS progress bar), ChronicleReader
  (paged newest first), Firmament followers, WorldPage WS era + refresh +
  panel buttons, TimeBar "Let years pass…"/era banner, hub stats push on
  `messenger.chosen`, runEra applies ready Eco results; `e2e/world-ages.spec.ts`
  (messenger confirm/cancel/lock/409/followers/axe; 50-year fast-forward
  progress/year/population/chronicle/axe).
- **P7.8 Eco chronicle and biographies.** `chronicle.yaml` 236 fragments
  (14 era event types × 12 frames with {year}/{text} + 68 connectives) and
  `biography.yaml` 102 (openers, role, lineage, faith, version, birth/maker/
  no-maker memories, conceptions); total corpus 3,038 ≥ 3,000; `ecoChronicle`
  (one sentence per event cap 9, unused frames per type, non-repeating
  connectives, ≤ 1200 chars, quiet line) and `sentenceFromEcoEvents`
  traceability; `ecoBiography` (≤ 6 people, role/lineage/version/faith in
  lifeSummary ≤ 400, birth + Maker version memories, conception, schema caps);
  full corpus validator (≥ 6 frames per event type, ≥ 30 connectives, ≥ 3,000
  fragments, new slots); Eco engine routes CHRONICLE and BIOGRAPHY through the
  corpus; `scripts/eco/validate.mjs` runs full phase (3,038 / frames 168 /
  connectives 68 ok).
- **P7 gate fix (C-HABITS).** The gate found 8 C-HABITS never registered
  (`checking_a_told_fact`, `preaching`, `drought_prophecy`, `hunch_prophecy`,
  `scribing`, `reading`, `incitement`, `defence`) and `worship` split into two
  ids. All 8 are now registered with the contract conditions/chances/actions
  (READ also accepts a target artifact so the 2-tile reading habit can walk to
  it), `worship` is one habit with two windows, `habits.registry.test.ts`
  asserts the exact 22 ids, and `habits.test.ts` covers all 8 with 8 tests.

## Deviations and notes

1. **Snapshot/new fields (additive).** `Draft.isMessenger` carried through
   `assignRoles`; `WorldRunner.recoverMindResult` / `trackRecoveredRequest`;
   `EcoPart` connective/role/lineage/faith/version/conception; new corpus slot
   catalog entries; `runEra` applies ready Eco results; `habits.ts` supports
   `windows` for the two-window worship habit; READ accepts an artifact target.
2. **Client e2e spec name.** `e2e/world-ages.spec.ts` (not `ages.spec.ts`)
   because the serial suite relies on `setup.spec.ts` sorting first.
3. **Flakes and test runner bounds.** Vitest workers capped at
   `min(8, availableParallelism() − 2)` after 36-worker `onTaskUpdate` RPC
   timeouts; S12 30-day sweep split into three 10-day tests with hourly yields;
   era bound/religion tests and soak pumps yield to the event loop;
   `murmurChat` waits for WS hello and resolves on reply/typing-off; soak C-PERF
   warm-up. Assertions unchanged.
4. **C-PERF reality check for P8.3.** Server+Eco soak measured 58.7 ticks/s
   with 30 founders at Max (P7.6/7.8-era); rematerialized 300 humans ~60
   ticks/s; sim-only chunked bench ~5,700 ticks/s and 30-person step(6) ~1.6k
   ticks/s. P8.3 must measure and address the C-PERF targets without weakening
   them.
5. **C-ECO corpus at 3,038 fragments** (≥ 3,000 minimum); validator full
   phase run in `scripts/eco/validate.mjs`.

## Next

P8 — Release 1.0.0: security, accessibility, performance, documentation,
optional live acceptance, Eco quality gate, blocker sweep and release.
