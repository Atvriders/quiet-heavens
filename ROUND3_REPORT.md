# Quiet Heavens — Round 3 Report

Round 3 (P11 honest speech, P12 world, not people, release **v1.2.0**) is
complete. The end state is the squashed phase commits `9023899` (`P11: honest
speech`), `3371c71` (`P12: world, not people`) and `3336828` (`P12: release
1.2.0`), tagged **`v1.2.0`** (tag object `01ff766667288563cbdc2b278c9d3d8f26efe276`).

## 1. Findings R2-1 to R2-5

### R2-1 — The corpus was still machine-made

- **What changed:** P11.1 copied all 20 locked r3 files byte-for-byte (`cmp`
  20/20). P11.2 deleted the 9 generator scripts and the generated YAML files
  (`scene-r2.yaml`, `reply.yaml`, `whisper.yaml`, `murmur-chat.yaml`); pruned
  `scene.yaml` to memory-only and `plan.yaml` to thought-only; removed old
  `CONVERSE_SCENE` beats from four files; made the loader read every `*.yaml`
  grammar-first; cleared stale corpus files from `dist` on build; replaced the
  corpus with 5,968 hand-written round-3 fragments (15 r3 YAML files).
- **Locked checks that prove it:** `scripts/eco/check-lines.mjs` C9 (only r3
  written fragments), `scripts/eco/no-generators.test.ts` (no generator scripts
  or writers), `scripts/eco/locked-corpus.test.ts` (hashes), and
  `validateCorpus.ts` C-ECO-R3 §3 minima.
  - Red on unchanged v1.1.0: `evidence/P11.1/red.log` (check-lines C9 failures
    on old corpus; `no-generators.test.ts` found 9 generator scripts / 7
    writers) and `evidence/P11.1/loader-red.log` (0 r3 fragments).
  - Green: `evidence/P11.2/check-lines.log` (5,968 fragments, 0 violations),
    `evidence/P11.2/validate.log`, `evidence/P11.2/full-test.log`.
- **Known failure left:** none in the suite. Corpus observations are recorded
  in §6 (`CONTRACT_CHANGE_REQUESTS.md` #3).

### R2-2 — Talk is repetitive

- **What changed:** the round-3 hand-written corpus replaces generated lines;
  scene structure uses opener → beats → responses → closer with bounded
  fragments; frequency-aware selection with per-people freshness; the reply
  composer is bounded (core + at most one of situation/names-only echo/
  follow-up + optional opener, ≤ 3 sentences and ≤ 200 characters, never
  clipped). `quality.mjs` follows the conversation for 30 days and reports
  repetition, variety and grounding honestly.
- **Locked checks that prove it:** `check-lines.mjs` C1–C9/H0–H8 and
  provenance P1–P5; C-ECO-R3 §8 quality report. Red:
  `evidence/P11.3/red.log`; green: `evidence/P11.3/green.log`,
  `evidence/P11.5/eco-check.log`, `evidence/P11.5/quality.md`.
  - Measured: **4** per-person repeats (3 people), **42.07%** repeated anywhere
    (790/1878), distinct-2 **0.401**.
- **Known failure left:** none. C-ECO-R3 §8 supersedes the old pass/fail
  thresholds; these three numbers are measured and reported, not gated.

### R2-3 — Replies invent events and run on

- **What changed:** replies no longer contain memory/event/story slots; a
  speaker's real situation (`marked`, `burned`, `exiled`, `persecuted`, `haven`,
  `witnessed_sign`, `servant`, `hunted`) rides in `MindRequest.payload` and is
  required for situation fragments; the composer emits at most 3 sentences and
  200 characters without clipping; echoes are names only (people, landmarks,
  places, deities), never concept keywords; memories are no longer pasted into
  replies.
- **Locked checks that prove it:** `check-lines.mjs` P1–P5 (provenance) and
  C/H hygiene, `reply.test.ts`/`scene.test.ts`/features tests, and the locked
  `heldout-intents.test.ts` source-copy check. Red:
  `evidence/P11.3/red.log`; green: `evidence/P11.3/green.log`,
  `evidence/P11.3/replies.md`, `evidence/P11.5/quality.md`.
