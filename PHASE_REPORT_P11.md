# Phase 11 — honest speech (round 3)

Squashed phase commit `9023899` (`P11: honest speech`) on top of
`origin/master` `a23e28f` (P10 phase report). Tasks P11.1–P11.5 are `done`; the
gate passed fully on a fresh clone of `9023899`.

## Tasks

- **P11.1 Locked files in (red):** all 20 files from
  `~/quiet-heavens-handoff/round3/locked/` copied byte-for-byte (15 `r3-*` corpus
  YAML files + `check-lines.mjs`, `check-lines.test.ts`, `no-generators.test.ts`,
  `locked-corpus.test.ts`, `locked-corpus.json`); `cmp` 20/20 OK. Red on
  unchanged v1.1.0: check-lines shipped C9 failures on the old corpus,
  `no-generators.test.ts` found 9 generator scripts / 7 writers, and the loader
  saw 0 r3 fragments; `locked-corpus.test.ts` 2/2. Evidence:
  `evidence/P11.1/{cmp,red,loader-red}.log`, `summary.md`.
- **P11.2 The r3 corpus replaces the generated one:** 9 generator scripts
  deleted; `scene-r2.yaml`, `reply.yaml`, `whisper.yaml`, `murmur-chat.yaml`
  deleted; `scene.yaml` pruned to memory only (30) and `plan.yaml` to thought
  only (144); old `CONVERSE_SCENE` beat fragments removed from
  `mob.yaml`/`prophecy.yaml`/`religion.yaml`/`writing.yaml` (108). Loader now
  reads every `*.yaml` grammar-first (`loadCorpusFrom`); `copy-corpus` clears
  `dist/eco/corpus`; `validateCorpus.ts` implements C-ECO-R3 §3; corpus 5,968
  fragments, 11 grammar rules; `check-lines` 0 violations. Evidence:
  `evidence/P11.2/{red,green,check-lines,validate,full-test,lint,typecheck,sweep}.log`,
  `summary.md`.
- **P11.3 Short, true replies (composer and situations):** reply composer
  implements C-ECO-R3 §4 (core intent × contact plus at most one of situation
  p0.5 / names-only echo / follow-up p0.4, optional opener p0.35; ≤ 3 sentences
  and ≤ 200 characters, never clipped; no memory, event or story text).
  Sim `speakerSituation` covers all 8 situations (marked, burned, exiled,
  persecuted, haven, witnessed_sign, servant, hunted) and is carried in
  `MindRequest.payload.situation`; REPLY payloads carry `entityPlaces` and
  `entityDeities`; Echo entities are names only. Scene opener p 0.6 / closer
  p 0.5 measured over 1,000 seeded scenes at 61.6% / 49.5%; freshness × 0.1 per
  people in 30 days via server recent-fragment tracking. 30 quality-world
  replies saved and read. Evidence: `evidence/P11.3/`, including `replies.md`
  and `summary.md`.
- **P11.4 Voice tic rule:** after a tic the old first word is lowercased unless
  it is "I" or a slot-filled name; sociable "!" only on openers, closers and
  joy/hope lines; `{achievement}`/`{discovery}` slot values lowercase. 1,000
  voiced lines with 0 H8 violations; 200-scene exclamation check; tests 13/13.
  Evidence: `evidence/P11.4/`.
- **P11.5 Measure Eco honestly:** `npm run eco:check` exits 0 with 5,968
  hand-written fragments and 0 violations; `quality.mjs` implements C-ECO-R3 §8
  (structural gate + reported metrics) and dumps real `CONVERSE_TURN` records.
  40 sample lines copied to `evidence/P11.5/samples.md` and read. Evidence:
  `evidence/P11.5/`, including `quality.md` and `samples.md`.

## GATE-P11

Fresh clone of `~/quiet-heavens` at `9023899` (squashed phase commit; handoff
absent), logs in `evidence/GATE-P11/`:

