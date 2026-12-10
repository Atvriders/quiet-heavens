# P5 Culture: Implementation Plan

> **For agentic workers (DeepSeek):**
> - Do the tasks in the order of `docs/plans/00-INDEX.md`, each with the standard task loop (START_HERE §3.2). When a task is done, start the next one immediately.
> - **Never stop here.** No task, gate, report or push in this plan is a stopping point (START_HERE RULE 0). The phase gate at the end is a step: run it, squash, push, write the phase report, then go straight on to P6.1.
> - If something blocks a task, follow START_HERE §3.5 and keep going.

**Goal:** Culture emerges:
- farming and herding; full building (granary, pen, raft, shrine, temple, tomb, idol, stele);
- oral tradition with generational decay;
- idols, deities, priests, offerings and prophecies;
- roles and influence;
- peoples splitting and migrating;
- mobs;
- writing that preserves words exactly.

**Architecture:** In `@qh/sim/src/`: `build/` (extended), `farm/`, `story/`, `religion/`, `roles/`, `groups/`, `mob/`, `writing/`. Mind kinds already exist: NAME, RETELL, DECIDE (bond, follow_leader, leave_people, join_mob, keep_rule, pray_to).

**Spec:**
- contracts: C-STRUCTURES, C-STORY, C-RELIGION, C-ROLES, C-GROUPS, C-MOB, C-TECH (FARMING, DOMESTICATION, CARVING, RAFT, COUNTING, WRITING, MASONRY, TOMBS), C-REVELATION (idol flaw mapping), C-LEXICON (fork on split), C-EVENTS
- `03-prompts.md`: P-NAME, P-RETELL, P-DECIDE
- design: §7.10–7.13

## Global constraints
- **Fidelity** uses exactly the C-STORY formula and STOPWORDS. Eco retelling is the deterministic truncation.
- **A deity is created only** via an idol, a prophecy or an ancestor (C-RELIGION). No other path.
- **The split site search is deterministic**, with tie-break `y·size + x`.
- **A mob** needs ≥ 4 to form and disperses at < 3.

## Review focus
1. **The fidelity decay rate.** It has to emerge from the budget rule, not be hard-coded. S7 measures it at generation 3: ≈ 0.49 ± 0.15 (P5.2).
2. **Devotion driving faith twice.** The cult drag belongs to the era model (P7). Here, devotion must not change Creator faith directly; only tags and acts do. Distinguishing test (P5.3).
3. **Split followers.** Minors must follow their mother, and an adult can't end up in two peoples (P5.5).
4. **A mob that never disperses** when its target flees out of range. Dispersal by timeout at 6 game hours (P5.6).
5. **Inscriptions read by people without WRITING.** READ requires the knowledge. Distinguishing test (P5.7).

---

### Task P5.1: Building, farming and herding (full)

**Files:**
- `packages/sim/src/build/{structures.ts, construct.ts, decay.ts}`: all C-STRUCTURES kinds, multi-builder work, collapse at 0%;
- `farm/{plots.ts, crops.ts}`: plant in spring or summer, harvest after 40 days, yield multipliers by regime, winter kills;
- `farm/herding.ts`: pens and goats, milk 2/day/goat;
- the raft CROSS flow.

- [ ] **Tests:**
  - **Hut:** BUILD requires HUT knowledge and its materials. Work completes at 30 builder-ticks, so two builders take 15 ticks.
  - **Crops:** a crop planted on spring day 5 is harvestable on day 45, yields 20 grain in a normal regime and 6 in drought (×0.3), and dies in winter.
  - **Decay:** a lean-to at 1%/day collapses after 100 days without repair (multi-call). REPAIR adds 10% per tick.
  - **Raft:** placed on a river tile, it allows CROSS when the ford is flooded.
  - **Granary:** meat spoils after 6 days instead of 3.
- [ ] **Commit:** `P5.1: building and farming`.

### Task P5.2: Oral tradition

**Files:** `packages/sim/src/story/{stories.ts, retell.ts (budget, RETELL request or Eco truncation), fidelity.ts (formula + STOPWORDS), knowledge.ts}`. TELL_STORY in `humans/actions`. The Memory-decay toggle applies here.

