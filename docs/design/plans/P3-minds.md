# P3 Minds: Implementation Plan

> **For agentic workers (DeepSeek):**
> - Do the tasks in the order of `docs/plans/00-INDEX.md`, each with the standard task loop (START_HERE §3.2). When a task is done, start the next one immediately.
> - **Never stop here.** No task, gate, report or push in this plan is a stopping point (START_HERE RULE 0). The phase gate at the end is a step: run it, squash, push, write the phase report, then go straight on to P4.1.
> - If something blocks a task, follow START_HERE §3.5 and keep going.

**Goal:** Every human gets an AI mind: they plan, talk, react, reflect, decide, name and coin words. This works with real providers (Claude, DeepSeek, any OpenAI-compatible endpoint) and Eco. Spending is governed, and the simulation never waits for the AI.

**Architecture:**
- `@qh/mind` holds:
  - `providers/`: the anthropic SDK adapter, `openaiCompat` (fetch) and `Eco`;
  - `schemas.ts` (P-SCHEMAS, verbatim), `prompts/`, `memory/`, `governor/`, `templates/` (P-TEMPLATES), `mock.ts`;
  - `MindService`, which accepts `MindRequest`s and emits `MindResult`s.
- `@qh/sim` creates requests (triggers, LOD, context builders) and applies results.
- `@qh/server` wires them together asynchronously.

**Spec:**
- contracts: C-MIND, C-LOD, C-PRIORITY, C-MEMORY, C-SALIENCE, C-LEXICON, C-PROVIDERS, C-BUDGET, C-SETTINGS, C-SOCIAL (conversation modes)
- `03-prompts.md`: all of it
- design: §7.5–7.8, §8

## Global constraints
- **The sim never awaits** (C-SIM: `step` is synchronous). The server pumps `drainMindRequests()` → `MindService.submit()` and applies results on the next runner chunk.
- **Keys come only from settings** (decrypted in memory for the call). Never from environment variables, never logged, never in thrown messages. Scrub provider errors with the O-SWEEP patterns.
- **Anthropic:** use the official `@anthropic-ai/sdk` with the exact request shape in C-PROVIDERS. Never send `temperature`, `top_p`, `top_k`, `thinking` or an assistant prefill. Opus and Sonnet models use `client.beta.messages.create` with `betas: ['server-side-fallback-2026-07-01']` and `fallbacks: 'default'`.
- **DeepSeek:** never send `max_tokens`. The prompt contains "json".
- **The STABLE prompt prefix** is byte-identical for every human call (a golden test).
- **The budget governor** dispatches through a sliding window. It never submits a whole batch up front.

## Review focus
1. **A cache-busting stable prefix.** Any volatile value in STABLE or PERSONA order. A golden test compares STABLE across two humans in two worlds and asserts it contains no digits (P3.4).
2. **Overspend under concurrency.** The cap is exceeded by more than one in-flight estimate. S15 test with slow priced mocks (P3.2).
3. **Results applied to a moved-on world.** A stale plan applied after its day, or conversation lines spoken by people who walked away. Expiry tests (P3.5).
4. **Invalid AI output crashing the tick.** Every kind goes through validation, then repair, then template. Fuzz the validator with 200 malformed outputs: never a throw into the sim (P3.1).
5. **Nobody speaks Eco.** The Eco engine must produce speech, plans and coins in Eco mode (the S1 test, P3.6).

---

### Task P3.1: Provider adapters, JSON schema and validation

**Files:**
- `packages/mind/src/providers/{types.ts, anthropic.ts, openaiCompat.ts, Eco.ts}`;
- `jsonSchema.ts` (`toProviderJsonSchema`, C-PROVIDERS);
- `validate.ts` (extract the first JSON object, zod parse, post-parse checks per P-SCHEMAS);
- `schemas.ts` (verbatim P-SCHEMAS);
- tests with `test/fakeServers.ts`: an Anthropic-compatible fake and an OpenAI-compatible fake on `node:http`. Both record request bodies and headers.

