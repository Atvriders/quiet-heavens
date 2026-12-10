# P2 Bodies: Implementation Plan

> **For agentic workers (DeepSeek):**
> - Do the tasks in the order of `docs/plans/00-INDEX.md`, each with the standard task loop (START_HERE §3.2). When a task is done, start the next one immediately.
> - **Never stop here.** No task, gate, report or push in this plan is a stopping point (START_HERE RULE 0). The phase gate at the end is a step: run it, squash, push, write the phase report, then go straight on to P3.1.
> - If something blocks a task, follow START_HERE §3.5 and keep going.

**Goal:** Humans with full bodies and habits, with no AI yet. They:
- drink, eat, forage, hunt, sleep, keep warm and build fires and shelters;
- age, bond, have children and die;
- discover things and teach each other.

A two-founder world sustains itself for 40 years in Eco mode.

**Architecture:**
- `@qh/sim/src/humans/`: model, needs, life, pathing, actions, utility.
- `@qh/sim/src/social/`: relationships and Eco conversation.
- `@qh/sim/src/tech/`: discoveries.
- `@qh/sim/src/build/`: basic structures.

Layer 1 (C-UTILITY) drives behavior. Layer 2's hooks (plan steps, forced decisions) exist as plain inputs so P3 can plug minds in without touching Layer 1.

**Spec:**
- contracts: C-HUMAN, C-NEEDS, C-LIFE, C-ACTIONS, C-ITEMS, C-STRUCTURES (fire_pit, lean_to, hut), C-UTILITY, C-SOCIAL, C-TECH, C-EVENTS (human.*), C-API humans, C-WS deltas
- design: §7.1–7.5, §7.7, §7.9–7.10

## Global constraints
- **Every rate in C-NEEDS is per game hour.** Apply `rate/6` per tick. Never scale by real time.
- **Iterate humans in ascending id** (C-RULES 2).
- **Layer 1 never reads mind outputs directly.** Its only mind inputs are `human.planSteps` and `human.forcedAction` (both empty in P2).
- `kinship: 'founders_exception'` is the default (C-LIFE). There is no romantic or sexual depiction; the only event is `human.bonded`.

## Review focus
1. **Death timing drift** from per-tick versus per-hour application. Exact-tick tests (P2.2).
2. **Emergencies never interrupting**, or always interrupting. A test that a long CARVE (stand-in: a 24-tick craft) is interrupted at hydration 14.9 and not at 15.1 (P2.5).
3. **Parent–child or forbidden sibling bonds** under the kinship rule. A 40-year audit test over all bond events (P2.6).
4. **Infants starving** because no carer cares for them. A test that an infant with a mother nearby survives 1 year (P2.6).
5. **Knowledge loss.** When the last holder dies the knowledge vanishes, but group knowledge isn't cached stale (P2.8).

---

### Task P2.1: Human model and creation

**Files:**
- `packages/sim/src/humans/model.ts` (`Human` internal state: identity, traits, needs, appearance, pos, action, inventory, knowledge, skills, lod (`'BACKGROUND'` until P3), plan fields (`planSteps: PlanStep[]`, `forcedAction`), belief stub);
- `humans/create.ts`, `humans/views.ts` (`HumanView`, `HumanDetail` minus mind-only fields);
- `packages/server/src/http/routes/humans.ts` (POST create, GET detail);
- `features.push('humans')`, and add `humans` to `ci/smoke-features.txt`.

**Interfaces:**
- Produces `Sim.createHuman(input)` per C-SIM.
- Produces `PlanStep = { action: ActionKind; target: TargetRef | null; when: 'morning' | 'midday' | 'afternoon' | 'evening' | 'night' | 'any'; source: 'llm' | 'template' }`.
- `TargetRef = { kind: 'human' | 'node' | 'structure' | 'landmark' | 'tile' | 'resourceKind'; id?: number | string; x?: number; y?: number }`.

- [ ] **Tests:**
  - Create on a meadow tile → `human.created`, generation 1 and full needs (all 100 except social 70).
  - Creating on water → `SimError('invalid_tile')`; the API returns 400.
  - **Creation window:** inject a `human.born` (test helper) → the next create throws `creation_window_closed`; the API returns 409.
  - `surprise: true` gives traits in [0,1], deterministic for the same seed and order.
  - Names are validated: `^[A-Za-z][A-Za-z '\-]{0,23}$`.
  - **Founder age:** the default is 18 (birthTick = tick − 18·TICKS_PER_YEAR, which may be negative). `ageYears: 30` gives stage `adult` and age 30. `ageYears: 15` → `invalid_input`.
