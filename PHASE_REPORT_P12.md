# Phase 12 — world, not people (round 3)

Squashed phase commit `3371c71` (`P12: world, not people`) on top of
`origin/master` `e0a2faf` (P11 phase report). Tasks P12.1–P12.7 are `done`; the
gate passed fully on a fresh clone of `3371c71`.

## Tasks

- **P12.1 World, not people — interventions and vows:** added the 15 round-3
  `WorldEvent`s, `WorldState.interventions`, `recordIntervention`, the
  `worldNotPeople` vow (default off, switchable and logged as `vow.changed`),
  `intervention.counted` + `LEDGER_EVENT_TYPES`, `POST /api/worlds/:id/vows`,
  `WorldSummary.vows.worldNotPeople`/`interventions`, `StatsView.interventions`
  and runner notification of WS listeners for paused worlds. 5 tests + S22
  green. Evidence: `evidence/P12.1/{red,green,full-test,typecheck,lint}.log`,
  `summary.md`.
- **P12.2 Signs:** object history for movable signs, `GET/POST
  /api/worlds/:id/signs` (`SignObjectView`), `moveSign`, `sign.moved` +
  Ledger row, witness recognition (`signSeenLog`, `seenSigns`, memory +
  REACT `sign_seen`), awareness/faith effects, vow refusal. 4 tests + S22
  green. Evidence: `evidence/P12.2/`.
- **P12.3 The Herald:** one-time Herald creation (`herald.created`,
  `vow_no_wonders` 403 / `herald_exists` 409), one waiting idea per day
  delivered at 22:00 (20-word exact text, perception formula on the `herald`
  RNG stream), `herald.delivered`/`herald.dissolved`, perceived idea gives
  intrusive memory + `DECIDE accept_idea` + context line, `parseIdeaCommand`
  plan step, Eco `accept_idea`, Murmur `heraldKnown` greeting, `GET/POST
  /api/worlds/:id/herald`, client Herald panel + waiting light. 7 tests + S23 +
  e2e `world-herald.spec.ts` green. Evidence: `evidence/P12.3/`.
- **P12.4 Recitation and copies:** dawn recitation at `tick % 144 === 0` for a
  settlement with a Creator-story stele (adults within 10, p 0.5, fidelity set
  to 1.0, once/settlement/day via `lastRecitationDay`); actions `COPY` (WRITING,
  clay 2, work 6, parent within 2) and `CHECK_COPY` (WRITING, work 6); tablet
  artifacts with deterministic C-STORY drop/swap drift and
  `fidelity = parent − 0.03 − 0.05·(1 − diligence)`; `copy_error_found`,
  curiosity +0.05, witness respect +5, tablet corrected to 1.0; era
  rematerialization preserves Creator-story stele + fidelity 1.0 across
  generations. 2 canon tests + S24 green. Evidence: `evidence/P12.4/`.
- **P12.5 A closed canon and rescue:** closed canon (living adults ≥ 60% hold
  a dead messenger's Creator story ≥ 0.8, elder/priest `storyDevotion` ≥ 0.6 →
  `voiceFinished` + `closedCanonStoryId`), elder `DECIDE denounce_messenger`
  (Eco p formula, `messenger_denounced`, `p_follow × 0.3` for 60 days, witness
  incite p 0.3), `DECIDE rescue_messenger` for up to 3 eligible rescuers
  within 10 → target pulled ≥ 5 tiles, `rescued`, mob dispersed
  `target_gone`. 3 canon tests + S25 green. Evidence: `evidence/P12.5/`.
- **P12.6 Kingdoms:** `groups/kingdom.ts` — kingdom founding (population ≥ 60,
  two parent→child chiefly passings, founder's tomb; `king` role, optional
  NAME job, `kingdom.founded`), eldest-living-child succession, divine right
  `p_follow × 0.5` unless the king follows; `make_servants` (status servant,
  affinity −20, gathered food/wood/stone to kingdom store, no exodus/migration,
  ends below 30); `take_tribute` (spring, fear whisper, pride/devotion gates,
  temple servant, unharmed, witness fear, household grief); `send_missionary`
  (season, differing claim, devotee travels/preaches, +0.05 devotion by
  affinity); hunts (`hunt_fugitive`, 6 searchers/30 days, household punishment,
  `hide_messenger`, ends found servant/timeout/king_dead). Denounce/rescue
  payloads aligned to P-DECIDE r3; king role + COMPILE golden updated. 5
  kingdom tests + S26/S27/S28 green. Evidence: `evidence/P12.6/`.
- **P12.7 The ship and the tablet, client and prompts:** C-STRUCTURES ext r3 —
  `ship` (CARVING + RAFT, wood 80 + reeds 20, work 240 multi-builder, decay
  0.05%/day, built on land; `shipsDaily` sets floating + capacity 30 when
  water reaches its tile, `StructureView.floating/capacity`; REACT
  `ship_built`) and `tablet` (clay 2, work 6, decay 0.02%/day; portable tablet
  artifact condition decays 0.02%/day). 11 round-3 event classes added to
  `EVENT_CLASSES` and `CHRONICLE_EVENT_TYPES`; `extractFeatures` honours
  `payload.eventClass`; `salienceFor`/`reactionTriggers` create the r3 REACTs;
  `recordPublicEvents` records r3 chronicle frames; `quality.mjs` injects one
  real REACT per r3 class, one DECIDE reason per mapped decision and a
  CHRONICLE over r3 frames so `eco:check` proves the written lines; six r3
  DECIDE reasons select via `extra.decision`; CHRONICLE `{people}` slots are
  filled/recorded. All eight P-DECIDE r3 rows wired. Ledger rows for every r3
  event + ship `structure.built`; `GET /api/worlds/:id/hunts`,
  `PeopleView.kingdom`, `HumanDetail.status/kingdom`; client ship/tablet pins,
  Peoples kingdom + king, Inspector servant/temple servant + kingdom, Messenger
  hunt state, Chronicle r3 acts; test-only `kingdom-setup` route and
  `e2e/world-kingdom.spec.ts`. Tests: `structures.test.ts` 2,
  `round3.test.ts` 4, e2e kingdom + locked readability green. Evidence:
  `evidence/P12.7/`.

