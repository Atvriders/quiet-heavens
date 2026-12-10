# P4 The Creator: Implementation Plan

> **For agentic workers (DeepSeek):**
> - Do the tasks in the order of `docs/plans/00-INDEX.md`, each with the standard task loop (START_HERE §3.2). When a task is done, start the next one immediately.
> - **Never stop here.** No task, gate, report or push in this plan is a stopping point (START_HERE RULE 0). The phase gate at the end is a step: run it, squash, push, write the phase report, then go straight on to P5.1.
> - If something blocks a task, follow START_HERE §3.5 and keep going.

**Goal:** The player's whole toolset works:
- speaking to one person or a group, with real replies;
- prayers reaching an inbox;
- commandments compiled into checkable rules, with compliance tracked;
- the faith metric, computed exactly and traceably;
- the signature and awareness;
- hidden facts and verified revelation;
- vows, miracles and the Ledger;
- charts.

**Architecture:**
- Server: `http/routes/{threads, prayers, covenant, ledger, stats, objects, miracles}.ts` and `creator/service.ts`.
- Sim: `creator/` (deliver, reachability), `covenant/` (rules, checker), `metrics/faith.ts`, `metrics/awareness.ts`, `facts/`, `vows.ts`.
- Mind: the REPLY and COMPILE kinds are already rendered; this phase wires them.

**Spec:**
- contracts: C-COVENANT, C-FAITH, C-AWARE, C-REVELATION, C-MIRACLES, C-BELIEF, C-STORY (origin only), C-EVENTS (creator.*, covenant.*, signature.*, awareness.*, revelation.*, fact.*, miracle, vow.*), C-API (threads, prayers, covenant, address-mode, miracles, ledger, stats, objects), C-WS (chat, typing, prayer)
- `03-prompts.md`: P-REPLY, P-COMPILE
- design: §9, §10

## Global constraints
- **Reachability is enforced server-side and in the sim.** In messenger mode, only the messenger is reachable (409 `not_reachable`). The dead are never reachable.
- **Every Creator act writes a Ledger row in the same transaction as its effect.**
- **The faith formula is exactly C-FAITH.** Every daily update writes its components to `stats.extra_json`.
- **No puppeting.** No API or UI can set a human's action, words, beliefs or needs. The P4.7 test enumerates routes and checks this.

## Review focus
1. **Group threads:** one REPLY per recipient, and the faith "talk" counted per speaker, not per thread (P4.1).
2. **Unknowing violations moving faith.** A distinguishing test: knowing versus unknowing violation (P4.3).
3. **EMA warm start versus steady state.** The first-day value must dominate, and later values decay at α_min. A multi-day fixture computed by hand (P4.4).
4. **Awareness rising without a sighting.** A level-2 tag from someone with no sighting must not raise them to 2. Only a sighting grants level 1, and tags only raise people already at ≥ 1 (P4.5).
5. **A revelation verified by a non-witness.** It must count only if the recipient did the action or was within 6 tiles (P4.6).

---

### Task P4.1: Threads, delivery and REPLY round-trip

**Files:**
- `packages/server/src/creator/threads.ts` (create a thread, post a message, statuses `pending` → `delivered`/`failed`);
- `http/routes/threads.ts`, `ws/hub.ts` (`chat` and `typing` messages);
- `packages/sim/src/creator/deliver.ts` (`deliverCreatorMessage`: a revelation memory per recipient, salience 10, a REPLY request per recipient with group context, belief `heardVoice`, trustInVoice +0.05, a Story created (C-STORY origin));
- `creator/reach.ts`;
- `features.push('creator')`, and add `creator` to `ci/smoke-features.txt` (smoke step: post a message to a founder and await the reply within 60 s Eco).