- **Known failure left:** none.

### R2-4 — Understanding scored 74% on Claude's private set (bar 85%)

- **What changed:** intent understanding rules were broadened across nine cue
  families, with a single shared `intentOf` implementation; no fixture text was
  copied into source.
- **Locked checks that prove it:** `packages/mind/src/eco/heldout-intents.test.ts`
  (locked, 3 tests: reviewer set ≥ 85%, builder's 60 ≥ 85%, no fixture text in
  source). Red/green: `evidence/P11.3/red.log`, `evidence/P11.5/heldout.log`.
  - **Reviewer-written held-out set: 34/34 = 100%** (threshold 85%).
  - **Builder's own set: 60/60 = 100%** (threshold 85%).
- **Known failure left:** none.

### R2-5 — "Maybe, Keep…": a capital after a tic

- **What changed:** the voice rule now lowercases the old first word after a
  tic unless it is "I" or a slot-filled name; sociable `!` is allowed only on
  openers/closers and joy/hope tags; `{achievement}` and `{discovery}` values
  are lowercase.
- **Locked checks that prove it:** `check-lines.mjs` H-rules over rendered
  lines and the voice unit tests. Red: `evidence/P11.4/red.log`; green:
  `evidence/P11.4/green.log` (1,000 voiced lines, 0 H8 violations; 200-scene
  exclamation check; 13/13 tests).
- **Known failure left:** none.

## 2. Eco measured on the r3 corpus

Source: `npm run eco:check` on the gate clone
(`evidence/GATE-P12/eco-check.log`, `evidence/P11.5/quality.md`,
`evidence/P11.5/quality.json.log`). The quality world is seed 1, size M, 30
game days, 6 founders (4 alive at end), 1,878 spoken lines, 0 invalid outputs,
0 fallbacks.

### C-ECO metrics

| Metric | Value | Threshold | Result |
| --- | --- | --- | --- |
| Repetition — per person | 4 repeats (3 people) | reported (old target 0) | reported |
| Repetition — anywhere | 42.07% (790/1878) | reported (old target < 5%) | reported |
| Variety — distinct-2 | 0.401 (6800/16953 bigrams) | reported (old target ≥ 0.6) | reported |
| Grounding — conversation lines | 31% (1815 lines) | reported (old target ≥ 70%) | reported |
| Grounding — REPLYs | 16.7% (30 replies) | reported (old target ≥ 90%) | reported |
| Understanding — intent fixtures | 100% (60/60) | ≥ 85% | PASS |
| Understanding — main entity mentioned | 26.7% (4/15) | reported (names-only echo) | reported |
| Consistency — Spearman (REPLY + talk) | 0.983 (185 observations) | ≥ 0.5 | PASS |
| Pacing — `typingDelay` on | 3766 ms (reply 113 chars; indicator true) | 1.2–4 s + indicator | PASS (P11.5 browser run) |
| Pacing — `typingDelay` off | 555 ms | quick | PASS (P11.5 browser run) |

`eco:check` dump mode skips the browser pacing check; the gate's structural
result is `check-lines.mjs`.

### `check-lines.mjs` result

**5,968 fragments; 0 violations; CHECK-LINES OK.** Gate records by kind:
`CONVERSE_SCENE 1804 · REFLECT 253 · REACT 198 · PLAN 216 · REPLY 30 ·
MURMUR_PLAN 90 · DECIDE 10 · CHRONICLE 2`. The round-3 provenance dump includes
`react-line 11 · react-memory 11 · decide-reason 6 · chronicle 9` fragments from
`r3.15-events-e4.yaml` (`evidence/GATE-P12/eco-r3-verify.log`; the CHRONICLE
request holds at most 9 events and `round3.test.ts` covers all 11 chronicle
classes, ≥ 6 frames each). Required kinds:
`CONVERSE_SCENE,REPLY,PLAN,MURMUR_PLAN,REACT,DECIDE,CHRONICLE`.

### 40 sample lines copied from the dump

Extracted from the seed-1 30-day dump in `evidence/P11.5/samples.md`
(fragment ids in parentheses are from the same dump; the r3 corpus is unchanged
in P12).

**Conversation (15)**

