# Phase 10 — faith under pressure (round 2)

Squashed phase commit `67d730e` (`P10: faith under pressure`) on top of
`origin/master` `c273289` (P9 phase report). Tasks P10.1–P10.7 are `done`; the
gate passed fully on a fresh clone of `67d730e`.

## Tasks

- **P10.1 Named-day prophecy contests (C-CONTEST):** `rain_on` exact-day claims
  from told rain facts (Eco p 0.8, ≥3 adults within 6), priest/prophet contest
  standing and p formula, first contester only, witness union cap 200, +10/−15
  respect, memory importance 8, non-follower follow decision +0.25, trust/devotion
  and loser offerings ×0.5 for 60 days, `prophecy.contested`; S17 green.
  Evidence: `evidence/P10.1/`.
- **P10.2 Persecution (C-PERSECUTION):** offering fall ≤0.6× + ≥3 followers near
  trigger, COUNTING counter, stake-ordered targets, one door/night at 22:00 by
  ≤4 agents, 2-night burn with storage loss + REACT, kin defence delay, first
  follower/ferryman mob, fear p_follow ×0.5 60 days, four end reasons, perceived
  `make_it_cost` whisper ×2 chance, `MARK_DOOR`/`BURN` actions, 16 new
  make_it_cost whisper lines. Evidence: `evidence/P10.2/`.
- **P10.3 Recant or stand:** exact p_recant formula and religion-stream roll,
  recant keeps property/removes tally/devotion +0.2/witnesses +5/1y follow block,
  stand +10 respect and next p −0.15, flee to messenger household, relic −0.2
  stub; S18 completed; mutation caught. Evidence: `evidence/P10.3/`.
- **P10.4 Hidden water, wells and the exodus (C-REVELATION water, C-STRUCTURES
  well, C-EXODUS):** water facts north of stone nodes in desert/scrub clusters;
  DIG reveals permanent water, 12-tick no-tech well; exodus leader/trigger/harm,
  destination water tile or ≥25-tile site with direction bias, join/mother/
  recanted/goats rules, night travel + shade rest + desert-summer thirst ×1.5,
  arrival DIG/well/settlement/new people/missing stayer skill; S19 green.
  Evidence: `evidence/P10.4/`.
- **P10.5 Relics (C-RELICS):** chips from broken/burned/abandoned inscriptions to
  first follower within 6 (life stream p0.9, linked story), parent most-used tool
  gifts at exodus/deathbed (p0.5, holders grow), holder retell keeps fidelity and
  full text, closest-kin passing at death, era relic counts; inspector exposes
  relics; S20 green; stream corrected to `life`; mutation caught.
  Evidence: `evidence/P10.5/`.