- [ ] **Commit:** `P2.1: human model`.

### Task P2.2: Needs, mood, illness and death

**Files:** `humans/needs.ts`, `humans/health.ts` (illness, injury, death), `humans/mood.ts`, plus tests.

**Interfaces:** Produces `tickNeeds(state, h, ctx)` and `checkDeath(state, h): DeathCause | null`.

- [ ] **Tests (all multi-call over days):**
  - **Dehydration:** a human with no water (and its action pinned to REST, so the test isolates needs) reaches `hydration 0` at the tick computed from the C-NEEDS rates (awake by day, asleep at night per the schedule the test fixes). They then die of `dehydration` when health reaches 0. Assert the exact death tick ±1.
  - **Starvation** is slower than dehydration under the same setup.
  - **Warmth:** an exposed human in a winter night at T_eff 0 °C loses `0.6 × 12 = 7.2` warmth per hour. Next to a lit fire they gain +15 per hour.
  - **Health regeneration** (+0.21/h) happens only when the satiety, hydration and warmth thresholds are met.
  - **Mood** equals the weighted formula for fixed needs.
  - **Illness spread** with a fixed seed: 1 ill person among 6 within 2 tiles produces the pinned set of newly ill ids after 10 days.
- [ ] **Commit:** `P2.2: needs and health`.

### Task P2.3: Pathfinding and movement

**Files:** `humans/path.ts` (8-direction A* with C-WORLDGEN costs; fords impassable above `FORD_FLOOD_LEVEL`; raft tiles crossable; an LRU cache keyed by (from, to, riverFloodState)), `humans/move.ts`, plus tests.

- [ ] **Tests:**
  - A path from the meadow to a tile across the river uses a ford tile.
  - With the river level forced to 0.9, there is no path. With a raft structure placed, the path uses it.
  - The movement time in ticks equals Σ(cost) ± 1 for a straight grass line of 10 tiles (= 10 ticks).
  - The path cache is invalidated when the flood state changes (multi-call).
- [ ] **Commit:** `P2.3: pathing`.

### Task P2.4: Actions, items and inventory

**Files:** `humans/actions/*.ts`, one file per action group in C-ACTIONS (body, food, materials, fire, shelter, senses, people-basic). Plus `items.ts` (C-ITEMS nutrition, spoilage, carry capacity), `build/basic.ts` (the `Structure` model; fire_pit, lean_to and hut per C-STRUCTURES, with construction progress, shelter and fire effects and decay; P5.1 extends it to every kind) and `actions.test.ts` (table-driven).

**Interfaces:**
- Produces `startAction(state, h, kind, target): boolean`, which returns false if a precondition fails.
- Produces `tickAction(state, h): ActionOutcome | null`.
- Produces `ACTION_RULES: Record<ActionKind, { minStage; requires; duration(h, target): number; effect }>`.

- [ ] **Tests:** one row per action implemented in P2: MOVE, WANDER, EXPLORE, CLIMB, CROSS, FLEE, DRINK, EAT, SLEEP, REST, SIT, WARM, FORAGE, HUNT, FISH, COOK, GATHER_*, CRAFT (stone_knife, axe, spear, basket, pot, cloak), MAKE_FIRE, TEND_FIRE, BUILD and REPAIR (fire_pit, lean_to, hut), OBSERVE_SKY (no awareness effect yet), INSPECT, BREAK, DIG, LOOK_REFLECTION, SIT_BY_WATER, PLAY, CARE.

  Each row asserts:
  - precondition false → not started;
  - duration;
  - effect on needs and inventory;
  - minimum stage enforced;
  - spoilage (meat gone after 3 days).
- [ ] **Commit:** `P2.4: actions`.

### Task P2.5: Utility AI (Layer 1)

**Files:** `humans/utility.ts` (C-UTILITY, verbatim weights table as constants), `humans/decide.ts` (emergency order, re-evaluation, plan bonus from `planSteps`, `forcedAction` first if feasible), plus tests.