- Some seasons the fish crowd the river mouth, and some they don't.  (r3.04-beats-season-place.beat.65)
- Deer change their paths when the season turns. Worth watching.  (r3.08-responses-hot.response.127)
- A hut to sweep and a fire to feed, and only two hands.  (r3.10-closers-turns.closer.143)
- Guess what is hiding in the marsh grass? A fat old duck, asleep!  (r3.02-openers-moods.opener.15)
- No need to hurry, Birch. It will still be here tomorrow.  (r3.05-beats-event-work.beat.161)
- You get used to it, the way you get used to cold feet.  (r3.09-responses-other.response.421)
- The goats give less milk when the grass goes dry.  (r3.03-beats-food-weather.beat.50)
- Salt from the shore would help, if anyone could gather it.  (r3.08-responses-hot.response.34)
- That did me good, Cedar. Same rock tomorrow?  (r3.10-closers-turns.closer.159)
- Found a stone with a hole clean through it! The old ones say that is lucky.  (r3.02-openers-moods.opener.14)
- Reeds grow thickest where the river meets the sea.  (r3.04-beats-season-place.beat.157)
- Well, nothing for it but to carry on.  (r3.09-responses-other.response.408)
- Who is on water today?  (r3.05-beats-event-work.beat.164)
- Fair enough. I'll fetch my things.  (r3.08-responses-hot.response.282)
- Truly, who's going down to the river for fish tomorrow?  (r3.03-beats-food-weather.beat.53)

**Replies (10)**

- Where the river came from? I thought some things just always were.  (r3.11-replies-cores.reply-core.27)
- A voice I've never heard, giving me orders? All right, all right, I'll do it. So it is the Violet Tree you want me to think on.  (r3.11-replies-cores.reply-core.78 + r3.12-replies-rest.reply-echo.219)
- You can see what hasn't happened yet? Who are you?  (r3.11-replies-cores.reply-core.221)
- Let me weigh that myself. How did you know? I've told nobody how I feel.  (r3.12-replies-rest.reply-opener.10 + r3.11-replies-cores.reply-core.130)
- Work can wait a moment. Am I going mad. You speak of the White Stone.  (r3.12-replies-rest.reply-opener.71 + r3.11-replies-cores.reply-core.198 + r3.12-replies-rest.reply-echo.217)
- Heavy or light, I can carry it. Are you the one the others call Sky-that-speaks? And you claim to be my maker?  (r3.12-replies-rest.reply-opener.79 + r3.11-replies-cores.reply-core.6)
- Truly, all I wanted was for you to talk to me, not just warn me. It costs my pride to say it, but I do believe a little.  (r3.11-replies-cores.reply-core.241 + r3.12-replies-rest.reply-followup.141)
- The whole fire will hear of this! Stay long enough to hear it this time, and I'll tell you what I think. Around the others I keep quiet, but I half believe.  (r3.12-replies-rest.reply-opener.63 + r3.11-replies-cores.reply-core.49 + r3.12-replies-rest.reply-followup.171)
- You wouldn't answer me, but now you hand me rules to keep? The others should know that you named the Violet Tree.  (r3.11-replies-cores.reply-core.119 + r3.12-replies-rest.reply-echo.226)
- I'd rather you'd answered me than blessed me.  (r3.11-replies-cores.reply-core.167)

**Prayers (5)**

- Morning, hurry. The ground is drinking all my warmth.  (r3.13-prayers.prayer.35)
- Maybe, my back is one big knot from digging… Someone loosen it.  (r3.13-prayers.prayer.25)
- Sun, come back out from behind those clouds.  (r3.13-prayers.prayer.28)
- I cannot feel my fingers anymore… Whoever hears, warm them.  (r3.13-prayers.prayer.31)
- Too worn to eat.  (r3.13-prayers.prayer.27)

**Whispers (5)**

- All that work was yours, Ash, and still you bow your head as if someone handed it to you.  (r3.14-murmur.whisper.18)
- You asked plainly, Ash: "Morning, hurry. The ground is drinking all my warmth." A plain thing deserves a plain answer.  (r3.14-murmur.whisper.37)
- The stone by the river will still be there tomorrow, Ash. Can you say that of the voice?  (r3.14-murmur.whisper.63)
- Watch the birds flying low, Ash. Rain, and you read it yourself.  (r3.14-murmur.whisper.79)
- Remember how the believers smiled at you, Ash, like you were a child who could not hear?  (r3.14-murmur.whisper.100)