- [ ] **Tests:**
  - **Fidelity fixtures:**
    - `F("Remember me and do not eat from the violet tree","remember me and do not eat from the violet tree") = 1`;
    - a known 10-word paraphrase has its hand-computed F;
    - stemming: "eating" → "eat".
  - **Budget:** the teller's version has 20 words; a younger-generation listener gets 14 words (0.7) and a peer gets 18 (0.9); with Memory decay off, 20. The minimum is 5.
  - **S7 (fidelity part):**
    - Eco, the Creator's message is told generation to generation 3 times.
    - The generation-3 version has F within 0.49 ± 0.15 (pinned observed value with this tolerance).
    - **Both directions:** with decay off, F stays 1.0.
  - **Online RETELL** output longer than the budget is cut to the budget.
  - **Path independence:** a founder telling a grandchild directly gives budget ⌈W·0.49⌉, the same as founder → parent → grandchild.
  - **The best version is kept:** hearing a worse version later doesn't replace the better one (multi-call).
  - **Evening tales** (C-HABITS) are registered here. Eco, a holder at the evening fire with a listener who lacks the story tells it at rate 0.25 ± 3σ per evening check.
- [ ] **Commit:** `P5.2: oral tradition`.

### Task P5.3: Religion

**Files:** `packages/sim/src/religion/{deities.ts, devotion.ts, worship.ts, offerings.ts, priests.ts, prophecy.ts, ancestors.ts}`. The idol flaw mapping (C-REVELATION) is applied at CARVE completion.

- [ ] **Tests:**
  - **S6:** a CARVING-capable human completes an idol → `artifact.made`, then a NAME request and `deity.born` (Eco domain `river` within 5 tiles of the river, else `sun`/`stone`/`sky`). WORSHIP gives +0.05 devotion. The map pin reads "first idol · Year N".
  - **Prophecy:** "rain within 3 days", claimed on a day whose table has a front in 2 days → `prophecy.resolved {fulfilled:true}` at `dueTick`; witnesses' devotion +0.1 and the claimant's respect +10. A false claim → respect −15.
  - **Ancestors:** an entombed person with respect ≥ 70 who is prayed to by 3 distinct people → an `ancestor` deity.
  - **Devotion doesn't touch Creator faith:** in two runs with the same tags, one where devotion rises to 0.9 and one without, Creator faith is identical (distinguishing).
  - **Full S10:** an idol inherits its stone's flaw as "a crack runs inside from the left shoulder to the heart". The Creator tells the messenger-to-be. They BREAK the idol → verified.
- [ ] **Commit:** `P5.3: religion`.

### Task P5.4: Roles and influence

**Files:** `packages/sim/src/roles/{roles.ts, influence.ts}`: yearly recompute plus event triggers; up to 2 displayed roles in C-HUMAN priority order.

- [ ] **Tests:**
  - **Carver:** 3 CARVEs in a year → `carver`.
  - **Chief:** requires ≥ 8 adults and influence ≥ 1.5 × the second highest. A fixture where the margin is 1.4 gives no chief (distinguishing).
  - **Influence** equals the formula for a fixed fixture, to 1e-9.
  - **Display:** messenger + chief + carver → `[messenger, chief]`.
- [ ] **Commit:** `P5.4: roles`.

### Task P5.5: Peoples, tension and splits

**Files:** `packages/sim/src/groups/{peoples.ts, tension.ts, split.ts, siteSearch.ts, migrate.ts}`. The lexicon fork is in `lexicon/fork.ts`. A NAME request is made for the new people.

- [ ] **Tests:**
  - **Tension** equals the formula for a fixture people.
  - **S8 (live part):**
    - Force tension ≥ 0.6 for 30 days (test hook).
    - A DECIDE `leave_people` (scripted "leave"), then `follow_leader` decisions.
    - A new people appears across the river with a settlement and a forked lexicon (1 drift pass, so similarity is < 1), and `people.founded` lists the members.
    - Minors follow their mother.
    - No human belongs to two peoples (an invariant checked every day of the run).
  - **Site search** is deterministic and respects distance ≥ 15 from every settlement. Its +20 across-river bonus changes the choice in a crafted map (distinguishing).
  - **Budding:** a harmonious people (T < 0.45) with 30 adults and crowding ≥ 0.8 for 60 days buds off a daughter people. With 29 adults it doesn't (distinguishing).
  - **MAX_PEOPLES:** on an S island already holding 6 peoples, no split happens even when triggered.
  - **Settlements:**
    - the first dwelling founds a settlement;
    - a dwelling 13 tiles from every settlement founds a second (NAME job), while one 11 tiles away doesn't;
    - 30 days with no dwellings abandons a settlement.
  - **Merging:** a people reduced to 3 members joins the nearest people the next day.
  - **A split-off language diverges (C-LEXICON "Forks diverge"):** the daughter's sound-change rules differ from the parent's in ≥ 2 of 3. After 3 generations of drift, intelligibility is lower than between the parent and an unsplit control people.
