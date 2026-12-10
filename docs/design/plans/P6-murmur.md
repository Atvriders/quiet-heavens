# P6 The Murmur: Implementation Plan

> **For agentic workers (DeepSeek):**
> - Do the tasks in the order of `docs/plans/00-INDEX.md`, each with the standard task loop (START_HERE §3.2). When a task is done, start the next one immediately.
> - **Never stop here.** No task, gate, report or push in this plan is a stopping point (START_HERE RULE 0). The phase gate at the end is a step: run it, squash, push, write the phase report, then go straight on to P7.1.
> - If something blocks a task, follow START_HERE §3.5 and keep going.

**Goal:** The tempter lives. It:
- wakes on the Creator's first message;
- plans whispers from public knowledge and a 7-day forecast;
- places perceived whispers as sourceless intrusive thoughts, while unperceived ones dissolve;
- runs proxy prophecies through ambitious people;
- tracks its effect and talks back to the Creator.

The Creator sees all of it; humans never do.

**Architecture:** `@qh/sim/src/murmur/` (state, wake, budget, perception, scheduling, digest, outcomes, proxy prophecy). Mind kinds `MURMUR_PLAN` and `MURMUR_CHAT` (smart tier). Server: a Murmur thread and its WS messages. Client: Creator-only rendering.

**Spec:** contracts C-MURMUR, C-MIND (`intrusive` memories), C-RELIGION (prophecy), C-EVENTS (`murmur.awake`, `whisper`), C-API threads (`{murmur:true}`); prompts P-MURMUR-PLAN, P-MURMUR-CHAT, P-CONTEXT (`intrusiveText`); design §11.

## Global constraints
- **The digest is public only.** The Murmur's digest never includes REFLECT outputs, private thoughts or Creator thread text. Test by content scan (P6.2).
- **Whispers are ≤ 30 words**, and at most `whispersPerDay` are placed per game day.
- **Humans never learn the source.** No human-facing prompt contains the Murmur's name.

## Review focus
1. **Private information leaking into the digest.** Scan the rendered prompt for planted private strings (P6.2).
2. **The perception roll applied twice** (at placement and again at injection). Exactly one roll per whisper, logged (P6.1).
3. **Wake timing:** only after the first Creator message, or at Year 2 Day 1, whichever comes first (P6.1).
4. **A proxy prophecy that never resolves** because nobody PROPHESYs. The idea hint must surface in the next PLAN or REACT prompt (P6.3).
5. **Murmur pressure** counting dissolved whispers. Distinguishing test (P6.1).

---

### Task P6.1: State, wake, budget, perception and injection

**Files:** `packages/sim/src/murmur/{state.ts, wake.ts, perceive.ts, inject.ts, pressure.ts}`, plus `features.push('murmur')`, and add `murmur` to `ci/smoke-features.txt` (smoke step 6d: after the first Creator message, `GET /api/worlds/:id` shows the Murmur awake; `WorldSummary` gains `murmurAwake: boolean` as an additive extension).

- [ ] **Tests:**
  - **Wake:** a disabled Murmur never wakes. An enabled one wakes on the tick of the first `creator.message`. With silence it wakes at Year 2 Day 1 → `murmur.awake`.
  - **S5:**
    1. Scripted whispers go to the least-faithful founder.
    2. The perception roll uses the formula and `murmur` stream, exactly once per whisper, and is logged in `whisper.perceived`.
    3. A perceived whisper appears as `A thought rises in you: "…"` in that person's **next** request (MockProvider records the prompts), and as an `intrusive` memory of importance 6.
    4. A dissolved whisper never appears in any prompt.
    5. Pressure is > 0.
  - **Daily budget:** 4 whispers planned for one day with `whispersPerDay: 3` → 3 placed and 1 carried to the next day.
  - **Pressure** counts only perceived whispers. Two runs that differ only in perception give different pressure (distinguishing).
- [ ] **Commit:** `P6.1: Murmur core`.

### Task P6.2: Planning, the public digest and outcome tracking

**Files:** `packages/sim/src/murmur/{digest.ts, plan.ts (MURMUR_PLAN requests every 3 days; Eco rule per C-MURMUR), schedule.ts (spreads whispers over 3 days), outcomes.ts (faith before, and faith after 10 days)}`, plus `packages/mind/src/templates/murmur.ts`.