| Step | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run sweep` | 667 tracked files, 0 violations |
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | 607 passed / 123 files |
| `npm run build` | exit 0 |
| `npm run eco:check` | exit 0; 5,968 corpus fragments, 0 violations; records: CONVERSE_SCENE 1,804 · REFLECT 253 · REACT 165 · PLAN 216 · REPLY 30 · MURMUR_PLAN 90 · DECIDE 4 · CONVERSE_TURN 11 · CHRONICLE 1 |
| `npm run e2e` | 18 passed (2.9 m), including the locked readability spec at both viewports |
| locked tests | 3 files / 14 tests passed (`locked-corpus`, `no-generators`, `check-lines`) |
| locked files | 20/20 byte-identical (`cmp` exit 0 in `evidence/GATE-P11/locked-cmp.log`) |

### C-ECO numbers measured in the gate

With the r3 corpus, measured honestly and **reported, not gated** per C-ECO-R3
§8 (numbers in `evidence/P11.5/quality.md` and `evidence/GATE-P11/eco-check.log`):

- **Repetition:** 4 per-person repeats across 3 people; **42.07%** repeated
  anywhere (790 / 1,878 lines).
- **Variety:** distinct-2 **0.401**.
- **Grounding:** conversation **31%** (1,815 lines); REPLY **16.7%** (30 lines).
- **Understanding (Eco intent fixtures):** **100%** (60/60) — PASS.
- Main entity mentioned: **26.7%** (4/15) — reported.
- **Consistency:** Spearman **0.983** (185 observations) — PASS.
- **Pacing:** 3,766 ms with indicator (113 chars) / 555 ms without — PASS.
- **Held-out understanding:** 34/34 = **100%** (3/3 fixtures).

Claude's r3-corpus baseline was distinct-2 0.39, repeats 39% and grounding 35%;
the measured values are close to it. No text or selection was changed to move a
number.

### Wording and original-lines gate

`check-lines.mjs` passed with **0 violations** over the 5,968 hand-written
fragments and the `eco:check` dump (C1–C9 and H0–H8), including the required
kinds `CONVERSE_SCENE,REPLY,PLAN,MURMUR_PLAN,REACT,DECIDE,CHRONICLE` and the 11
`CONVERSE_TURN` records. All 3 locked test files (14 tests) passed; no generator
script remains in `scripts/eco/`.

## Contract extensions and deviations

- **Extensions (additive, recorded in PROGRESS):** `EcoWorldView.situation?:
  string` (ext: r3); `MindRequest.payload.situation`; REPLY payload
  `entityPlaces` / `entityDeities`; server-side `payload.recentFragments`
  (`p:<fragmentId>` / `people:<fragmentId>`) tracked for 30 days in
  `MindService`. No existing field changed.
- **Contract changes applied (C-ECO-R3, written by Claude 2026-12-19):**
  validator §3 minima (12 profiles ×4 openings; 8 situations ×≥4 lines;
  ground/thought/memory/insight rejected from REPLY; king/queen/kingdom removed
  from the modern block-list); §1 replaced every REPLY fragment (r2 reply core
  test now checks r3); §8 made variety, repetition and grounding reported rather
  than gated (`eco.test.ts` logs grounding; P9.3 800-REPLY floor replaced by §3
  minimums); culture topic rate measured from fragment provenance; `quality.mjs`
  reports metrics without PASS/FAIL gating and follows Ash days 12–14 to dump
  `CONVERSE_TURN`. `fillChronicleFrame` lowercases a common starter after
  `, ; :` before `{text}` to satisfy H8 (no lines written).
- **Deviation / CCR #3:** locked r3 murmur line `r3.14-murmur.whisper.178`
  contains "wound" figuratively and trips the old GRAPHIC regex. The locked file
  was left untouched; `murmur.test.ts` exempts only that fragment;
  `CONTRACT_CHANGE_REQUESTS.md` #3 records it with evidence for Claude.

## Disagreements / decisions

No contract disagreement. Design/implementation choices kept: the r3 corpus is
the only source for rewritten kinds; old beat fragments were removed from files
not named in the plan when they held superseded kinds; the 40 samples were read
and no wording was edited. Corpus observations for Claude's next pass:

- `r3.14-murmur.whisper.178`: "wound" is figurative (CCR #3).
- `r3.14-murmur.murmur-chat.208`: "burn" is figurative (not tested).
- A terse voice can cut the r3 core "Am I going mad, or is a voice telling me
  secrets?" to "Am I going mad." (interaction with the voice rule; reported as
  an observation, not changed).

## Blockers and known failures

No blocked rows. The old C-ECO variety/repetition failures are superseded by
C-ECO-R3 §8 (reported above); no failing suite test remains. No owner action is
required for P11.

## 40 sample lines (from `evidence/P11.5/samples.md`)

### Conversation (15)

- Some seasons the fish crowd the river mouth, and some they don't.
- Deer change their paths when the season turns. Worth watching.
- A hut to sweep and a fire to feed, and only two hands.
- Guess what is hiding in the marsh grass? A fat old duck, asleep!
- No need to hurry, Birch. It will still be here tomorrow.
- You get used to it, the way you get used to cold feet.
- The goats give less milk when the grass goes dry.
- Salt from the shore would help, if anyone could gather it.
- That did me good, Cedar. Same rock tomorrow?
- Found a stone with a hole clean through it! The old ones say that is lucky.
- Reeds grow thickest where the river meets the sea.
- Well, nothing for it but to carry on.
- Who is on water today?
- Fair enough. I'll fetch my things.
- Truly, who's going down to the river for fish tomorrow?

### Replies (10)

- Where the river came from? I thought some things just always were.
- A voice I've never heard, giving me orders? All right, all right, I'll do it. So it is the Violet Tree you want me to think on.
- You can see what hasn't happened yet? Who are you?
- Let me weigh that myself. How did you know? I've told nobody how I feel.
- Work can wait a moment. Am I going mad. You speak of the White Stone.
- Heavy or light, I can carry it. Are you the one the others call Sky-that-speaks? And you claim to be my maker?
- Truly, all I wanted was for you to talk to me, not just warn me. It costs my pride to say it, but I do believe a little.
- The whole fire will hear of this! Stay long enough to hear it this time, and I'll tell you what I think. Around the others I keep quiet, but I half believe.
- You wouldn't answer me, but now you hand me rules to keep? The others should know that you named the Violet Tree.
- I'd rather you'd answered me than blessed me.

### Prayers (5)

- Morning, hurry. The ground is drinking all my warmth.
- Maybe, my back is one big knot from digging… Someone loosen it.
- Sun, come back out from behind those clouds.
- I cannot feel my fingers anymore… Whoever hears, warm them.
- Too worn to eat.

### Whispers (5)

- All that work was yours, Ash, and still you bow your head as if someone handed it to you.
- You asked plainly, Ash: "Morning, hurry. The ground is drinking all my warmth." A plain thing deserves a plain answer.
- The stone by the river will still be there tomorrow, Ash. Can you say that of the voice?
- Watch the birds flying low, Ash. Rain, and you read it yourself.
- Remember how the believers smiled at you, Ash, like you were a child who could not hear?

### Turns (5)

- The ground's softer down by the river. Easier digging.
- We'll want the roofs patched before spring turns nasty.
- We'd finish faster if we worked the field from both ends.
- Some say they hear Sky-that-speaks. I don't know what to think.
- I'll believe what people say happened when I see it for myself.

## Push and CI

- Squash `9023899` `P11: honest speech` pushed to `origin/master` (plain push
  on `a23e28f`); CI run
  <https://github.com/Atvriders/quiet-heavens/actions/runs/50552817422> —
  **SUCCESS** (verify, image, compose-smoke).
- Phase report commit follows; its run is recorded in PROGRESS "Pushes and CI".