- [ ] **Tests:**
  - **Thirst:** a thirsty human (hydration 30), 12 tiles from water, reaches water and DRINKs within 20 ticks.
  - **Night:** at 22:00 with energy 60, the human SLEEPs.
  - **Hunger:** at satiety 40 with berries 3 tiles away, the human FORAGEs and then EATs.
  - **Cold:** on a winter night, knowing FIRE and holding wood, the human does MAKE_FIRE.
  - **Emergency boundary:** a 24-tick CRAFT is interrupted at hydration 14.9 and **not** at 15.1.
  - **Plan bonus:** with `planSteps = [{action:'GATHER_WOOD'}]` and needs satisfied, GATHER_WOOD is chosen. Without the plan, it isn't the argmax for the same seed (a distinguishing test).
  - **Determinism:** two runs of 3 days produce identical action sequences.
- [ ] **Commit:** `P2.5: utility AI`.

### Task P2.6: Life cycle

**Files:** `humans/life.ts` (aging, stages, the Eco bond rule, kinship, conception, gestation, birth, twins, postpartum, mortality hazard, procedural names via `lexicon/names.ts` (a minimal phonology stub, replaced in P3.6)), `humans/care.ts` (infant care obligations, children under 6 following a carer), `humans/mourn.ts` (MOURN, BURY, grave marker), plus tests.

- [ ] **Tests:**
  - **40-year Eco run, 2 founders (F and M), seed 1:**
    - population ≥ 4 at year 40;
    - **audit of all `human.bonded` events:** no parent–child pairs; sibling pairs only when, at bond time, no eligible non-sibling existed (recompute in the test).
  - **Infant survival:** an infant with a mother within 6 tiles survives one year. With no carer, the infant dies of starvation or dehydration.
  - **Hazard** (statistical, fixed seed): over 10,000 synthetic adults run from age 20 by the daily hazard alone, the median age at death is in [64, 76].
  - **Pregnancy:** birth happens exactly 90 days after `conceived`; no conception during the 120 postpartum days.
  - **`strict` kinship:** no sibling bonds over 40 years (and population may stay at 2–4, which is allowed).
- [ ] **Commit:** `P2.6: life cycle`.

### Task P2.7: Social basics (Eco)

**Files:** `social/relationships.ts` (C-SOCIAL storage and drift), `social/conversation.ts` (trigger rules and the Eco template conversation: social +15, familiarity +2, `speech` events with the English template text and native rendering stubbed as `(gestures)` until P3.6), `social/households.ts`, plus tests.

- [ ] **Tests:**
  - **Familiarity:** two humans within 3 tiles for 10 game hours gain exactly +10 familiarity.
  - **Affinity drift:** over 10 days apart, affinity moves toward 0 by 1% per day (multi-call).
  - **Conversation cooldown:** with BACKGROUND everywhere, the same pair doesn't converse twice within 3 game days.
  - **Households:** a bonded pair forms a household, and newborns join it.
  - **Directed regard (C-SOCIAL):** A's trust of B dropping by 15 leaves B's trust of A unchanged. `respectOf(X)` is the mean of others' respect toward X, not X's respect for others (distinguishing fixture).
- [ ] **Commit:** `P2.7: social basics`.

### Task P2.8: Discoveries, skills and teaching

**Files:** `tech/discoveries.ts` (C-TECH table as data plus trigger hooks called from action outcomes and the daily tick), `tech/teach.ts` (TEACH, observation, loss), `tech/skills.ts`, plus tests.

**Interfaces:** Produces `tryDiscover(state, h, trigger: TriggerKind, ctx)`. Every call site is listed in a test (`every trigger kind is wired`).

- [ ] **Tests:**
  - **Every trigger kind is wired:** for each discovery, run the specific situation with chances multiplied by 1e6 (test option `discoveryChanceMultiplier`). The discovery happens. With prerequisites missing, it does not.
  - **Statistical FIRE:** across 20 seeds with 2 founders and default chances, FIRE is discovered within 5 game years in ≥ 12 seeds. The count is pinned as observed, with a floor of 12.
  - **TEACH success** probability matches 0.5 + 0.3·curiosity (+0.2 parent→child) over 2,000 trials, within 3σ.
  - **Knowledge loss:** when the last holder dies, `groupKnowledge` no longer contains it.