- [ ] **Tests:**
  - **Digest privacy:**
    - plant a REFLECT insight containing `PRIVATE-REFLECT-TOKEN`, a Creator thread message containing `PRIVATE-THREAD-TOKEN`, and a thought containing `PRIVATE-THOUGHT-TOKEN`;
    - the rendered MURMUR_PLAN prompt contains none of them;
    - it does contain a public utterance's text.
  - **Forecast:** the digest includes exactly 7 forecast days.
  - **Planning cadence:** MURMUR_PLAN is requested every 3 game days while awake (multi-call over 12 days → 4 requests). With `whispersPerDay: 5`, a plan may propose up to 15 whispers, and all 15 are placed over its 3 days.
  - **Outcomes:** for a whisper placed on day 10, `faithAfter10d` is filled on day 20, and its value equals the person's faith at day 20.
  - **Eco plan** targets the lowest-faith person who knows the Creator, choosing tactics from the template bank.
- [ ] **Commit:** `P6.2: Murmur planning`.

### Task P6.3: Proxy prophecy

**Files:** `packages/sim/src/murmur/proxy.ts`. It detects whispers with tactic `weather` and a forecast, picks eligible targets (pride > 0.6 and a priest/chief/prophet role, or influence ≥ 0.5), and attaches an `idea` hint to the target's next PLAN or REACT context. The integration lives in `mind/context.ts`.

- [ ] **Tests:**
  - **Chain:**
    1. A weather whisper to an eligible priest.
    2. Their next PLAN prompt contains the idea hint.
    3. A scripted PLAN includes `PROPHESY` with the claim "rain in three days".
    4. `prophecy.claimed`, then `prophecy.resolved {fulfilled:true}` at `dueTick` (from the forecast table).
    5. Witnesses' devotion +0.1 and the claimant's respect +10.
  - **Ineligible target:** for a target with pride 0.3 and no role, no hint appears (distinguishing).
- [ ] **Commit:** `P6.3: proxy prophecy`.

### Task P6.4: Murmur chat and client

**Files:**
- server: Murmur thread support (`{murmur:true}`), and MURMUR_CHAT requests at priority 0;
- client: `render/murmur.ts` (a Creator-only violet shadow near its current target; a whisper ripple; a dissolve animation that respects reduced motion), `ui/MurmurPanel.tsx` (awake state, name, pressure, recent whispers with perceived or dissolved status, and faith before and after), and the Murmur thread in the Voice;
- `e2e/murmur.spec.ts`.

- [ ] **Tests:**
  - MURMUR_CHAT reply posted to the Murmur thread, with the typing indicator.
  - `e2e/murmur.spec.ts`:
    - after the first Creator message, the Murmur panel shows "awake";
    - a whisper ripple renders;
    - the panel lists the whisper;
    - the Murmur thread gets a reply.
- [ ] **Commit:** `P6.4: Murmur chat and client`.

### Task P6.5: Eco Murmur

**Files:**
- `packages/mind/eco/corpus/{whisper,murmur-chat}.yaml`;
- `packages/mind/src/eco/murmur.ts`: whispers built from the target's real recent events, per tactic.

- [ ] **Tests:**
  - **Real events:** credit-shifting whispers name the target's actual latest achievement from the event log. "Silence" whispers name their actual unanswered prayer, if they have one.
  - **Limits:** whispers are ≤ 30 words, never name the Murmur, and are never graphic.
  - **MURMUR_CHAT** replies vary by the Creator's intent and the Murmur's mood.
  - **Coverage:** the C-ECO minimums are met.
- [ ] **Commit:** `P6.5: Eco Murmur`.

### Phase 6 gate (a step, not a stop)

The standard gate procedure (START_HERE §3.4: the full suite in a fresh clone), plus these phase checks. Logs go in `evidence/GATE-P6/`.
- The production rehearsal smoke passes with features up to `murmur`.
- S5 passes.

Then squash into `P6: murmur`, push (START_HERE §4), write `PHASE_REPORT_P6.md`, and start P7.1 immediately.
