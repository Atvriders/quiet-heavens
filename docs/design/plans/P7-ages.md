# P7 Ages: Implementation Plan

> **For agentic workers (DeepSeek):**
> - Do the tasks in the order of `docs/plans/00-INDEX.md`, each with the standard task loop (START_HERE §3.2). When a task is done, start the next one immediately.
> - **Never stop here.** No task, gate, report or push in this plan is a stopping point (START_HERE RULE 0). The phase gate at the end is a step: run it, squash, push, write the phase report, then go straight on to P8.1.
> - If something blocks a task, follow START_HERE §3.5 and keep going.

**Goal:** The long game:
- messenger mode (one per age, irreversible), with preaching and followers;
- the era model that fast-forwards centuries, aligned with the weather table;
- the chronicle;
- rematerialization into a living many-peoples world;
- export and import;
- restart safety;
- the performance soak.

**Architecture:** `@qh/sim/src/ages/` (messenger, ages, preaching), `era/` (convert, step, events, rematerialize), `chronicle/`; server `world/era.ts` (runs the era off the request path with progress over WS), `export/`.

**Spec:** contracts C-MESSENGER, C-ERA, C-GROUPS (site search, fork), C-LEXICON (drift), C-STORY, C-RELIGION, C-PERF, C-API (address-mode, messenger, control fastForwardYears, chronicle, export, import); prompts P-CHRONICLE, P-BIOGRAPHY, P-DECIDE (`follow_messenger`); design §9.7, §12, §14.

## Global constraints
- **During an era there are no Creator actions.** Thread posts return 409 `era_running`.
- **The era model is deterministic** (streams `era` and `weather`). Droughts in the event list must match the weather table's regime days.
- **Rematerialization caps** the total at 300 people (C-ERA), and marks scaled peoples "represented".
- **After an era the world resumes paused** (S12).

## Review focus
1. **Messenger irreversibility.** A second selection in the same age → 409, even after a server restart (P7.1).
2. **Era faith math** drifting from the C-ERA equations. Pin a 100-year single-people run's yearly μ to a hand-computed sequence for the first 5 years (P7.2).
3. **Rematerialized people with invalid state:** orphan household references, unknown concepts, ages beyond the hazard tail. Invariant sweep over 30 post-era days (P7.4).
4. **Export leaking secrets** (keys, passphrase hash, session ids). Scan the export (P7.5).
5. **Lost Creator messages on a crash.** A message accepted with 200 must survive kill -9 (S16, P7.6).

---

### Task P7.1: Messenger mode and ages

**Files:** `packages/sim/src/ages/{ages.ts, messenger.ts, preach.ts, follow.ts}`, server routes `address-mode` and `messenger`, and `features.push('ages')`.

- [ ] **Tests:**
  - **S9:**
    1. Switch to messenger mode and choose A → `messenger.chosen`.
    2. A thread with B → 409 `not_reachable`.
    3. A PREACHes to 5 listeners. Scripted or Eco decisions give ≥ 1 follower.
    4. The followers count equals the number of living followers.
  - **Irreversible:** a second `chooseMessenger` in the same age → 409, also after restart (restore from snapshot).
  - **Age end:** the messenger's death ends the age. A new selection is then allowed, with age index + 1.
  - **Eco follow probability** matches its formula over 2,000 trials, within 3σ.
- [ ] **Commit:** `P7.1: messenger and ages`.

### Task P7.2: Era model

**Files:** `packages/sim/src/era/{convert.ts (individuals → aggregates), model.ts (seasonal step: demography, foodSec, faith, devotion, tech, language, awareness, splits), events.ts}`, plus `Sim.runEra` per C-SIM.

- [ ] **Tests:**
  - **Equations:** for a single people with known aggregates, years 1–5 of μ, σ, devShare and population expectation (computed with the stream state fixed) equal hand-computed values to 1e-9.
  - **Weather alignment:** every drought in the era event list corresponds to DROUGHT regime days in `weatherDay()` for the same years.
  - **S12 timing:** 500 years from a 6-person world finish in < 120 s CPU (`process.cpuUsage`) and end with ≥ 2 peoples (seed 1; the count is pinned as observed with a floor of 2).
  - **Invariants every season:** population ≥ 0, μ ∈ [0,90], σ ≥ 5, devShare ∈ [0,1].
  - **S8 (era part):** after a split at the start of an era, the intelligibility between the two peoples falls strictly with each of 3 drift passes (75 years). Two peoples that never split stay identical (distinguishing).
  - **Bounds:** for seeds 1–10, 500 years from 6 founders on M end with 2–10 peoples and total population ≤ 1.1·K_island. On S, ≤ 6 peoples.
  - **Knowers only:** a people whose κ is 0 rematerializes with every member at faith 0, and μ never moves people who don't know the Creator.
  - **σ is driven by state:** with devShare 0, no Murmur and no age, σ converges to 8, not to 50 (the bug the review found).
  - **Era religion:** a people with CARVING and no idol gains one within 100 years in ≥ 7 of seeds 1–10. Without CARVING, never.
- [ ] **Commit:** `P7.2: era model`.

### Task P7.3: Chronicle