- **P10.6 The haven world (C-HAVEN):** `POST /api/worlds/:id/havens {humanIds}`
  (dead messenger + dead followers of that age; 409 living/wrong/second/already;
  12 companions max; haven can't grant havens); haven world kind haven, size S,
  seed hash(parent seed, humanId), no Murmur/droughts/wolves, memory decay off,
  aging/births/death off, creation closed, address anyone, inherited vows; keeps
  name/sex/traits/appearance/profile relationships/conception, faith floor 80,
  trust floor 0.8, top 20 memories copied as core, one hut per former household,
  spring by meadow; original sim untouched except one `haven.granted` Ledger
  entry; inspector haven link/eligibility; Worlds list marks Haven; S21 green.
  Evidence: `evidence/P10.6/`.
- **P10.7 Client, corpus and prompts:** map overlays for marked doors, burned/
  collapsed structures and active exodus routes; Inspector keepsakes and Haven
  companion picker/grant/open; Haven badge in Worlds list; Ledger/Chronicle
  pressure and haven acts; 90 r2 REACT fragments (6 new event classes ×4 groups),
  30 DECIDE reasons for the five r2 decisions, 36 CHRONICLE frames (6 each for
  six new event types), 68 r2 REPLY cores across all 17 intents ×4 contact states;
  P-DECIDE questionText/options wired for all five r2 decisions; `quality.mjs
  --dump-lines` emits real r2 REACT records and `eco:check` requires
  `REACT,DECIDE,CHRONICLE`; e2e `world-pressure.spec.ts` + axe checks; locked
  readability green. Evidence: `evidence/P10.7/`.

## GATE-P10

Fresh clone of `~/quiet-heavens` at `67d730e` (squashed phase commit; handoff
absent), logs in `evidence/GATE-P10/`:

| Step | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run sweep` | 631 tracked files, 0 violations |
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | 580 passed / 115 files (S17–S21 green) |
| `npm run build` | exit 0 |
| `npm run eco:check` | exit 0; 4,986 corpus fragments, 0 violations; CONVERSE_SCENE 2240, REFLECT 253, REACT 165 (incl. r2 classes), PLAN 216, REPLY 30, MURMUR_PLAN 90, DECIDE 4, CHRONICLE 1 |
| `npm run e2e` | 18 passed, including locked readability at 1280×800 and 1440×900 and `world-pressure.spec.ts` |
| smoke features | `persecution` and `haven` listed in `FEATURES`, `/api/health.features` source and `ci/smoke-features.txt`; smokeFeatures test 3 passed |

Locked files are byte-identical to `~/quiet-heavens-handoff/round2/locked/`
(`cmp` exit 0 in `evidence/GATE-P10/locked-cmp.log`).

### C-ECO numbers measured in the gate

From fresh-clone `eco:check` (`.tmp/eco-quality.md`, copied numbers in
`evidence/GATE-P10/eco-check.log`):

- Grounding: conversation **78.9%** (2,240 lines), replies **100%** (30) — PASS.
- Understanding: **100%** (60/60 fixtures), main entity mentioned **100%**
  (15/15) — PASS.
- Consistency: Spearman **0.980** (118 observations) — PASS.
- Pacing: dump-lines mode skips the browser pacing check (measured P9.2/P9.3:
  on 3,871 ms / off 485 ms with typing indicator — PASS).
- **Known failures (C-ECO-R2 §4 after 3 recorded growth rounds, never gamed):**
  variety distinct-2 **0.102** (2,773 / 27,084 bigrams) < 0.6; repetition **8**
  per-person repeats across 5 people, **24.47%** repeated anywhere.

Wording and original-lines gate: `check-lines.mjs` passed with 0 violations over
4,986 written fragments and the dump, including 1,146 r2-provenanced records
(12 r2 REACT records from the new event classes and 7 r2 REPLY records).

## Contract extensions and deviations

Extensions are listed in PROGRESS "Contract extensions" (P10.1–P10.7/client-r2):
additive prophecy contest fields/event; persecution/exodus/relic/haven events
and state; water fact/well; `RelicInfo`; `HavenLink`/config/summary/inspector
fields; `PressureView` and `burnedStructures`/exodus origin; `PublicEvent.kind`;
feature flags `persecution`/`haven`. No new contract deviations were needed in
P10; existing P3.4 stable-digit and O-CI deviations remain as recorded.

## Disagreements / decisions

No new contract disagreement. Design §18 choices kept/extended: DOM/SVG pressure
overlays over the Pixi map, companion checkbox picker defaulting to all eligible
companions, ChronicleReader also listing pressure/haven Ledger acts, and
in-repo original corpus lines only (no paid drafting).

## Blockers and known failures

No blocked rows. Known failures are the P9 C-ECO variety/repetition metrics above
(recorded in PROGRESS Known failures and `evidence/P9.2/attempts.md`); they were
not changed or gamed. No owner actions are required for P10.

## Push and CI

- Squash `67d730e` `P10: faith under pressure` pushed to `origin/master` (plain
  push on `c273289`); CI run
  <https://github.com/Atvriders/quiet-heavens/actions/runs/50409258026> —
  **SUCCESS** (verify with `eco:check`, image, compose-smoke).
- Phase report commit follows; its run is recorded in PROGRESS "Pushes and CI".