- [ ] **Commit:** `P2.8: discoveries`.

### Task P2.9: Client (humans, inspector, creation, notifications)

**Files:**
- `packages/client/src/render/humans.ts` (procedural figures: age scale, hair from appearance, grey for elders, clothing hue, action icon, selection ring);
- `ui/Inspector.tsx` (body: needs bars and mood; traits; action; knowledge; inventory; relationships; plan "(no mind yet)");
- `ui/CreateHumanDialog.tsx` (click a tile, name, sex, sliders or "surprise me");
- `ui/Notifications.tsx` (toasts for birth, death and discovery, plus the auto-pause setting);
- `FirmamentBar` shows Population;
- `e2e/humans.spec.ts`.

- [ ] **Tests:** `e2e/humans.spec.ts`:
  1. Create two humans at the meadow (dialog). Both are visible.
  2. Select one: the inspector shows 7 need bars.
  3. Run at 5× for 20 s → the selected person's hydration bar has changed, and at least one `DRINK` has appeared in their action history.
  4. Follow mode keeps the camera centred within 2 tiles.
  5. Death auto-pause: kill a human via the test-only route `POST /api/test/worlds/:id/kill/:hid`, registered only when `NODE_ENV=test` (guarded, and asserted absent in a production build test). The game pauses and shows a toast.
- [ ] **Commit:** `P2.9: client humans`.

### Task P2.10: Habits (Layer-1 social and cultural triggers)

**Files:** `packages/sim/src/humans/habits.ts` (the C-HABITS table as data, plus the check loop), `humans/habits.test.ts`, `humans/habits.registry.test.ts`.

**Interfaces:**
- Produces `registerHabit(def: HabitDef)` and `checkHabits(state, h, ctx): ActionChoice | null`.
- `HabitDef = { id: string; window?: [startMinute: number, endMinute: number]; when(state, h, ctx): boolean; chance(state, h): number; act(state, h): ActionChoice | null }`.
- **In P2, register:** night watch, cooking, upkeep, keeping the fire, grief, quarrel, curiosity, teaching, herding (dormant until DOMESTICATION) and climbing to look.
- **Later tasks register the rest:**
  - P4.6: checking a told fact;
  - P5.2: evening tales;
  - P5.3: offering, worship, ancestor prayer, drought prophecy;
  - P5.6: incitement, defence;
  - P5.7: scribing, reading;
  - P6.3: hunch prophecy;
  - P7.1: preaching.

- [ ] **Tests:**
  - **Registry:** `habits.registry.test.ts` holds the list of habit ids registered so far and asserts the registry equals it. Every later task that registers a habit adds its id there. **The P7 gate asserts the list equals all 22 C-HABITS ids.**
  - **Night watch:** a founder with curiosity 0.9, over 200 clear nights, does OBSERVE_SKY on 0.27 ± 3σ of nights, then sleeps. With ASTRONOMY the rate is 0.57 ± 3σ. With curiosity 0.3, never (distinguishing).
  - **Grief:** the survivor MOURNs on the day of the partner's death, then BURYs.
  - **Quarrel:** ARGUE and the FIGHT escalation match their formulas over 1,000 trials (3σ).
  - **Emergencies still win:** a person at hydration 10 with a firing habit DRINKs first.
  - **Eco culture smoke:** a 2-founder Eco world over 10 game years shows ≥ 1 TEACH, ≥ 1 OBSERVE_SKY and (once COOKING is known) ≥ 1 COOK, with no mind requests answered by any provider.
- [ ] **Commit:** `P2.10: habits`.

### Phase 2 gate (a step, not a stop)

The standard gate procedure (START_HERE §3.4: the full suite in a fresh clone), plus these phase checks. Logs go in `evidence/GATE-P2/`.
- The production rehearsal smoke passes with features `setup`, `worlds` and `humans`. Smoke step 5 creates two humans.
- **Eco 40-year soak:** `node scripts/dev/soak.mjs --seed 1 --founders 2 --years 40` prints population, births, deaths, bonds, discoveries and ticks/s. It shows population ≥ 4, no invariant errors, and ≥ 1,000 ticks/s with < 30 humans.

Then squash into `P2: bodies`, push (START_HERE §4), write `PHASE_REPORT_P2.md`, and start P3.1 immediately.