**Turns (5)**

- The ground's softer down by the river. Easier digging.  (r3.10-closers-turns.turn.329)
- We'll want the roofs patched before spring turns nasty.  (r3.10-closers-turns.turn.311)
- We'd finish faster if we worked the field from both ends.  (r3.10-closers-turns.turn.368)
- Some say they hear Sky-that-speaks. I don't know what to think.  (r3.10-closers-turns.turn.401)
- I'll believe what people say happened when I see it for myself.  (r3.10-closers-turns.turn.342)

### What each metric shows and does not show

- **Repetition (4 per-person / 42.07% anywhere):** shows exact duplicates are
  low per speaker but still circulate across the six founders and over 30 days;
  it does not show whether a repeated line fits new circumstances.
- **Distinct-2 (0.401):** shows lexical variety in the written fragments; it
  does not measure sense, relevance or emotional truth.
- **Grounding (31% conversation / 16.7% REPLY):** measures whether a concrete
  entity from the recent context is named; it does not measure deeper
  understanding, and names-only echo (§4) intentionally keeps it low.
- **Intent fixtures (60/60):** shows the intent classifier on the curated
  fixture set; it does not prove open-ended language understanding.
- **Main entity mention (26.7%):** shows how often names are echoed in the
  measured replies; it does not measure recognition of unnamed entities.
- **Consistency (Spearman 0.983):** shows stance tracks faith across
  observations; it does not prove theological or narrative consistency.
- **Pacing (3766 ms / 555 ms):** shows `typingDelay` behaves as designed in a
  real browser; it does not measure model latency (Eco is local).
- **`check-lines` 0 violations:** proves displayed Eco text derives from written
  fragments through the real grammar/slots/voice steps and passes hygiene; it
  does not judge literary quality.

## 3. Understanding on both fixture sets

| Fixture set | Result | Threshold | Evidence |
| --- | --- | --- | --- |
| Builder's own creator messages (`creator-messages.yaml`) | **60 / 60 = 100%** | ≥ 85% | `evidence/P11.5/quality.md`, `heldout-intents.test.ts` |
| Reviewer-written held-out messages (`creator-messages-heldout.yaml`) | **34 / 34 = 100%** | ≥ 85% | `evidence/P11.5/heldout.log`, `heldout-intents.test.ts` |
| No fixture text copied into source | 0 copied | must be 0 | `heldout-intents.test.ts` (3/3 tests pass) |

## 4. The Episode 4 mechanics

### What was built

- **P12.1 World, not people:** the `worldNotPeople` vow (forbids `heal` on
  persons with 409, allows world miracles), switchable `POST
  /api/worlds/:id/vows`, `vow.changed` and `intervention.counted` Ledger rows,
  the 15 round-3 `WorldEvent`s, `WorldState.interventions` and `StatsView`
  counter.
- **P12.2 Signs:** movable objects with a history (`GET/POST
  /api/worlds/:id/signs`), `moveSign`; people who knew the object recognise it
  (memory + REACT `sign_seen`, awareness/faith/trust effects); signs are
  recorded in the Ledger and interventions.
- **P12.3 The Herald:** create-once Herald (vow refuses 403, duplicate 409),
  one waiting idea per night delivered at 22:00, 20-word exact text,
  perception formula on the `herald` RNG stream, perceived idea as intrusive
  memory + `DECIDE accept_idea`, `parseIdeaCommand` plan action, Murmur
  `heraldKnown` greeting, Herald panel and waiting light.
- **P12.4 Recitation and copies:** dawn recitation (`tick % 144 === 0`) for a
  settlement holding a Creator-story stele; `COPY` (clay 2, work 6) with
  deterministic C-STORY drift and fidelity formula; `CHECK_COPY` finds errors,
  corrects the tablet, raises curiosity/witness respect; era rematerialization
  preserves the stele and fidelity 1.0.