- [ ] **Commit:** `P5.5: peoples and splits`.

### Task P5.6: Mobs

**Files:** `packages/sim/src/mob/{incite.ts, mob.ts, defend.ts}`, with THROW_STONE damage and stoning deaths (`violence`).

- [ ] **Tests:**
  - **S13** (scripted decisions):
    1. A priest INCITEs against the messenger.
    2. 5 of 7 nearby adults join → `mob.formed`.
    3. The messenger's father DEFENDs. With his mean respect at 80, the re-decisions (scripted "refuse" for 3 of them) leave fewer than 3 members.
    4. → `mob.dispersed {reason:'defended'}`.
  - **Eco join rule** probability is 0.6 when its condition holds and 0 otherwise.
  - **Timeout:** the target flees beyond range → after 6 game hours `mob.dispersed {reason:'timeout'}` (multi-call).
  - **Stone hits** happen at rate 0.35 over 1,000 throws, within 3σ.
- [ ] **Commit:** `P5.6: mobs`.

### Task P5.7: Writing and inscriptions

**Files:** `packages/sim/src/writing/{script.ts (a glyph per concept, generated per people), inscribe.ts (WRITE: tablet or stele artifacts), read.ts}`, with the WRITING discovery trigger wiring.

- [ ] **Tests:**
  - **S11:**
    1. A COUNTING holder who is messenger or priest, holding a story with importance ≥ 8, invents WRITING (chance multiplier).
    2. WRITE makes a stele whose text equals their version exactly → `inscription.made`.
    3. A WRITING-capable reader gets a version with `written:true` and fidelity equal to the inscription's.
    4. **Without WRITING**, READ is not possible (distinguishing).
  - **Glyphs:** the generated glyph set has 118 distinct glyphs, deterministic per people.
- [ ] **Commit:** `P5.7: writing`.

### Task P5.8: Client (culture)

**Files:**
- `packages/client/src/render/structures.ts`: procedural sprites for every structure kind, and decay shown as wear;
- `render/pins.ts`: pins for idols, tombs, temples and steles, with their names and years;
- `ui/PeoplesPanel.tsx`: peoples, populations, faith and the intelligibility matrix;
- `ui/StoryViewer.tsx`: a story's versions by holder and generation, with fidelity bars;
- inspector additions: devotions, roles, influence;
- the peoples overlay on the map (hue per people);
- server: `http/routes/{stories,peoples}.ts` (`GET /worlds/:id/stories`, `GET /worlds/:id/peoples`);
- `e2e/culture.spec.ts`.
- `features.push('culture')`, and add `culture` to `ci/smoke-features.txt` (smoke step 6e).

- [ ] **Tests:** `e2e/culture.spec.ts` (Eco, via test routes that set up scenarios):
  - an idol pin with its name appears;
  - the story viewer shows ≥ 2 versions with fidelity;
  - the peoples panel shows 2 peoples after a forced split;
  - axe on the new panels passes.
- [ ] **Commit:** `P5.8: client culture`.

### Task P5.9: Eco culture voice (stories, gods, prophecy, mobs, writing)

**Files:**
- `packages/mind/eco/corpus/{retell,religion,prophecy,mob,writing,naming}.yaml`;
- `packages/mind/src/eco/retell.ts`: paraphrase without adding content words;
- additional REACT and scene topic beats for idols, temples, offerings, prophets, splits, mobs, defence and inscriptions.

- [ ] **Tests:**
  - **RETELL** paraphrase never adds a content word that is absent from the teller's version, so fidelity falls only through truncation.
  - **Relevant topics:** a person who saw an idol today talks about it in ≥ 30% of their conversations that evening. The same holds for the messenger and for prophecy.
  - **Mobs:** incitement and defence lines name the real target and the real defender.
  - **Coverage:** the C-ECO minimums for these areas are met.
- [ ] **Commit:** `P5.9: Eco culture voice`.

### Phase 5 gate (a step, not a stop)

The standard gate procedure (START_HERE §3.4: the full suite in a fresh clone), plus these phase checks. Logs go in `evidence/GATE-P5/`.
- The production rehearsal smoke passes with features up to `culture`.
- S6, S7, S8 (live part), S10 (full), S11 and S13 pass.

Then squash into `P5: culture`, push (START_HERE §4), write `PHASE_REPORT_P5.md`, and start P6.1 immediately.
