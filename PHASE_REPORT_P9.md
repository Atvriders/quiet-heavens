# Phase 9 — honest Eco and readable UI (round 2)

Squashed phase commit `857e74b` (`P9: honest Eco and readable UI`) on top of
`origin/master` `0c3bd92` (v1.0.0), plus one wording fix-forward `d47eb76`
(`P9: polish echo frame grammar`) for the echo-frame list wording. Tasks
P9.1–P9.8 are `done`; the gate passed on a fresh clone of `d47eb76`.

## Tasks

- **P9.1 Locked checks in (red):** copied all five locked files byte-for-byte
  (`cmp` exit 0 in P9.1 and again in GATE-P9); added root `eco:check` script,
  CI verify step, `.tmp` ignore; saved red evidence for check-lines, heldout,
  readability and missing `--dump-lines`. Evidence: `evidence/P9.1/`.
- **P9.2 Eco speech from written lines only:** removed `variety.ts`/`renderRich`;
  every displayed Eco unit renders written corpus fragments with grammar,
  slots, capitalisation and voice, and records `parts: [{fragmentId,text,slots}]`
  (additive result extension; server ignores). Added 1,568 `scene-r2.yaml`
  fragments (openers, grounded topic beats, responses, closers and
  CONVERSE_TURN lines), plus two 30-line growth rounds; `quality.mjs --dump-lines`
  writes raw-output provenance records for every produced kind. Known failures
  measured honestly over three recorded growth rounds: distinct-2 **0.099**,
  repetition 10 per-person / 25.16% anywhere. Evidence: `evidence/P9.2/`
  (`quality.md`, `attempts.md`, green engine/dump tests, corpus state).
- **P9.3 Replies that read as sentences:** 408 reply openers rewritten over 17
  intents × 12 real profiles (2 per cell, no shared 4-word ending >3); follow-ups
  remapped; `reply.echo.*` (14 `{entities}` frames), `reply.ground.*` (32 frames,
  never own name), written thought/memory/insight fragments; composer joins
  whole fragments only with exact ordered parts. Also added live-season
  `chronicle-event.yaml` frames and repaired event-slot corpus frames so every
  dumped unit derives. Evidence: `evidence/P9.3/`.
- **P9.4 Voice rules:** exact tic/anxious/sociable/terse/clipping rules verified
  with 1,000-line H7 test, sentence-opening tic/function-word test, and clipping
  test. Evidence: `evidence/P9.4/`.
- **P9.5 Intent detection on new wording:** general cue rules; own fixtures
  **60/60 = 100%**, locked reviewer-heldout **34/34 = 100%** (v1.0.0 was
  47.1%), no fixture text copied; new paraphrase test passes. Evidence:
  `evidence/P9.5/`.
- **P9.6 First contact is first:** shared `contactState()`/`SILENCE_DAYS` in
  contracts; deliver uses prior Creator messages (excluding current story and
  non-Creator stories), prior-contact silence and old open prayers; current
  message excluded from `priorContacts`/`priorMessages`; follow-up corpus
  cleaned of repeat-only "again" phrases. Five deliver tests cover first/repeat/
  30-day silence/open-prayer/non-"again" first Eco reply. Evidence: `evidence/P9.6/`.
- **P9.7 Readable and reachable controls:** C-THEME-safe contrast fixes for the
  header Log out button and parchment world-name links; creator/miracle toolbar
  rows wrap and scroll; setup project dependency keeps `setup.spec.ts` first.
  Locked readability green at 1280×800 and 1440×900; full e2e 17 passed; four
  screenshots saved and visually inspected (`evidence/P9.7/`).
- **P9.8 Report corrections:** added "Corrections (round 2)" to
  `FINAL_REPORT.md`/`PHASE_REPORT_P8.md` (GHCR public; C-ECO v1.0.0 measured on
  generated word chains; grounding/consistency construction caveat; intent
  fixture-origin caveat) and `CHANGELOG.md` Unreleased 1.1.0; closed the GHCR
  owner action with anonymous-token manifest HTTP 200 evidence
  (`evidence/P9.8/ghcr-public.log`); filled design §18 decisions in PROGRESS.
  Evidence: `evidence/P9.8/`.

## GATE-P9

Fresh clone of `~/quiet-heavens` at `d47eb76` (handoff absent), logs in
`evidence/GATE-P9/`:

| Step | Result |
|---|---|
| `npm ci` | exit 0 |
| `npm run sweep` | 601 tracked files, 0 violations |
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm test` | 526 passed / 103 files |
| `npm run build` | exit 0 |
| `npm run eco:check` | exit 0; 4,746 corpus fragments, 0 violations; required records CONVERSE_SCENE 2240, REPLY 30, PLAN 216, MURMUR_PLAN 90 (also REFLECT 253, REACT 147, DECIDE 4, CHRONICLE 1) |
| `npm run e2e` | 17 passed, including locked readability at both sizes and all axe/keyboard/reduced-motion/focus checks |

Locked files are byte-identical to `~/quiet-heavens-handoff/round2/locked/`
(`cmp` exit 0 for check-lines.mjs, check-lines.test.ts, heldout fixture,
heldout test and readability.spec.ts).

### C-ECO numbers measured in the gate

- Grounding: conversation **78.9%** (2,240 lines), replies **100%** (30) — PASS.
- Understanding: **100%** (60/60 fixtures), main entity mentioned **100%**
  (15/15) — PASS.
- Consistency: Spearman **0.980** (118 observations) — PASS.
- Pacing (P9.2/P9.3 measured): typing delay on **3,871 ms** / off **485 ms**,
  typing indicator true — PASS.
- **Known failures (C-ECO-R2 §4, after 3 recorded corpus-growth rounds):**
  variety distinct-2 **0.102** (2,754 / 27,107 bigrams) < 0.6; repetition **8**
  per-person repeats across 5 people, **24.47%** repeated anywhere. Recorded in
  `evidence/P9.2/attempts.md` and PROGRESS Known failures; never gamed.

### CI

- Phase commit/`master` CI: run <https://github.com/Atvriders/quiet-heavens/actions/runs/50388294112> — **SUCCESS** (verify with `eco:check`, image, compose-smoke) on `d47eb76`. The earlier squashed commit `857e74b` run 50388125312 was cancelled automatically when the wording fix-forward pushed; the fresh-clone gate was re-run on `d47eb76` and passed fully.

## 30 sample lines copied from the eco:check dump

1. **CONVERSE_SCENE** — "The morning tastes sweet when you are near, Dune, my trusted friend." — parts: scene.r2.opener.67
2. **CONVERSE_SCENE** — "Ash, the leaves are turning early this year. It is a small weight." — parts: scene.r2.beat.160
3. **CONVERSE_SCENE** — "I will not back down from that, Dune. It is as good a view as any." — parts: scene.r2.response.53
4. **CONVERSE_SCENE** — "Go and rest; you have done enough today." — parts: scene.r2.closer.40
5. **CONVERSE_SCENE** — "Cedar, my trusted friend, the day feels lighter with you here." — parts: scene.r2.opener.64
6. **CONVERSE_SCENE** — "We should share what we have while it lasts, Birch. Keep it in mind." — parts: scene.r2.beat.73
7. **CONVERSE_SCENE** — "Birch, you talk too much. I will look. The fire was witness." — parts: scene.converse_scene.response.363
8. **CONVERSE_SCENE** — "Maybe, Keep the fire alive tonight." — parts: scene.r2.closer.3
9. **CONVERSE_SCENE** — "Walk with me." — parts: scene.converse_scene.opener.51
10. **CONVERSE_SCENE** — "I found a patch of mushrooms under the trees." — parts: scene.r2.beat.67
11. **REPLY** — "I hold my ground before you. You wonder where we came from. I do not know who made the world, only that it was made. I will keep made and river in mind." — parts: reply.origin_question.opener.9, reply.origin_question.core.64, reply.echo.7
12. **REPLY** — "I am glad you came to speak. You set my feet in motion. You tell me to go. I am going. You pointed me toward the Violet Tree and water and tree." — parts: reply.command.opener.15, reply.command.core.152, reply.echo.12
13. **REPLY** — "My own mind is turning too. You foretell a coming wind. Rain or wind or days. I shall count them. You named rain to me." — parts: reply.prophecy.opener.2, reply.prophecy.core.393, reply.echo.3
14. **REPLY** — "My own mind is turning too. You hold my worry softly. The fear is smaller when you speak. The path leads to the grass near the Violet Tree." — parts: reply.comfort.opener.2, reply.comfort.core.225, reply.ground.4
15. **REPLY** — "I have work waiting at my hands. You show me what was hidden. Maybe, I shall look at it and see if it is true. You pointed me toward the White Stone and stone and ground." — parts: reply.revelation.opener.16, reply.revelation.core.353, reply.echo.12
16. **REPLY** — "I rise to meet your voice. You tell me you shaped the sky. If you made us, then you know what we are. I see maker and made in my mind. I think of the Violet Tree now." — parts: reply.identity_claim.opener.18, reply.identity_claim.core.24, reply.echo.13, reply.ground.22
17. **REPLY** — "I hold my ground before you. You say the river will rise. I prayed and nothing came. You say the weather will turn. I will watch the sky." — parts: reply.prophecy.opener.9, reply.prophecy.core.390
18. **REPLY** — "Sit with me and talk awhile. You wonder what lies beyond. I prayed and nothing came. I don't know who made the world, only that it was made! I have heard of made and sun and moon!" — parts: reply.origin_question.opener.14, reply.origin_question.core.71, reply.echo.2
19. **REPLY** — "I had a feeling you would speak. You command mercy for the stranger. I prayed and nothing came. If it is a law, I shall keep it as well as I can. I will keep the Violet Tree and fruit and tree in mind." — parts: reply.commandment.opener.2, reply.commandment.core.191, reply.echo.7
20. **REPLY** — "I weigh every word you say. You praise the work I did. I prayed and nothing came. I stand glad you saw it. You named hand and grain to me." — parts: reply.praise_blessing.opener.2, reply.praise_blessing.core.279, reply.echo.3
21. **PLAN** — "A quiet day is enough. The cold sets the order." — parts: plan.plan.thought.1164
22. **PLAN** — "The others come first today. I want a voice near me!" — parts: plan.plan.thought.1070
23. **PLAN** — "We will manage, as always. First the river." — parts: plan.plan.thought.1148
24. **PLAN** — "Let the day bring what it brings. Fire before anything." — parts: plan.plan.thought.1105
25. **PLAN** — "I will know the answer before the others. First I eat." — parts: plan.plan.thought.1050
26. **MURMUR_PLAN** — "Ash, they took the credit and forgot your name. Doubt is wiser than hope." — parts: murmur_plan.whisper.24
27. **MURMUR_PLAN** — "Ash, you said "I do not know who listens. Send a mild wind." and nothing answered. Doubt is wiser than hope." — parts: murmur_plan.whisper.50
28. **MURMUR_PLAN** — "Ash, the others eat while you go hungry. Doubt is wiser than hope." — parts: murmur_plan.whisper.76
29. **MURMUR_PLAN** — "Ash, a hard sky is coming within days. Perhaps no one has heard you anyway." — parts: murmur_plan.whisper.89
30. **MURMUR_PLAN** — "Ash, they whisper behind your back. Perhaps no one has heard you anyway." — parts: murmur_plan.whisper.105