- [ ] **Tests:**
  - **S2 (Eco, scripted REPLY via the mock):**
    1. Message one founder.
    2. Within 1 game hour a `creator.reply` arrives in the thread, and the WS sends `typing on` then `off`.
    3. The Ledger holds both messages.
    4. At the next midnight, that founder's faith is > 0 with T/A/X equal to values recomputed from the logged tags (cross-check helper).
  - **Group thread** of 2 → 2 REPLY requests, each user prompt containing "also felt it". Both replies are posted to the same thread.
  - **The dead:** a message to a dead human → 409 `not_reachable`.
  - **Messenger mode:** a thread with a non-messenger → 409.
  - **Delivery:** creates `memories` rows of kind `revelation`, importance 10, `core:1`, and a `stories` origin with fidelity 1 for each recipient.
- [ ] **Commit:** `P4.1: threads and replies`.

### Task P4.2: Prayers and the inbox

**Files:** `packages/sim/src/creator/prayers.ts` (a PRAY to the Creator creates a Prayer from the mind's `prayer` text or the template; tracks unanswered days and applies the trustInVoice decay), `server/http/routes/prayers.ts`, the WS `prayer` message, and auto-pause on prayer (setting).

- [ ] **Tests:**
  - A forced drought (test hook) in a 2-founder world with FOCAL minds and a scripted PLAN that has a prayer → a Prayer row appears and the WS `prayer` is sent; the world auto-pauses when `autoPause.prayer` is on.
  - **Unanswered:** after 3 days unanswered, trustInVoice decreases by 0.02/day (multi-call, 5 days).
  - **Dismiss** → status `dismissed`. Answering by opening a thread with the person → status `answered`.
- [ ] **Commit:** `P4.2: prayers`.

### Task P4.3: Covenant (compile and comply)

**Files:**
- `packages/sim/src/covenant/{rules.ts, checker.ts, knowledge.ts}` (knownRules from revelations and stories with fidelity ≥ 0.3);
- `packages/mind/src/templates/compile.ts` (the Eco pattern compiler, C-COVENANT);
- server `creator/covenant.ts` (a commandment message → COMPILE request (smart tier) → `Sim.applyCovenant`) and its routes.

- [ ] **Tests:**
  - **S3:**
    1. The commandment "Do not eat the fruit of the Violet Tree" compiles (template compiler) to one FORBID `EAT_FROM` on `landmark:violet_tree`, `checkable: true`.
    2. A scripted violation on day 5 by founder A → `covenant.violated {knowing:true}`.
    3. A's Action component at day 6 is lower than complier B's (computed values pinned).
  - **Unknowing violation:** a human who never heard the rule violates it → the event is logged with `knowing:false`, and their faith components are unchanged versus a control run.
  - **Not checkable:** "Love each other" → `checkable:false`, kept as a story, and the Action component uses practice acts.
  - **REQUIRE:** "Pray every 7th day" → REQUIRE PRAY with `everyNthDay:7`. Missing the window gives compliance 0 for that day. While the window is open and unmet, PRAY gets +30 utility.
  - **Covenant check, BACKGROUND:** a founder who knows the Violet Tree rule, hungry next to the tree, rolls keep or break with the C-COVENANT formula.
    - On **keep**, EAT_FROM that tree is excluded for 24 game hours (they forage elsewhere), and the test counts as kept.
    - On **break**, `covenant.violated {knowing:true}`.
    - Over 1,000 trials, the keep rate matches the formula within 3σ.
  - **Covenant check, FOCAL:** the same situation raises a DECIDE `keep_rule`, at most once per rule per game day. A scripted "keep" blocks the action.
  - **LIE:** "Do not lie" compiles with `checkable:false`.
- [ ] **Commit:** `P4.3: covenant`.

### Task P4.4: The faith metric

**Files:** `packages/sim/src/metrics/faith.ts` (daily counters filled from applied mind tags, PRAY actions, practice acts and compliance; the midnight update per C-FAITH; world and people aggregates), `metrics/stats.ts` (stats rows with components), and server `http/routes/stats.ts` (series).

- [ ] **Tests:**
  - **Hand-computed fixture, 5 days:**
    - day 1: utterances with stances [1, 0.5]; 4 creator thoughts; no rules; 1 prayer;
    - day 2: none;
    - day 3: one utterance with stance −1; 0 thoughts;
    - days 4–5: none.

    Assert T, A, X and faith after each day to 1e-9, using `n` and α exactly as in C-FAITH (warm start, then α_min).
  - **Fade:** a person who stops thinking of the voice loses A at α 0.07 per day (multi-call, 30 days, compared with the closed form).
  - **Never heard:** someone who never heard of the Creator stays at 0, even if their tags randomly say `thinksOfCreator` (guarded).
  - **Knowing earns nothing:** someone who knows a FORBID rule but faces no covenant test for 10 days gets an Action component from practice acts only, which is 0 here. Their faith doesn't jump by 35. This distinguishes the rule from passive compliance.
  - **World faith** is the mean over people aged ≥ 5 only (a fixture with a 3-year-old).
  - **Traceability:** each stats row's `extra_json` holds that day's raw `talk_d`, `attention_d`, `action_d`.
- [ ] **Commit:** `P4.4: faith`.

### Task P4.5: Signature and awareness

**Files:** `packages/sim/src/metrics/awareness.ts` (sky, riverbed and summit rolls per C-AWARE; levels from REFLECT/REACT tags; the two-places hint passed to the context builder), client `ui/SignaturePanel.tsx` (shows the sigil stars highlighted, the riverbed stones, and who has seen what — Creator-only).

- [ ] **Tests:**
  - **S14:** an astronomer (ASTRONOMY, curiosity 1) doing OBSERVE_SKY on clear nights with `discoveryChanceMultiplier` 50 sights the sky sigil within 10 nights → `signature.sighted` and level 1. Scripted REFLECT tags `meaningful` then `maker` raise the level to 3. World awareness > 0.
  - **Riverbed:** with a forced drought and level < 0.25, a human within 3 tiles of the wide stretch can roll. At level 0.5 they cannot (distinguishing).
  - **Summit:** arrival at the peak at 12:00 on a clear day rolls. At 18:00 it does not.
  - A `maker` tag from someone at level 0 does not change their level.
  - Levels never decrease (multi-call).
  - **S4 (full, Eco with scripted minds):**
    1. 2 FOCAL founders who know the Creator; `forceWeatherRegime('drought', 40)` from summer day 1.
    2. River level < 0.25 by day 35.
    3. The riverbed sigil is visible: `views.staticMap()`'s stones are flagged visible to the renderer through `weatherNow().day.riverLevel < 0.25`.
    4. ≥ 1 Prayer row exists.
    5. Daily stats show a day with hydration < 50 for someone.
    6. After the drought ends, a scripted REFLECT whose insight mentions "rain" is applied, and the test asserts a memory containing "rain" exists after the drought's end.
- [ ] **Commit:** `P4.5: signature and awareness`.

### Task P4.6: Hidden facts and revelation

**Files:**
- `packages/sim/src/facts/{generate.ts, reveal.ts, verify.ts}` (stone flaws with p 0.6; idols inheriting a mapped flaw (wired in P5); 1% buried tiles; future weather on demand; BREAK, DIG and INSPECT reveal; TIME facts reveal at their day);
- server `http/routes/objects.ts`;
- the message `factId` attachment flow.

- [ ] **Tests:**
  - Facts generation is deterministic for the same seed. About 60% of stone nodes have a flaw (bounds 50–70% over seed 1).
  - **Partial S10 on a stone node** (the full idol version is in P5):
    1. The Creator tells founder A about a stone's flaw (`factId` attached).
    2. A BREAKs that stone → `fact.revealed` and then `revelation.verified`.
    3. trustInVoice +0.3, a core memory with importance 10, attention +3 that day, and a REACT with salience 9 requested.
  - **Not a witness:** the same reveal by B while A is 20 tiles away → **no** verification for A (distinguishing).
  - **Future weather:** a fact told on day 10 ("rain in 3 days") is verified on day 13 when it comes true.
- [ ] **Commit:** `P4.6: hidden facts`.

### Task P4.7: Vows, miracles, address mode, creation window and the Ledger

**Files:** `packages/sim/src/vows.ts`, `sim/creator/miracles.ts` (C-MIRACLES), server `http/routes/{miracles,addressMode,ledger}.ts`, and the Ledger rows for world creation and human creation. Includes a no-puppeting route audit test.

- [ ] **Tests:**
  - `noWonders` on → POST miracle → 403 `vow_no_wonders`.
  - With `noWonders` off:
    - `rain` → tomorrow's weather `override:'miracle_rain'` with precip 15;
    - witnesses within 10 tiles get a REACT with salience 9;
    - a Ledger entry is written.
  - **Address mode** switch → a `vow.changed` event and a Ledger row.
  - **No-puppeting audit:** enumerate every Fastify route registered by an app built with `NODE_ENV=production` (test-only routes are excluded because they don't exist there). None accepts a body that sets a human's needs, action, traits, beliefs or memories. The allow-list is fixed in the test, so a new route fails the test until it is reviewed.
- [ ] **Commit:** `P4.7: vows and ledger`.

### Task P4.8: Client (Voice, Prayers, Covenant, Ledger, Charts, beliefs)

**Files:**
- `packages/client/src/ui/voice/{VoiceDrawer.tsx, ThreadList.tsx, Compose.tsx}` (commandment toggle, "attach hidden fact" chip, typing indicator, translate toggle per reply);
- `ui/PrayersInbox.tsx`, `ui/CovenantPanel.tsx` (rules with their text and compliance counts), `ui/LedgerPanel.tsx` (headed "The Vows"), `ui/Charts.tsx` (faith over time for world, people and selected human; awareness; population; uPlot or hand SVG);
- Inspector belief section (conception, stance, T/A/X, known rules with fidelity, trustInVoice, awareness, sightings);
- `e2e/creator.spec.ts`.

- [ ] **Tests:** `e2e/creator.spec.ts` (Eco):
  1. Open the Voice to founder A and send "Do you know who made you?". A reply appears, the typing indicator shows and hides, and the Ledger shows both messages.
  2. Send a commandment → the Covenant panel lists one rule.
  3. Force a drought (test route) → a prayer appears in the inbox. Auto-pause triggers.
  4. Charts show a faith line for A after one game day.
  5. With `noWonders` on, the miracle buttons are disabled with the tooltip "You vowed: no wonders.".
- [ ] **Commit:** `P4.8: client creator`.

### Task P4.9: Eco replies to the Creator, and prayers

**Files:**
- `packages/mind/src/eco/nlu/{normalize.ts, intents.ts, entities.ts, sentiment.ts, state.ts}`;
- `packages/mind/eco/corpus/{reply,prayer}.yaml`;
- `packages/mind/eco/fixtures/creator-messages.yaml`: 60 labelled messages written by the builder, varied in style and length.

- [ ] **Tests:**
  - **Intent accuracy:** on the 60 labelled messages, the detected intent matches the label ≥ 85%. Put the confusion matrix in the evidence.
  - **Echo:** every reply to a message that names an entity (a person, place, landmark or concept noun) mentions that entity or its native word.
  - **Contact state:**
    - a second message gets a `repeat` core, not a `first` one;
    - after 30 silent game days, an `after_silence` core;
    - after unanswered prayers, an `after_unanswered` core.
  - **Comprehension:** a long abstract message ("I am the ground of all being…") gets an in-character partial-understanding reply (its core comes from intent `unclear` and echoes any entity it caught), not a non-sequitur.
  - **Coverage:** the C-ECO minimums for REPLY and prayers are met.
  - **S2 in Eco:** with `typingDelay` on, the reply arrives after a typing indicator lasting 1.2–4 s, and faith is > 0 at the next midnight.
- [ ] **Commit:** `P4.9: Eco replies`.

### Phase 4 gate (a step, not a stop)

The standard gate procedure (START_HERE §3.4: the full suite in a fresh clone), plus these phase checks. Logs go in `evidence/GATE-P4/`.
- The production rehearsal smoke passes with features up to `creator`.
- S2, S3 and S14 pass, and S10 partially.

Then squash into `P4: creator`, push (START_HERE §4), write `PHASE_REPORT_P4.md`, and start P5.1 immediately.