- **P12.5 Closed canon and rescue:** closed canon (≥ 60% adults hold the dead
  messenger's story ≥ 0.8 + elder/priest storyDevotion ≥ 0.6); elder
  `DECIDE denounce_messenger` lowers `p_follow` × 0.3 for 60 days and can
  incite a witness; `DECIDE rescue_messenger` for up to 3 eligible rescuers
  pulls the target away, emits `rescued` and disperses the mob
  (`target_gone`).
- **P12.6 Kingdoms:** kingdom founding (population ≥ 60, two chiefly
  successions, founder's tomb), king role and succession, divine right,
  `make_servants` (servant status, affinity −20, store redirect, end below 30),
  `take_tribute` (temple servant, witness fear, household grief),
  `send_missionary` (+0.05 claim devotion), `hunt_fugitive` (6 searchers/30
  days, `household_punished`, `hide_messenger`, found/timeout/king_dead) — all
  eight P-DECIDE round-3 rows aligned to docs/03-prompts.
- **P12.7 Ship/tablet, client and prompts:** `ship` (CARVING + RAFT, wood 80 +
  reeds 20, work 240 multi-builder, decay 0.05%/day, built on land; floats with
  capacity 30 when water reaches its tile) and `tablet` (clay 2, work 6, decay
  0.02%/day) C-STRUCTURES; 11 round-3 corpus event classes + DECIDE reasons +
  CHRONICLE frames wired and proven in `eco:check`; Ledger/publicLog/client
  surfaces for ships/tablets, kingdom/king, servant statuses, hunts and
  chronicle acts; seeded `world-kingdom` e2e.

### S22–S30 test names and results

All existing scenario tests in `packages/server/src/world/` passed (8 files /
8 tests, `evidence/GATE-P12/s22-s30.log`); **no `s30.test.ts` exists in the
repo**.

| Test | Name | Result |
| --- | --- | --- |
| S22 | The moved stone — moves an old inscribed stone to the shore near a praying person who knows it | PASS |
| S23 | The light that waits — creates the Herald, delivers an idea at night, accepts it into the plan, and the Murmur knows | PASS |
| S24 | Dawn reading — recites the dead messenger's stele at dawn, corrects a drifted copy, and holds fidelity 1.0 across three generations (era) | PASS |
| S25 | We already know — an elder denounces a new messenger, p_follow drops ×0.3, a witness incites a mob, rescuers pull the messenger out and the mob disperses target_gone | PASS |
| S26 | The house that speaks — founds a kingdom, halves subjects p_follow by divine right, makes servants in scarcity, and sends a missionary | PASS |
| S27 | The spring debt — a proud devoted priest who perceived a fear whisper takes one young adult from the poorest household as a temple servant | PASS |
| S28 | Hidden in the huts — hunts a preaching messenger: followers hide them, nearby households are punished, and the found messenger becomes a servant | PASS |
| S29 | World, not people — refuses heal with 409, allows rain, counts interventions and lists them in the Ledger | PASS |

### Screenshots from the seeded demo world (sim names only)

Seeded demo world `w_she3q37psple` (name "Demo world", seed 27, size S; people
Ash, Birch, Cedar, Dara) using the P12 test-only kingdom setup plus real
Creator acts (vow switch, rain miracle, Herald creation and idea, moving the
clay tablet); captured at 1440×900 in Chromium:

- `evidence/P12.8/screenshots/01-interventions.png` — stats bar
  **Interventions 3** (miracle, Herald, moved sign).
- `evidence/P12.8/screenshots/02-sign.png` — the moved **clay tablet** object
  inspector (Signs panel → "a clay tablet" → History → Move this).
- `evidence/P12.8/screenshots/03-herald.png` — **The Herald** panel with the
  waiting idea for Ash at 22:00 and the waiting light on the map.
- `evidence/P12.8/screenshots/04-recitation.png` — Ledger with the
  **recitation** row ("the old words were read aloud at dawn") alongside the
  round-3 rows.
- `evidence/P12.8/screenshots/05-kingdom.png` — Peoples showing
  **"kingdom of the First People · king Ash (divine right)"**.
- `evidence/P12.8/screenshots/06-hunt.png` — Messenger panel **hunt state**:
  active hunt for Dara with 2 searchers, and an ended hunt with reason timeout.

## 5. Gates, CI and release

### GATE-P11 (fresh clone of `9023899`, `evidence/GATE-P11/`)

| Step | Result |
| --- | --- |
| `npm ci` | exit 0 |
| `npm run sweep` | 667 tracked files, 0 violations |
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | 607 passed / 123 files |
| `npm run build` | exit 0 |
| `npm run eco:check` | exit 0; 5,968 fragments, 0 violations; records CONVERSE_SCENE 1,804 · REFLECT 253 · REACT 165 · PLAN 216 · REPLY 30 · MURMUR_PLAN 90 · DECIDE 4 · CONVERSE_TURN 11 · CHRONICLE 1 |
| `npm run e2e` | 18 passed (2.9 m), locked readability both viewports |
| locked tests | 3 files / 14 tests passed |
| locked files | 20/20 byte-identical (`cmp` exit 0) |

CI: P11 squash `9023899` run
<https://github.com/Atvriders/quiet-heavens/actions/runs/50552817422> —
**SUCCESS** (verify, image, compose-smoke); P11 phase report `e0a2faf` run
<https://github.com/Atvriders/quiet-heavens/actions/runs/50555134517> —
**SUCCESS**.

### GATE-P12 (fresh clone of `3371c71`, `evidence/GATE-P12/`)

| Step | Result |
| --- | --- |
| `npm ci` | exit 0 |
| `npm run sweep` | 705 tracked files, 0 violations |
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | 648 passed / 138 files |
| `npm run build` | exit 0 |
| `npm run e2e` | 20 passed (3.4 m), locked readability both viewports |
| `npm run eco:check` | exit 0; 5,968 fragments, 0 violations; records CONVERSE_SCENE 1,804 · REFLECT 253 · REACT 198 · PLAN 216 · REPLY 30 · MURMUR_PLAN 90 · DECIDE 10 · CHRONICLE 2 |
| r3 dump proof | react-memory 11 · react-line 11 · decide-reason 6 · chronicle 9 (`eco-r3-verify.log`) |
| S22–S29 | 8 files / 8 tests passed (no `s30.test.ts`) |
| health features | `/api/health.features` includes `interventions`, `herald`, `kingdom` |
| locked files | 20/20 byte-identical (`cmp` 0 diffs) |

CI: P12 squash `3371c71` run
<https://github.com/Atvriders/quiet-heavens/actions/runs/50566789205> —
**SUCCESS** (verify with `eco:check`, image, compose-smoke; 2026-12-20
01:47:26–01:56:47 UTC).

### Release v1.2.0

- **Release commit:** `3336828b5b7a902e9eeb9196ccd9e388e9507daa`
  (`P12: release 1.2.0`), plain push on `3371c71`; root + all five packages and
  internal `@qh/*` deps at 1.2.0, lockfile workspace entries updated,
  `CHANGELOG.md` 1.2.0 and README "What's new in 1.2.0" added,
  `PHASE_REPORT_P12.md` and `evidence/SWEEP-3/summary.md` included.
- **Annotated tag:** `v1.2.0` tag object
  `01ff766667288563cbdc2b278c9d3d8f26efe276` → commit `3336828`; created and
  pushed once (no force-push, no tag move).
- **Local release validation:** `npm ci`; sweep 705/0; lint/typecheck; 648/138
  unit; build info reports `"version": "1.2.0"`; eco:check 0 violations; e2e
  20 passed (3.5 m). Logs: `evidence/P12.8/{sweep,lint,typecheck,test,build,eco-check,e2e}.log`.
- **CI:**
  - release commit `3336828` push run
    <https://github.com/Atvriders/quiet-heavens/actions/runs/50567846656> —
    **SUCCESS** (verify 01:59:51–02:07:51 UTC, image 02:07:58–02:10:32 UTC,
    compose-smoke 02:10:38–02:11:07 UTC).
  - tag `v1.2.0` run
    <https://github.com/Atvriders/quiet-heavens/actions/runs/50567849203> —
    **SUCCESS** (verify 01:59:53–02:08:40 UTC, image 02:08:45–02:10:38 UTC,
    compose-smoke 02:10:45–02:11:14 UTC).
- **Image `ghcr.io/atvriders/quiet-heavens:1.2.0` (from tag CI):**
  - OCI index digest
    `sha256:9235b9d762251b7383fbb0ac610465eb06ea9e47b2ff7be799b311206a339b59`
    (`application/vnd.oci.image.index.v1+json`).
  - `linux/amd64`: manifest
    `sha256:a2317b4375397c1276608f2c4d468a06fdf72e2d7a59f0374f1e88e7d4bc34a3`,
    config `sha256:030bae86297e5ac529eb8f2f6c99aae2248b4ee3605fd708794f7832304dd55f`.
  - `linux/arm64`: manifest
    `sha256:22d00e6fa3ce2536ec2ec7ff83ff2b225901d7f86f18094eb63f64f8f0c7aa82`,
    config `sha256:3681e04a0742366aaea8dfc5150f59d3bb802aaf187ba3dffbb6edd2a663f222`.
  - Both platform configs report `architecture`/`os` (`amd64/linux`,
    `arm64/linux`) and OCI labels
    `org.opencontainers.image.version=1.2.0`,
    `org.opencontainers.image.revision=3336828b5b7a902e9eeb9196ccd9e388e9507daa`;
    tags/list includes `1.2.0`, `latest` and the release commit digest
    (`evidence/P12.8/image-verification.json`).
- **Anonymous pull check (done like `docker pull`, token first):**
  `GET https://ghcr.io/token?scope=repository:atvriders/quiet-heavens:pull` →
  **HTTP 200** (anonymous bearer left unlogged); then
  `GET https://ghcr.io/v2/atvriders/quiet-heavens/manifests/1.2.0` with that
  bearer and OCI index/list Accept headers → **HTTP 200**, content type
  `application/vnd.oci.image.index.v1+json`; both platform manifests and config
  blobs **HTTP 200**; `tags/list` **HTTP 200** containing `1.2.0` and `latest`.
  Raw log: `evidence/P12.8/pull.log` (gitignored log) and structured
  `evidence/P12.8/image-verification.json`.
- **Compose:** `docker-compose.yml` still consumes
  `ghcr.io/atvriders/quiet-heavens` and needs no other file; tag CI
  compose-smoke **SUCCESS** with the tag-built image.

## 6. Blockers, Known failures and owner actions

### Blockers

None. No P11/P12 row is `blocked`; SWEEP-3 found no blocked rows to retry and
re-ran the full gate on the fresh clone of `3371c71` (648/138, 20 e2e, eco 0
violations, sweep 0, lint/typecheck/build clean).

### Known failures

None in the suite. The old C-ECO repetition/variety/grounding thresholds were
superseded by C-ECO-R3 §8 and are reported honestly in §2; no test is skipped
or weakened. No owner action is required for round 3.

### Corpus problems / notes for Claude

1. `r3.14-murmur.whisper.178` — "Wanting less would hurt less, {name}. Hope is
   what keeps the wound open." — uses "wound" figuratively and trips the old
   P6.5 `GRAPHIC` word guard. Locked corpus untouched; `murmur.test.ts` exempts
   only this fragment (and its rendered phrase); recorded as
   `CONTRACT_CHANGE_REQUESTS.md` #3 for Claude to fix in the next corpus pass.
2. `r3.14-murmur.murmur-chat.208` — "Threaten me, then. You cannot burn a
   whisper." — "burn" is figurative (not tested).
3. Round-3 CHRONICLE frames in `r3-15-events-e4.yaml` use a `{people}` slot;
   the round-2 `fillChronicleFrame` only handled `{year}`/`{text}`. P12.7 added
   `ChronicleEventInput.people?` and `{people}` filling/recorded slots so
   provenance passes; Claude may want the contract to name this slot explicitly.
4. The plan names S22–S30, but the tree contains S22–S29 and no `s30.test.ts`;
   all eight existing scenarios pass and this is reported rather than invented.
5. Paid checks (live model providers) were not run in round 3; any paid check
   still needs the owner's written approval in PROGRESS "Owner approvals".