**Files:** `packages/sim/src/chronicle/{season.ts (live: one CHRONICLE request per season, smart tier, priority 5), era.ts (one request per people per 100 years, plus a world summary)}`, `packages/mind/src/templates/chronicle.ts`, server `chronicle` rows and route.

- [ ] **Tests:**
  - A live 1-year run creates 4 season entries.
  - An era of 300 years with 2 peoples creates 6 people entries and 1 world entry.
  - Template entries reference only events from the list (each sentence matches an event template).
  - The chronicle API pages by `before` and `limit`.
- [ ] **Commit:** `P7.3: chronicle`.

### Task P7.4: Rematerialization

**Files:** `packages/sim/src/era/rematerialize.ts`: individuals, households, names, traits, beliefs (T = A = X = faith/100 with n = 10), awareness levels, devotions, roles, memories (shared cultural memory as the people's current Creator-story version plus a history summary from the chronicle; personal templates), BIOGRAPHY requests for ≤ 6 notables per people, and structure layout on settlement sites.

- [ ] **Tests:**
  - **S12 (continued):** after the 500-year era, run 30 days at Max in Eco mode with the full invariant sweep every day:
    - every household member exists and is alive or properly dead;
    - parents are older than their children;
    - every person's people exists;
    - lexicon words use only their people's phonology;
    - no NaN anywhere in needs, traits or faith.
  - The total population is ≤ 300, and scaled peoples are flagged `represented`.
  - Notables get BIOGRAPHY output applied (scripted), which changes their lifeSummary.
- [ ] **Commit:** `P7.4: rematerialization`.

### Task P7.5: Export and import

**Files:** `packages/server/src/export/{export.ts, import.ts}`. The export holds the latest snapshot plus events, memories, threads, messages, prayers, covenant, ledger, chronicle and stats, as JSON compressed with gzip. The import always creates a new world id.

- [ ] **Tests:**
  - **Round trip:** export → import → the new world's `stateHash` equals the original's, and its memories count is equal.
  - **No secrets:** the export bytes (decompressed) contain no API key, no `scrypt$`, no session id and no `secret.key` content (planted values).
  - **Corrupt import** → 400 `bad_world_file`, with no partial rows (transaction).
- [ ] **Commit:** `P7.5: export/import`.

### Task P7.6: Restart safety and the performance soak

**Files:** `packages/server/src/world/{durability.ts}` (Creator messages are inserted and committed before the 200 response; the runner replays undelivered messages after restore), `scripts/dev/soak.mjs` (extended) and `packages/server/test/s16.test.ts`.

- [ ] **Tests:**
  - **S16:** kill -9 the server process right after a 200 on POST message. After restart, the message is in the thread and gets delivered (reply produced), and the world resumes paused at the snapshot tick.
    - Delivery follows C-SIM crash recovery: the message's `delivered_tick` is null or later than the snapshot tick, so it is delivered again.
    - A reply already in `mind_log` is reused, not requested twice. Assert the provider call count.
  - **Soak** (in `npm test`, sized ≤ 3 minutes): 100 years Eco at Max, starting from a 30-person seeded world. Ticks/s meets C-PERF row 1 scaled. DB growth is ≤ 50 MB per 100 years (measure the file size). RSS is < 1 GB.
- [ ] **Commit:** `P7.6: durability and soak`.

### Task P7.7: Client (messenger, fast-forward, chronicle)

**Files:**
- `packages/client/src/ui/MessengerPanel.tsx`: a selection mode with a hover frame and labels, and the confirm dialog "Select {name} as messenger? · cannot be undone";
- `ui/FastForwardDialog.tsx`: years 1–1000, a preview of what happens, a progress bar from WS `era` messages, and a "Silence" notice while it runs;
- `ui/ChronicleReader.tsx`;
- Firmament bar: Followers;
- `e2e/ages.spec.ts`;
- add `ages` to `ci/smoke-features.txt` (smoke: fast-forward 10 years in Eco mode, which completes within 60 s).

- [ ] **Tests:** `e2e/ages.spec.ts`:
  - messenger selection with confirmation; a second selection is blocked;
  - "Let years pass" 50 years → progress reaches 100%, the world is paused, the chronicle has entries, and the population count changed;
  - axe passes.
- [ ] **Commit:** `P7.7: client ages`.

### Task P7.8: Eco chronicle and biographies

**Files:** `packages/mind/eco/corpus/{chronicle,biography}.yaml`, `packages/mind/src/eco/chronicle.ts`.

- [ ] **Tests:**
  - **Traceable:** every sentence of an era chronicle cites an event that is in the list.
  - **Varied:** a repeated event type uses ≥ 3 different frames, and no frame repeats within one entry.
  - **Biographies** mention the person's role, their lineage, and their people's current version of the Creator story.
  - **Coverage:** the C-ECO minimums are met.
- [ ] **Commit:** `P7.8: Eco chronicle`.

### Phase 7 gate (a step, not a stop)

The standard gate procedure (START_HERE §3.4: the full suite in a fresh clone), plus these phase checks. Logs go in `evidence/GATE-P7/`.
- The production rehearsal smoke passes with all features. S9, S12 and S16 pass. Save the soak report.
- `habits.registry.test.ts` now lists all 22 C-HABITS ids (P2.10).

Then squash into `P7: ages`, push (START_HERE §4), write `PHASE_REPORT_P7.md`, and start P8.1 immediately.