## GATE-P12

Fresh clone of `~/quiet-heavens` at `3371c71` (squashed phase commit), logs in
`evidence/GATE-P12/`:

| Step | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run sweep` | 705 tracked files, 0 violations |
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | 648 passed / 138 files |
| `npm run build` | exit 0 |
| `npm run e2e` | 20 passed (3.4 m), including the locked readability spec at both viewports |
| `npm run eco:check` | exit 0; 5,968 corpus fragments, 0 violations; records: CONVERSE_SCENE 1,804 · REFLECT 253 · REACT 198 · PLAN 216 · REPLY 30 · MURMUR_PLAN 90 · DECIDE 10 · CHRONICLE 2 |
| r3 dump proof | `{"react-memory":11,"react-line":11,"decide-reason":6,"chronicle":9}` (the CHRONICLE request holds at most `CHRONICLE_MAX_EVENTS = 9` events; `round3.test.ts` covers all 11 chronicle classes, ≥ 6 frames each) |
| S22–S30 | S22–S29 present in the repo: 8 files / 8 tests passed (no `s30.test.ts` exists in the tree) |
| health features | `GET /api/health` → `features` includes `interventions`, `herald`, `kingdom` (`evidence/GATE-P12/health-features.json`) |
| locked files | 20 / 20 byte-identical (`cmp`; `evidence/GATE-P12/locked-cmp.log`) |
| locked tests | included in the 648-test suite (`locked-corpus`, `no-generators`, `check-lines`) |

### C-ECO numbers

`npm run eco:check` passed with **0 violations** over the 5,968 locked
hand-written fragments and the dump. The r3 provenance dump includes 11
`r3.15-events-e4` REACT line fragments and 11 memories (one per event class),
6 DECIDE reason fragments (one per mapped decision), and 9 CHRONICLE frames.
`npm run eco:check --require ...REACT,DECIDE,CHRONICLE` remains the locked
checker invocation; r3 coverage is established by the dump's actual fragment
provenance (see `evidence/GATE-P12/eco-r3-verify.log`).

## Contract extensions and deviations

- **Extensions (additive, recorded in PROGRESS):**
  - P12.1: `Vows.worldNotPeople`, `WorldState.interventions`, r3 events,
    `vow.changed` worldNotPeople, Ledger `intervention.counted`,
    `POST /api/worlds/:id/vows`, `StatsView.interventions`.
  - P12.2: `SignObjectView`, `signSeenLog`, `seenSigns`, `knownFactIds`,
    `GET/POST /signs`, `Sim.moveSign`.
  - P12.3: `HeraldView`, `herald.dissolved`, `state.herald`,
    `pendingHeraldIdea`, `herald`/`groups` RNG streams, `GET/POST /herald`,
    `MindRequest.payload.heraldIdea`, `MURMUR_CHAT.heraldKnown`,
    `DECIDE accept_idea`.
  - P12.4: `COPY`/`CHECK_COPY` action kinds, `ArtifactState.copyOfArtifactId`/
    `fidelity`, `lastRecitationDay`, `copyCheckLog`, era stele preservation.
  - P12.5: `voiceFinished`/`closedCanonStoryId`/`storyDevotions`,
    `StoryState.messengerId`, `denouncements`, `MobState.rescuerIds`,
    `Human.status`/`statusSinceTick`, `mob.dispersed target_gone`.
  - P12.6: `king` role (COMPILE golden updated), `KingdomState`, `HuntState`,
    people/human/belief fields, `state.kingdoms`/`state.hunts`, five kingdom
    DECIDE branches, aligned denounce/rescue payloads.
  - P12.7: `StructureView.floating/capacity`, `ArtifactState.condition`,
    `StructureDef.requires`, `PinKind` ship/tablet, `PeopleView.kingdom`,
    `HumanDetail.status/servantToKingdomId/servantUntilTick/kingdom`,
    `HuntView` + `GET /api/worlds/:id/hunts`, `ChronicleEventInput.people`,
    test-only `kingdom-setup` route.
- **Deviations:** none from locked files or thresholds (20/20 locked files
  byte-identical). `quality.mjs` injects the r3 REACT/DECIDE/CHRONICLE records
  for provenance; no locked checker was edited.
- **Disagreement/observation:** the plan names S22–S30, but the repo has
  `s22.test.ts` through `s29.test.ts` and no `s30.test.ts`; all eight existing
  scenario tests passed. Reported, not invented.

## Blockers and known failures

No blocked rows, no known failures. No owner action is required for P12.

## Push and CI

- Squash `3371c71` `P12: world, not people` pushed to `origin/master` (plain
  push on `e0a2faf`); CI run
  <https://github.com/Atvriders/quiet-heavens/actions/runs/50566789205> —
  **SUCCESS** (verify with `eco:check`, image and compose-smoke;
  2026-12-20 01:47:26–01:56:47 UTC). Recorded in PROGRESS "Pushes and CI".
- The phase report commit (this file, `evidence/SWEEP-3/summary.md`, and the
  1.2.0 release changes) follows and is tagged `v1.2.0`.