**Interfaces:**
- Produces `ProviderAdapter` (C-PROVIDERS), `makeAdapters(settings, decryptKey): Record<Tier, ProviderAdapter>` (one adapter per tier, from `settings.ai.routes`; Eco tiers get the Eco engine, a P-TEMPLATES stub until P3.8), and `completeValidated(adapter, req, schema): Promise<{ ok: true; value } | { ok: false; error }>` (one repair call per P-REPAIR).
- The Anthropic adapter takes a `baseURL` for tests (the SDK's `baseURL` option).

- [ ] **Tests:**
  - **Anthropic, Opus:** the fake records:
    - path `/v1/messages`;
    - header `anthropic-beta` containing `server-side-fallback-2026-07-01`;
    - body: `fallbacks === 'default'`, `output_config.format.type === 'json_schema'`, `output_config.effort === 'low'` (fast tier);
    - `system` is an array of 2 blocks, both with `cache_control.type === 'ephemeral'`;
    - **no** `temperature`, `top_p`, `top_k` or `thinking` keys;
    - `max_tokens === 8000`.
  - **Anthropic, Haiku:** same body but **no** `fallbacks` and no beta header.
  - **Anthropic refusal:** a canned `stop_reason: 'refusal'` gives `refusal: true`, and `completeValidated` returns `{ok:false, error:'refusal'}` without calling repair.
  - **DeepSeek:** `/chat/completions`; `Authorization: Bearer test-key`; `response_format.type === 'json_object'`; **no `max_tokens` key**; the system content includes "json". Usage mapping: `prompt_cache_hit_tokens` → `cachedInputTokens`.
  - **OpenAI-compatible:** `jsonMode:'none'` omits `response_format`; `sendMaxTokens: 512` sends it.
  - **Repair:** first response invalid, second valid → `ok` with exactly 2 calls. Both invalid → `{ok:false,'invalid'}` after exactly 2 calls.
  - **Fuzz:** 200 malformed outputs (truncated, wrong types, extra prose, wrong enum) never throw out of `completeValidated`.
  - **Key hygiene:** with key `test-key-SECRET9`, force a 401 from the fake. The thrown error message, the returned error and the captured logs don't contain `SECRET9`.
\1  - **Routing:**
    - Under preset `trio`, a smart request reaches the Anthropic fake as Opus, a fast request reaches it as Haiku, and a bulk request reaches the DeepSeek fake.
    - With the DeepSeek key missing, bulk requests are served by Eco and `AiStatus.routes.bulk.status === 'no_key'`. No request goes to Anthropic instead.
- [ ] **Commit:** `P3.1: providers`.

### Task P3.2: Queue, budget governor and cost ledger

**Files:** `packages/mind/src/governor/{queue.ts, governor.ts, bucket.ts, cost.ts}`, `packages/server/src/ai/ledger.ts` (`llm_calls` rows, `spentToday`), plus tests.

**Interfaces:**
- Produces `Governor { submit(req: MindRequest, run: () => Promise<Outcome>): void; status(): AiStatus; setSettings(s) }`, with priority queues 0..5, FIFO within each priority.
- Produces `estimateCost(model, inputTokens, prices)` and `actualCost(usage, prices)`.
- Uses an injectable `clock` (the mind package may read wall time, injected).

- [ ] **Tests:**
  - **Priority:** submitted in order 3,5,0,1 with `maxConcurrent:1` → dispatched in order 0,1,3,5.
  - **Sliding window:** with 100 queued requests and `maxConcurrent:4`, in-flight never exceeds 4 (sampled on every dispatch).
  - **S15 budget:**
    - Setup: a priced mock (50 ms latency, real output tokens varying between 500 and 4,000 per call), cap $0.01, `reservePct` 20, 50 non-REPLY requests.
    - **Total actual spend ≤ cap at every moment.** The cap is hard. Sample it after every completion.
    - Non-REPLY spend stays ≤ 80% of the cap. Every refused request resolves as template with `error:'budget'`.
    - Mode goes `normal` → `degraded` → `stopped` (non-reserve pool spent) → `exhausted` (cap reached).
    - A REPLY submitted while `stopped` runs from the reserve. Once `exhausted`, a REPLY gets the template.
  - **Estimates learn:** after 50 calls of one (model, kind) whose real output is 4,000 tokens, its E_out is ≥ 3,800. A new (model, kind) starts at 2,500.
  - **Eco bypass:** 1,000 requests routed to Eco with a $0 cap all complete. None touches the budget or the paid rate limiter, and the Eco rate cap (600/s) is enforced.
  - **Rate limit:** at `maxRequestsPerMinute: 6` with an instant mock, at most 6 dispatches in any 60 s window of the fake clock.
  - **UTC midnight reset:** the fake clock crosses 00:00 UTC → `spentTodayUsd` resets to 0.
  - **`llm_calls`:** every completed call writes one row with tokens, cost and status. Statuses are drawn only from {ok, invalid, refusal, error, timeout, budget}.
- [ ] **Commit:** `P3.2: governor`.

### Task P3.3: Memory store and retrieval

**Files:** `packages/mind/src/memory/{store.ts, bm25.ts, retrieve.ts, compress.ts}`. The store interface is implemented by the server over SQLite (`packages/server/src/ai/memoryRepo.ts`) and in-memory for tests.

**Interfaces:** Produces `MemoryStore { add(item): number; recent(humanId, n); core(humanId); search(humanId, query, k): MemoryItem[]; countNonCore(humanId); compressCandidates(humanId, 50) }` and `retrieve(store, humanId, query, tier): MemoryItem[]` (C-MEMORY scoring; k by tier, plus core).

- [ ] **Tests:**
  - **Scoring:** for a fixture of 30 memories with known ticks, importances and texts, the ranking for query "river Ner" equals the pinned id order.
  - **Core** memories are always included (8 newest) whatever the query.
  - **Overflow:** adding a 301st non-core memory makes `compressCandidates` return the 50 oldest with importance ≤ 4. After `applySummary`, those are replaced by one `summary` item (multi-call: add 400 and check the count stays ≤ 301).
  - **BM25** is deterministic, with ties broken by id.
- [ ] **Commit:** `P3.3: memory`.

### Task P3.4: Prompt rendering

**Files:**
- `packages/mind/src/prompts/stable.ts` (P-STABLE-HUMAN verbatim, plus STABLE_COMPILER, STABLE_MURMUR and STABLE_CHRONICLER);
- `persona.ts`, `context.ts`, `kinds/*.ts` (one per kind block), `schemaHint.ts`, `render.ts`;
- golden files in `packages/mind/test/golden/*.txt`.

**Interfaces:** Produces `renderRequest(req: MindRequest, memories: MemoryItem[], extra): CompletionRequest`, with `system.stable`, `system.persona`, `user`, `schemaName`, `jsonSchema` and `effort` (`fast` → `low`, `smart` → `medium`).

- [ ] **Tests:**
  - **Golden:** each kind rendered for a fixed request equals its golden file. Update a golden file only with a reason recorded in PROGRESS.md.
  - **Stable prefix:** the STABLE output for two different humans in two different worlds is byte-identical, and it matches `/^[^0-9]*$/` (no digits).
  - **json word:** every rendered `user` contains `JSON` (DeepSeek requirement).
  - **Missing placeholder values** render as `unknown`, and no output contains `undefined` or `{`-placeholder leftovers. Checked with the regex `\{[a-zA-Z]+\}`.
  - **Intrusive thought:** with a pending intrusive whisper, the user prompt contains `A thought rises in you:` and never the Murmur's name.
- [ ] **Commit:** `P3.4: prompts`.

### Task P3.5: Cognition orchestration (sim side and server wiring)

**Files:**
- `packages/sim/src/mind/triggers.ts` (PLAN at dawn per tier, REACT from C-SALIENCE, the CONVERSE trigger and mode, REFLECT nightly per tier, DECIDE (bond offers in P3; others later), NAME at birth);
- `mind/lod.ts` (C-LOD score, hysteresis, interval multiplier fed by the server's `createdPerMin` and projected spend against the pacing rate (C-LOD));
- `mind/context.ts` (`PersonContext` and `Situation` builders; deterministic text);
- `mind/apply.ts` (apply each kind's output: plans → `planSteps` (resolve targets by name, landmark, resource or structure kind); says → `speech` events; memories → `memory.write` side-channel events consumed by the server; relationship deltas (clamped); tags → per-day counters for P4; decision → `forcedAction`; coin → lexicon (P3.6); prayer → a `prayer` event (the inbox arrives in P4));
- `mind/expire.ts`;
- `packages/server/src/ai/mindService.ts` (Governor + adapters + memory + render + validate + mock fallback; writes `mind_log`);
- `world/runner.ts` (pumps requests and results each chunk; `setFocus` from WS `focus` messages and open threads);
- `ws/hub.ts`: sends `ai` status on change, at most 1/s;
- `http/routes/memories.ts`: `GET /worlds/:id/humans/:hid/memories`, paged;
- `features.push('minds')`, and add `minds` to `ci/smoke-features.txt` (smoke step 6b).

**Interfaces:**
- Produces `Sim.drainMindRequests()`, `Sim.applyMindResult(r)` and `Sim.setFocus(...)` (C-SIM).
- Produces `MindService { submit(worldId, reqs: MindRequest[]); drainResults(worldId): MindResult[]; status(): AiStatus }`.

- [ ] **Tests** (MockProvider script plus Eco templates):
  - **Day one:** a 2-founder world at FOCAL issues one PLAN per founder at their first dawn. The applied plan steps bias Layer 1: the planned GATHER_WOOD happens that morning.
  - **Non-blocking:** with a provider delay of 5 s, `step(144)` returns immediately and the world advances a full day. Results applied the next day are **dropped** (PLAN expired) and logged as `expired`.
  - **Conversation:** two FOCAL humans within 2 tiles, one followed → `CONVERSE_TURN`. Neither followed → `CONVERSE_SCENE`. Scene lines become ordered `speech` events; outcomes write memories and clamp relationship deltas to ±15.
  - **Salience routing:** the death of kin (9) produces REACT for FOCAL, ACTIVE and BACKGROUND alike (BACKGROUND promoted). Meeting someone from another people (5) produces no REACT for anyone below FOCAL.
  - **LOD:** with 30 humans and maxFocal 6, `setFocus(followed=17)` makes 17 FOCAL within one game hour. Hysteresis keeps FOCAL members unless outranked by ≥ 15.
  - **Interval multiplier (pacing):**
    - with createdPerMin at twice `maxRequestsPerMinute`, PLAN for ACTIVE humans happens every 4 days instead of 2;
    - separately, with projected spend at twice the pacing rate, the same doubling happens;
    - with both at half, m = 1 (distinguishing).
  - **Invalid output:** a scripted invalid PLAN falls back to the template result. The sim still advances and the result source is `template`.
  - **Mind log:** every result writes a `mind_log` row with no key text.
  - **Hour-boundary apply (C-SIM):** an Eco result for a request created at tick 100 (hour 16) is applied exactly at tick 102, the start of hour 17. `mind_log.applied_tick` records 102.
  - **Eco determinism:** two Eco runs of 3 game days, paced at different real-time speeds (1× and Max), end with identical `stateHash`.
  - **Replay:** for a scripted run with Creator inputs, restore the day-1 snapshot and re-apply `inputs` and `mind_log` by their recorded ticks → identical `stateHash` to the original run's end.
- [ ] **Commit:** `P3.5: cognition orchestration`.

### Task P3.6: Language (phonology, coining, rendering, drift)

**Files:** `packages/sim/src/lexicon/{phonology.ts, coin.ts, render.ts (renderNative), drift.ts, intelligibility.ts, names.ts}`. This replaces the P2.6 stub. Tests alongside.

- [ ] **Tests:**
  - **Determinism:** the same people id and seed give the same phonology and the same word for WATER.
  - **Coining:** a coined word is ≤ 3 syllables and uses only the people's inventory. A listener adopts it after hearing it twice, not once (multi-call).
  - **Bond word:** `BOND:a-b` is used only by a and b.
  - **renderNative:** for `"Water here. Come!"` with WATER, HERE and COME coined → three native words in order. With nothing mapped → `(gestures)`.
  - **Drift:** after 5 generations of drift, mean similarity to the ancestor drops below 0.95, and for a non-split people the intelligibility I stays > 0.8.
  - **S1:** a 2-founder Eco world, seed 1, run 3 game days at FOCAL with Eco templates. Both founders drank, ate, slept and explored; there is a conversation; ≥ 3 shared words are coined; nobody died.
- [ ] **Commit:** `P3.6: language`.

### Task P3.7: Client (bubbles, AI status, AI settings)

**Files:**
- `packages/client/src/render/bubbles.ts`: speech bubbles in parchment showing native words, with the translate toggle showing English; thought bubbles, dashed and only when `showThoughts` is on; prayers as candle flames;
- `ui/AiStatus.tsx`: provider, mode, spend today against the cap, queue and cache-hit rate;
- `ui/SettingsAi.tsx`:
  - six **preset cards** (Rich pre-selected, Balanced, DeepSeek, Trio, Eco, Custom), each listing its three tiers and its estimated $/hour (C-SETTINGS formula);
  - a write-only key field for each paid provider the chosen preset needs (Trio asks for both);
  - the **Custom** editor: provider and model per tier (smart, fast, bulk);
  - budget fields, the Eco options (everyone focal, typing delay) and a **Test connection** button per paid tier;
- `ui/Inspector` mind section: plan, recent thoughts, memories (paged via the memories API), LOD tier;
- `e2e/minds.spec.ts`.

- [ ] **Tests:** `e2e/minds.spec.ts` (Eco):
  1. Two founders. Run at 5× → a speech bubble appears within 30 s.
  2. The translate toggle switches the bubble text between native words and English.
  3. The inspector shows a plan with source `template` and ≥ 1 memory.
  4. Settings → AI shows the six preset cards. Their estimates are within ±10% of Rich $33, Balanced $1.50, DeepSeek $0.64, Trio $1.40 and Eco $0 per hour.
  5. Choosing Trio asks for both keys.
  6. Custom lets each tier pick its own provider and model.
  7. Test connection with Eco → "ok".
- [ ] **Commit:** `P3.7: client minds`.

### Task P3.8: Eco engine core and everyday minds

**Files:**
- `packages/mind/src/eco/{engine.ts, features.ts, profiles.ts, select.ts, compose.ts, grammar.ts, slots.ts, voice.ts, tags.ts, validateCorpus.ts}`;
- `packages/mind/eco/corpus/{plan,react,scene,reflect,decide,grammar}.yaml`;
- `scripts/eco/validate.mjs`, run inside `npm test`.

**Interfaces:**
- Produces `EcoEngine.complete(req: MindRequest, memories: MemoryItem[], view: EcoWorldView): unknown`, which returns output that is valid against `SCHEMAS[req.kind]`. It replaces the P3.1 Eco stub.
- `EcoWorldView` is a read-only set of the names, places, events and words the slots need. The server builds it from the request's context; the engine never touches the sim.

- [ ] **Tests:**
  - **Schema:** 2,000 random requests across PLAN, REACT, CONVERSE_SCENE, CONVERSE_TURN, REFLECT, DECIDE, NAME and RETELL all pass P-SCHEMAS and the post-parse checks (100%).
  - **Determinism:** the same request id gives identical output; different ids give different output.
  - **No leftovers:** no output contains `{`, `#`, `undefined` or `null` as text.
  - **Corpus validator:**
    - it fails on planted fragments with an unknown slot, a blocklisted modern word, more than 20 words in a line, a duplicate id, or a missing coverage cell;
    - it passes on the real corpus;
    - the C-ECO coverage minimums this task owns (scenes, REACT, PLAN, REFLECT) are met.
  - **Freshness:** over 30 game days with 2 founders on seed 1, no person repeats an identical spoken line, and < 5% of lines repeat overall.
  - **Grounding:** ≥ 70% of scene lines contain a live slot value (a name, place, event or need).
  - **Voice:** two people with opposite profiles in the same situation produce measurably different text (length, word choice). Children's lines are shorter than adults' on average.
  - **Tags drive faith correctly:** a high-faith person's lines about the voice have stance > 0 on average; a doubter's have stance < 0.
- [ ] **Commit:** `P3.8: Eco engine`.

### Phase 3 gate (a step, not a stop)

The standard gate procedure (START_HERE §3.4: the full suite in a fresh clone), plus these phase checks. Logs go in `evidence/GATE-P3/`.
- The production rehearsal smoke passes with features `setup`, `worlds`, `humans` and `minds`.
- S1 passes (P3.6). S15 passes (P3.2).
- **Optional live check (paid; never waited for).** Run it only if PROGRESS.md "Owner approvals" already holds the owner's written approval for it, naming the provider and the key file to use (START_HERE §1 rules 6 and 9): one game day, 2 founders, cap $0.50. Record the `llm_calls` totals and one PLAN, one conversation and one REFLECT output (no keys) in `evidence/GATE-P3/live.md`. Without approval, write "live check not run (no approval)" there and carry on.

Then squash into `P3: minds`, push (START_HERE §4), write `PHASE_REPORT_P3.md`, and start P4.1 immediately.
