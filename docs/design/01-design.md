# Quiet Heavens: Game Design (v1)

> Written 2026-12-09 by Claude (the supervising session) for the owner and for the builder (DeepSeek).
> **Authority order:**
> 1. `02-contracts.md` (numbers, formulas, types, protocols, schema)
> 2. `03-prompts.md` (AI input/output)
> 3. `04-ops.md` (Docker, CI, first run, security)
> 4. this document (intent and behavior)
> 5. the phase plans
>
> When two documents disagree, the higher one wins. Record the disagreement in `PROGRESS.md` and do not silently "fix" the higher one.
> Section references like **C-FAITH** point into `02-contracts.md`; **P-REPLY** points into `03-prompts.md`; **O-COMPOSE** points into `04-ops.md`.

---

## 1. What this is

Quiet Heavens is a self-hosted browser game. You are the unseen maker of a small island world, and you create its first people. They live full, autonomous lives under real weather and seasons: they eat, drink, sleep, explore, talk, invent words, bond, raise children, grow old and die. Each person thinks with an AI language model. They plan their day, talk with others, remember, reflect and make choices.

You can reach them only through text. A message from you arrives inside a person as meaning, not as sound. You never move them and never change their minds.

A tempter, **the Murmur**, lives in the world too, and it can only whisper. Over generations your words decay into stories, idols rise and peoples split apart. You hid a **signature** in the night sky and in the riverbed. The game asks one question: will they find you?

**Inspiration and originality.** The owner asked for a working version of the simulator shown in a YouTube animated series ("The God Window" by the channel Godview). That series is scripted fiction: nothing in it runs. Quiet Heavens makes the *mechanics* real. It reproduces mechanics only, never expression. It uses **no** names, characters, dialogue, artwork, palette, UI layout, logos or story beats from the series:
- humans are named by the player or generated;
- the tempter defaults to "the Murmur";
- forbidden-object rules are the player's own commandments;
- the look is our own (§13).

The project has no affiliation with the series.

---

## 2. Goals, non-goals, anti-goals

### Goals
- **G1. Every mechanic works for real.**
  - world generation, weather and climate cycles, ecology;
  - bodily needs, life cycle, families;
  - language invention and drift;
  - discoveries and building;
  - faith and awareness metrics;
  - the Creator's chat (one person or a group), prayers, commandments and compliance;
  - the Murmur;
  - idols and religions;
  - oral tradition (≈30% loss per generation);
  - peoples splitting;
  - one messenger per age, and followers;
  - revelations of hidden facts;
  - writing;
  - mobs;
  - centuries-long fast-forward.
- **G2. Every human is fully functional.** Each one has a body that must eat, drink, sleep and stay warm, plus a temperament, a memory, relationships, beliefs, and an AI mind. That mind produces their words, plans, reflections, prayers and meaningful choices.
- **G3. One-command deployment.** It runs with `docker compose up -d` from an image built by GitHub Actions and published to GHCR (amd64 and arm64), with **zero configuration files**: no `.env`, no `env_file:`, no `${…}` in compose. All settings, including the AI provider, key and budget, are entered in the browser and kept in the data volume.
- **G4. Bounded, visible cost.** A budget governor never lets AI spend exceed the owner's daily cap, and the simulation never stalls when the AI is slow, failing or out of budget.
- **G5. Eco feels equal.** With no AI API at all (the Eco preset), every mind still plans, talks, prays, answers you, reflects and tempts. It uses a large, original, pre-written corpus composed with live details, and in-character language understanding (§8.6, C-ECO). It must read like the AI version, not a lesser game, and it costs nothing. CI and most tests use it, because it is deterministic.
- **G6. Deterministic simulation core.** The same seed, the same player actions and the same AI replies always produce the same world, byte for byte. That makes bugs reproducible and tests exact.

### Non-goals (v1)
- Several gods or players per world, or accounts beyond the single owner.
- Voice, narration or music.
- A phone-first UI. The target is a desktop browser; tablets should be usable.
- War simulation beyond fights, mobs and stoning.
- Mods or plugins.
- Fine-tuning models.

### Anti-goals (these make it a failure even if "it works")
- The simulation freezes or crawls waiting for the AI.
- Any AI spend above the cap.
- A secret (AI key, passphrase, session secret) appears in the image, the compose file, the repo, logs, exports or evidence files.
- Humans who know they are in a game, talk like modern chatbots, or know things nobody taught them.
- Any way for the player to puppet a human: choose their action, put words in their mouth, or edit their mind.
- A faith or awareness number that moves without a traceable cause. Every change must be explainable from logged tags and actions.
- Anything that copies the series' characters or look.
- An Eco mode that feels like a downgrade: repeated lines, replies that ignore what you wrote, or generic text with no names or places.

---

## 3. Approaches considered

| Approach | What | Trade-offs | Verdict |
|---|---|---|---|
| **A** | TypeScript monorepo: a deterministic sim (pure TS), an AI orchestration package, a Fastify + WebSocket server and a React + PixiJS client, shipped as one container | One language end to end. Matches the owner's other Node/TS projects. No native modules (Node's built-in `node:sqlite`), so multi-arch images are trivial. The browser means nothing to install. One typed contract shared by every layer | **Chosen** |
| B | Python simulation (FastAPI) plus a separate JS front end | Good numeric libraries, but two languages and toolchains, duplicated types and a heavier image | Rejected |
| C | Native engine (Godot or Unity) desktop game | Better graphics tooling, but no browser and no meaningful container image, and it needs art assets | Rejected: contradicts "run the docker compose" |

---

## 4. Glossary

| Term | Meaning |
|---|---|
| Creator | The player. Called "God" by nobody in the UI; humans name the voice themselves. |
| Human / person | A simulated person (C-HUMAN). |
| People | A group with its own name, words and customs. A world starts with one; more appear by splitting. |
| Settlement, household | A cluster of dwellings / a bonded couple and their dependent children. |
| The Murmur | The tempter agent (§11). |
| Vows | The rules the Creator sets for themself when a world is created (§9.1). |
| Messenger, age | In "one messenger per age" mode, the only person who can hear the Creator, and the period they serve (§9.7). |
| Faith | 0–100 per person: how they speak of you, how often they think of you, whether they act on your words (C-FAITH). |
| Awareness | 0–3 per person: noticed the signature → suspects meaning → understands it is a maker's mark (C-AWARE). |
| Followers | People who adopted the current messenger's message. |
| Signature / sigil | The Creator's mark, hidden in the stars and the riverbed (§6.2, C-SIGIL). |
| Ledger | The unremovable log of everything the Creator does. |
| Chronicle | AI-written history, by season or by era. |
| Commandment / covenant rule | A Creator message marked as a commandment, compiled into checkable rules (C-COVENANT). |
| Hidden fact | Something true about an object or the future that no human has observed yet (§9.5). |
| Era | A fast-forward of more than 5 years, run on the aggregate model (§12). |
| Mind request | One unit of AI work (C-MIND). |
| LOD tier | FOCAL / ACTIVE / BACKGROUND: how much AI a person gets (§8.2). |
| Tick | 10 game minutes. |

---

## 5. A session of play

1. **First run.** Open `http://<host>:3060` and type the setup code from the container log. Choose a passphrase. Choose an AI preset (§8.4): Rich (Claude Opus 5.5, pre-selected), Balanced, DeepSeek, Trio (all three), Eco (no AI, free) or Custom, and paste the key(s) it needs. Set a daily budget.
2. **New world.** Choose a name, seed and size, the vows (§9.1), a sigil, whether the Murmur is on and what it is called, memory decay, and miracles. The island is generated and you watch it.
3. **First humans.** Name them, choose sex and temperament (or "surprise me"), and click where they wake. The default is two, and you can create up to six until the first birth.
4. **Watch and listen.** They drink, explore, meet and coin words. You can change speed, follow anyone, and inspect anyone's body and mind.
5. **Speak.** Open the Voice to one person or a group. The reply arrives in their own words, with a translation you can toggle.
6. **Covenant.** Mark a message as a commandment. It is compiled into rules, and compliance is tracked.
7. **Time passes.** Seasons, droughts, births and deaths. Prayers reach your inbox and the Murmur works.
8. **Silence.** Switch to "one messenger per age" and choose a messenger. They preach, and followers come or they don't.
9. **Centuries.** "Let years pass" runs the era model, writes a chronicle, and rematerializes a living world of many peoples.
10. **Will they find you?** Awareness rises only when someone notices the signature and understands it.

---

## 6. World

### 6.1 New-world settings (wizard), with defaults

| Setting | Default | Notes |
|---|---|---|
| Name | "Untitled world" | |
| Seed | random uint32 | Shown and editable |
| Size | M (96×96 tiles) | S = 64, L = 128 |
| Vows | see §9.1 | |
| Murmur | on, named "the Murmur", 3 whispers/day | Can be renamed |
| Memory decay | on (≈30% loss per generation) | Off = stories retold verbatim |
| Miracles | off ("No wonders" vow) | |
| Kinship rule | founders' exception (§7.7) | Alternatives: "strict" (no siblings ever) |
| Creation window | until the first birth | Alternatives: "Year 1 only", "always" |
| Sigil | 1 of 12 glyphs, or drawn on a 5×5 grid | C-SIGIL |

### 6.2 Generation (deterministic from the seed; C-WORLDGEN)

- **Island.** Radial falloff plus layered noise, giving an ocean ring and beaches.
- **Biomes.** Biased by region: mountains and peaks in the eastern third, desert and scrub in the south, forest in the north, grassland in the middle. There is marsh at the river mouth and an optional lake.
- **The river.** It runs from the eastern highlands to the western sea through the middle third, meandering. It has 1–3 **fords** (shallow crossable tiles) and one **wide stretch** whose bed holds the sigil.
- **Resource nodes.** Berry bushes, fruit trees, wild grain, roots, reeds, clay, flint and stone outcrops, timber (forest tiles), and fish stocks (river, lake and shallows).
- **Fauna.** Deer herds, goats in the hills, wolf packs in forest and hills, birds (ambient, plus eggs in spring), and fish.
- **Landmarks.** 3–5 unique features from C-LANDMARKS (for example the Violet Tree, the White Stone, Twin Springs, the Echo Cave and the Hot Spring), placed in different regions. One of them sits by **the Meadow**, the default starting area near the river's middle.
- **Sky.** About 600 stars. The sigil is drawn by 6–12 bright stars that are visible on any clear night.
- **Riverbed.** The sigil is laid in stones across the wide stretch. They are visible when the river level is below 0.25 (drought). They are also visible from the summit of the highest peak at midday in clear weather, at any river level.

### 6.3 Time (C-TIME)

- **Clock.** A tick is 10 game minutes, so a day is 144 ticks. A season is 30 days and a year is 4 seasons (Spring, Summer, Autumn, Winter) = 120 days. Tick 0 is **Year 1, Spring, Day 1, 06:00**.
- **Speeds.** Pause, 1× (one game day per real minute), 5×, 20×, 100× and Max.
- **Auto-pause** (rewritten in round 4). The server stops the world when something happens that you would want to see: a prayer to you, a death, a split, a new step of awareness, a milestone of the messenger's following, a whisper that was heard, a discovery nobody alive had made, and a birth if you ask for it. It always says why. Each trigger is a switch in Settings; the exact rules are in C-AUTOPAUSE.

### 6.4 Weather and climate: the "weather tables" (C-WEATHER)

- **The table.** Daily weather is precomputed from the seed, two years ahead, and extended on demand. The Creator sees all of it in the Forecast panel, and the Murmur sees 7 days ahead. The table only changes through Creator miracles, which are logged.
- **Baselines.** Seasonal temperature and rain probability, a diurnal cycle, cooling with elevation, and snow on the peaks in winter.
- **Fronts.** Each rain episode is announced by the **wind turning west 3 days before it, about 80% of the time**. Dry spells blow from the east. This is a pattern that patient observers (and the Murmur) can learn.
- **Regimes.** NORMAL, WET, DRY and DROUGHT, chosen by Markov switching modulated by a slow cycle of 7 ± 2 years. Droughts last 20–60 days and come about once a decade (calibrated to 9–21 per 150 years).
- **River level** (0–1) follows the last 30 days of rain, with a lag. Fords flood above 0.85, on about 2% of days. The riverbed sigil shows below 0.25, which happens on about half of drought days but only about 3% of ordinary days.
- **Effects.**
  - Springs and puddles dry up, which affects hydration.
  - Plant and crop yields rise and fall with the weather.
  - Animals migrate to water.
  - Cold and heat exposure.
  - Storms carry injury risk outdoors, and lightning can start wildfires in dry summers.
  - Fog halves perception.
  - Snow falls in the mountains, and in harsh winters on low ground too.
  - Clear nights allow star-watching.
- **Visuals.** Rain, snow, fog, cloud shadows, a sepia drought filter, lightning flashes, and day/night light with fire glow.

### 6.5 Ecology (C-ECOLOGY)

- **Plants** regrow by season and moisture. Overharvesting depletes them, and fire destroys them until they regrow.
- **Animals.** Herds graze, wander, drink and flee. Wolves hunt herds; they attack a lone human only at night, away from fire, and only when hungry. Populations follow births and deaths up to a carrying capacity, and hunting can deplete them.
- **Goats** become herdable after the DOMESTICATION discovery.
- **Fish** stocks are kept per river segment, and drought lowers them.

---

## 7. Humans

### 7.1 Identity (C-HUMAN)

Each human has:
- a name, sex, birth tick, generation, parents, partner and children;
- a people and a household;
- an appearance (skin, hair, hairstyle, clothing hue);
- a temperament: seven traits from 0 to 1 (curiosity, diligence, sociability, empathy, anxiety, pride, courage);
- knowledge, skills, roles and an inventory.

The player sets each founder's name, sex and temperament, or picks "surprise me". Children inherit the mean of their parents' traits plus noise, and learn their household's words.

### 7.2 Body and needs (C-NEEDS)

There are seven needs, each from 0 to 100: Satiety, Hydration, Energy, Warmth, Health, Social and Safety.
- **Infants** cannot feed themselves; a carer must CARE for them. Children under 6 follow a carer.
- **Death causes:** starvation, dehydration, exposure, injury (falls, storms, wolves, stoning), illness and old age.
- **Health** recovers when the other needs are met.
- **Illness** is a rare event: it rises with exposure and crowding, MEDICINE reduces it, and it can spread to people nearby.

### 7.3 Life cycle (C-LIFE)

- **Stages:** infant 0–3, child 3–12, adolescent 12–16, adult 16–55, elder 55 and over.
- **Bonds.** Pair bonds form between adults. The mind decides (DECIDE); in Eco mode a rule decides.
- **Births.** A bonded couple who live together and are fed and healthy can conceive. Pregnancy lasts 90 days, followed by birth and then 120 days of postpartum infertility.
- **Death.** The mortality hazard rises with age, and infants carry extra risk.
- **Mourning.** Grief changes moods and memories. The body is buried, and later a tomb may be raised.

### 7.4 What a human can do (C-ACTIONS)

| Group | Actions |
|---|---|
| Moving | move, wander, explore (seek unseen tiles), climb (to a vantage or summit), cross a river (by ford or raft), flee, migrate |
| Body | drink, eat, sleep, rest, sit, warm up at a fire |
| Food | forage, hunt, fish, plant, tend, harvest, herd, cook |
| Materials | gather wood, stone, reeds or clay; craft an item (C-ITEMS) |
| Building | build or repair a structure (C-STRUCTURES), make fire, tend fire, carve (idol or figure), write or inscribe, read |
| People | talk, teach, tell a story, play (children), care (for a child or the sick), court, bond, mourn, bury |
| Faith | pray (to the Creator or a deity), worship at an idol or temple, make an offering, preach, prophesy |
| Senses | observe the sky (night), inspect an object, break an object, look at one's reflection, sit by the water |
| Conflict | argue, fight, throw a stone, defend someone, incite, join a mob, disperse |

### 7.5 How a human decides: two layers

**Layer 1, body and habit** (every tick, no AI; C-UTILITY):
- Utility scoring over the actions the body can do right now, using needs, traits, time of day, weather, the current plan step, nearby people and threats.
- Emergencies override everything: thirst, starvation, freezing, danger.
- This layer keeps everyone alive and moving even when the AI is off.
- **Habits** (C-HABITS) live here too: telling stories at the evening fire, teaching children, watching the night sky, praying at tombs, preaching, prophesying in droughts, writing, quarrelling. So every mechanic still happens with no AI, and for people whose minds get little AI time.

**Layer 2, mind** (AI, event-driven; §8). The mind:
- produces the day's intentions (a plan), all speech, reactions to important moments, reflections, prayers and their words;
- makes the meaningful choices: bonding, naming, following a messenger, leaving their people, carving an idol, keeping or breaking a commandment, joining a mob, standing in a mob's way.

Mind results bias Layer 1 (plan bonuses and forced choices) and write memories, beliefs and relationship changes. **The mind never overrides the body.** It can only pick among actions the body can do, and impossible intents are dropped with a memory such as "I wanted to X but could not".

### 7.6 Memory (C-MEMORY)

- **The stream.** Each person has a memory stream: observations, conversations, thoughts, revelations (your words), intrusive thoughts (perceived whispers, which carry no source), stories heard and dreams. Each memory has an importance from 1 to 10.
- **Retrieval** for a prompt combines recency, importance and relevance (BM25 over the current situation's keywords). Core memories are always included: your words to them, their bond, the deaths of kin, and their own discoveries.
- **Nightly reflection** distills insights and updates beliefs about self, others, the world, the voice and the signature.
- **Compression.** Old, low-importance memories are compressed into a life summary.
- **Knowledge limits.** A person knows only what they lived or were told. They have no modern knowledge and know no religions from outside the world.

### 7.7 Social life (C-SOCIAL)

- **Relationships.** Each person has their own regard for every other person: affinity (−100..100), trust and respect (0..100). Each pair also shares familiarity (0..100), kinship and a bond (none, friend, partner or rival). A person's reputation is the respect others give them.
- **Households** are a bonded couple and their children until those children bond. They share a shelter, food stores and the fire.
- **Conversations** happen when people are near each other and idle, or working together. The mind supplies the content (scene or turn mode, §8.1).
- **Teaching** passes knowledge. Watching someone use a skill can also pass it, by chance.
- **Kinship rule.**
  - Default, the "founders' exception": a bond is **never** allowed between parent and child. Siblings may bond only when no eligible non-sibling exists in the same people. This is what lets a world founded by two people grow.
  - "Strict": no sibling bonds at all. Growth then needs the Creator to create more founders inside the creation window.
  - **The only depiction anywhere is "X and Y bonded."** There is no romantic or sexual content in prompts or outputs.

### 7.8 Language (C-LEXICON)

- **Coining words.** Humans start with no shared words. The first time a concept is communicated, a word is coined, built procedurally from the people's sound system. A pair can coin a **private word** for each other.
- **Speech bubbles** show their words in a glyph-like spelling of the native word. The Creator can toggle an English translation, and the Voice always translates.
- **Drift.** Children learn their household's words, and each generation mutates words slightly. Separated peoples drift apart until they barely understand each other, measured by an intelligibility score.
- **Talking across peoples** with low intelligibility is lossy: gestures and the few shared words carry the meaning.
- **Writing** (§7.9): once invented, a people has a script of glyphs, one per concept.

### 7.9 Knowledge and discoveries (C-TECH)

- **Twenty discoveries:** fire, shelter, cooking, stone tools, spear, fishing, basketry, farming, hut, pottery, domestication, carving, raft, counting, medicine, astronomy, writing, weaving, masonry and tombs.
- **Triggers.** Each has prerequisites and triggers: accidents (sparks from flint), needs (cold nights without shelter), observation (sprouting seed grain, lightning fire) and curiosity.
- **Proposed ideas.** A mind can propose an idea ("I want to try tying logs together"). It is matched against the tree, and if the prerequisites are met the attempt gets a bonus chance.
- **Spread and loss.** Knowledge spreads by teaching and by watching, and is **lost** when no living person holds it.

### 7.10 Building and places (C-STRUCTURES)

- **Structures:** fire pit, lean-to, hut, granary, farm plot, pen, raft or ferry, shrine, temple, tomb, idol and stele.
- **Requirements.** Structures need materials, knowledge and work. They decay without upkeep.
- **Settlements** emerge from clusters of dwellings, and peoples name their places. Names come from the mind (NAME) in their language, with a translation.

### 7.11 Belief, faith and religion (C-BELIEF, C-FAITH, C-RELIGION)

**What each person holds about the Creator:**
- whether they heard the voice themselves;
- what they think it is (free text, under 30 words);
- their latest stance (−1..1) and their doubts;
- the commandments they know, each with a fidelity;
- their awareness of the signature;
- their stance toward the current messenger.

**Faith** has three components: Talk, Attention and Action (§10).

**Other gods:**
- When someone carves an idol and names a god, a **deity** appears. Its domain is river, sun, stone, sky, ancestor, or "the voice, garbled" (a misremembered Creator).
- Religion brings priests, offerings (food moves to the priest's store), temples, prophecies (claims about the future that are checked when due; fulfilled ones strengthen a cult) and ancestor veneration at tombs.
- Devotion to deities is tracked separately from faith in the Creator.

### 7.12 Oral tradition (C-STORY)

- **Stories.** Your words become **stories** held by the people who heard them.
- **Retelling** rewords a story within a word budget:
  - about 70% of the words survive per generation of age gap, so a founder's grandchild keeps about 49%, whether told directly or through a parent;
  - about 90% survive when telling a peer;
  - 100% survive when the Memory-decay setting is off;
  - each person keeps the best version they have heard.
- **Fidelity** measures how much of your original wording survives (C-STORY formula).
- **Written stories don't decay.** Inscriptions and tablets keep the exact text for anyone who can read.

### 7.13 Roles, influence, splits and mobs (C-ROLES, C-GROUPS, C-MOB)

- **Roles** emerge from what people repeatedly do and claim: carver, priest, healer, hunter, farmer, ferryman, elder, chief and prophet. The messenger is the one role the Creator assigns.
- **Influence** grows with respect, role, age and kin count. It drives persuasion, leadership and mobs.
- **Splits.** A people splits when **tension** (belief divergence, quarrels, crowding, scarcity) stays high for a month and a leader decides to leave. A large, crowded people also **buds off** a daughter people. Loyal kin and friends follow. They settle elsewhere (across the river, or the north forest), develop new sound habits, and go their own way.
- **Limits.** The island holds a bounded number of peoples (S 6, M 10, L 14), and a people that dwindles merges into its neighbours.
- **Mobs.**
  1. An influential person incites the crowd against someone.
  2. Each person decides whether to join, based on anger, fear and loyalty.
  3. A mob may throw stones.
  4. A respected person standing in the way makes members re-decide. If too few remain, the mob disperses.

---

## 8. Minds: the AI layer (C-MIND, 03-prompts)

### 8.1 Kinds of mind work

| Kind | When | Output |
|---|---|---|
| PLAN | dawn | day intentions as action hints, an optional prayer, an optional idea |
| REACT | salient events (C-SALIENCE) | inner reaction, optional speech, prayer and decision, memory, belief changes, tags |
| CONVERSE | people meet | a short exchange plus each participant's outcomes. **Scene** mode writes the whole exchange in one call; **turn** mode makes one call per line and is used when the Creator is watching focal people |
| REFLECT | night (importance threshold) | insights, belief and self-summary updates, signature interpretation |
| DECIDE | choices with options | chosen option plus reasons |
| REPLY | the Creator messaged them | their reply plus reaction |
| NAME | birth, place, deity, people | a name (meaning in English) |
| RETELL | telling a story | the story reworded within the budget |
| COMPILE | a commandment was given | covenant rules (C-COVENANT) |
| MURMUR | every 3 game days, and when the Creator talks to it | whisper plan, or a chat reply |
| CHRONICLE | each season (live) and each era chunk | history text |
| BIOGRAPHY | era rematerialization | life sketches for notable people |

### 8.2 Level of detail (C-LOD)

| Tier | Who | Gets |
|---|---|---|
| FOCAL (≤ 6 by default) | selected or followed by the Creator; in an open chat; the messenger; chiefs, priests and prophets; anyone in a salience ≥ 8 event | daily PLAN; REACT at salience ≥ 6; turn or scene conversations; nightly REFLECT |
| ACTIVE (≤ 18 by default) | the next most influential and involved | PLAN every 2 days; REACT at salience ≥ 8; scene conversations; REFLECT every 3 nights |
| BACKGROUND | everyone else | habits (C-HABITS); templated reactions, except one real REACT at salience ≥ 9; scene conversations every 3 days; REFLECT every 30 days |

Tiers are re-scored every game hour (C-LOD). A **pacing** rule stretches thinking intervals so the day's budget lasts until midnight UTC instead of running out in minutes. At high speed, minds also think less often per game day (the C-LOD multiplier).

### 8.3 The sim never waits
- Requests are queued by priority (C-PRIORITY).
- A result is applied when it arrives, if it is still relevant: a plan for a day that has already passed is dropped, while replies to the Creator are always delivered.
- People whose mind is pending keep living on habit.

### 8.4 AI presets (C-SETTINGS, C-PROVIDERS)

Mind work runs on three **tiers**:
- **smart:** replies to you, the Murmur, commandments, the chronicle;
- **fast:** everyday thinking for FOCAL and ACTIVE people;
- **bulk:** everyday thinking for BACKGROUND people, plus names, retellings and biographies.

Presets route each tier to a model:

| Preset | smart (talks with you) | fast (focal minds) | bulk (everyone else) | Est. $/hour at 1×* |
|---|---|---|---|---|
| **Rich** (pre-selected) | Claude Opus 5.5 | Claude Opus 5.5 | Claude Opus 5.5 | ≈ $33 |
| **Balanced** | Claude Opus 5.5 | Claude Haiku 5.5 | Claude Haiku 5.5 | ≈ $1.50 |
| **DeepSeek** | deepseek-v4-pro | deepseek-flash | deepseek-flash | ≈ $0.64 + reasoning |
| **Trio** (all three) | Claude Opus 5.5 | Claude Haiku 5.5 | deepseek-flash | ≈ $1.40 |
| **Eco** | Eco engine | Eco engine | Eco engine | $0 |
| **Custom** | any provider and model per tier, including OpenAI-compatible or local | | | — |

\*Estimated for 6 focal minds by the C-SETTINGS formula. Real cost depends on how much you talk and on the world's size.

- **Keys.** Rich, Balanced and Trio need an Anthropic key; DeepSeek and Trio need a DeepSeek key. A tier whose key is missing or bad runs on Eco until it's fixed, and the AI status says so. It never moves to a different paid provider.
- **How each provider is called.**
  - Anthropic: the official `@anthropic-ai/sdk`, with structured outputs, prompt caching and server-side refusal fallback.
  - DeepSeek and OpenAI-compatible: HTTP with JSON mode. DeepSeek is never sent `max_tokens`.
- **Switching.** You can switch presets at any time; minds keep their memories.
- **Validation.** Every output is JSON validated against its schema, with one repair retry. If it still fails, the Eco engine answers and the failure is logged.

### 8.5 Budget governor (C-BUDGET)

- **Owner settings:**
  - daily cap in USD (default 3.00);
  - a reserve for your own conversations (default 20% of the cap);
  - maximum concurrent requests (8);
  - maximum requests per minute (60);
  - maximum FOCAL and ACTIVE counts (6, 18).
- **Shown in the UI:** spend today, projected spend per hour at the current speed, cache-hit rate, queue depth and mode.
- **The cap is hard:** spending never goes above it.
- **Pacing:** minds think less often, as needed, so the budget lasts the whole day.
- **At 80% of the non-reserve budget:** a degraded mode with fewer focal minds and longer intervals.
- **When the non-reserve budget is spent:** only your own conversations (REPLY, and talking to the Murmur) continue, paid from the reserve. Everything else uses templates.
- **At the cap:** everything uses templates until 00:00 UTC.
- **Reset:** spend resets at 00:00 UTC.
- **Prices:** each model's prices are editable in Settings (defaults in C-BUDGET).

---

### 8.6 Eco minds: no AI, same feel (C-ECO)

Eco is a full mind engine. It needs no AI API, costs nothing, and is built to feel equal to the AI presets:
- **Pre-written and original.** Thousands of short fragments (lines, thoughts, prayers, replies, whispers, chronicle sentences), each tagged with when it fits: personality, mood, need, weather, relationship, faith, event.
- **Composed, not canned.** A reply or conversation is assembled from parts that fit together. Slots are filled from the live world (names, places, what just happened, the very word you used), and a small grammar varies the phrasing.
- **It listens to you.** Your messages are analysed without AI (intent, names and nouns, tone, what you said before), so replies answer what you actually wrote. When you say something beyond their few words, they react in character with partial understanding, echoing what they did catch.
- **Everyone has their own voice.** Temperament shapes sentence length, favourite words and how they address you. Children speak more simply.
- **No parroting.** A person never repeats a line within 30 game days, and lines used recently are avoided across their people.
- **Same mechanics.** Eco output carries the same tags, so faith, awareness, the covenant and the Murmur behave exactly as with AI. Replies arrive after a short, natural typing pause.
- **Full minds for everyone.** Because Eco is free, every person in an Eco world gets full focal-level thinking, not just six.
- **Measured, not assumed.** A quality gate checks it: no repeats, high variety, lines grounded in the live world, and replies that understand ≥ 85% of a labelled test set of messages.

## 9. The Creator (you)

### 9.1 The Vows

The vows are chosen at world creation and have a panel of their own, "The Vows".

| Vow | Default | Changeable? |
|---|---|---|
| **Words only.** You act only by text. | always | no |
| **Their minds are theirs.** No puppeting. | always | no |
| **The open Ledger.** Every act is logged and can't be removed. | always | no |
| **No wonders.** Miracles disabled. | on | Turning it off later is logged as a broken vow |
| **Address.** "Anyone", or "One messenger per age". | Anyone | Switching modes is logged |
| **Creation window.** You may create humans until the first birth (or Year 1 only / always). | until first birth | no |

### 9.2 Speaking
- **Threads.** Open a thread with one person or several (a group thread) and type.
  - Delivery: the message is delivered as meaning.
  - Reply: their mind answers (REPLY, smart tier), with a typing indicator while it works.
  - Translation: the reply shows in English, and their own words can be revealed.
- **The Murmur** has its own thread.
- **Who is reachable.** The dead can't be reached. In messenger mode, only the messenger can.
- **Commandments.** Each message can be marked as one (§9.4).

### 9.3 Prayers
- **The inbox.** Prayers arrive with who prayed, their words, where they were and what was happening.
- **Answering.** You answer by opening a thread, if your address mode allows it. You can also dismiss a prayer.
- **Silence** is a choice, and it is part of the story.

### 9.4 Commandments (covenant)
- **Compiling.** COMPILE turns a commandment into rules: forbid or require an action, on a target, under an optional condition (C-COVENANT). For example: "Do not eat the fruit of the Violet Tree" becomes FORBID EAT_FROM on the landmark `violet_tree`.
- **Who knows it.** People who heard it, or heard a story of it, know it with a fidelity.
- **Obedience is a choice.** When someone who knows a rule is about to break it, they decide whether to keep it: by their mind, or for minds with little AI time by a roll shaped by their faith, diligence and trust. Keeping it feeds faith's Action component; merely knowing a rule earns nothing.
- **Violations** are logged, for example "Ner ate from the Violet Tree, Year 3".

### 9.5 Revelation and hidden facts
- **What exists.** The world holds **hidden facts**:
  - flaws inside stone and inside the idols carved from it;
  - things buried in the ground;
  - tomorrow's weather.
- **What you can do.** You see them in the inspector and can tell someone about them.
- **Verification.** If they check and find it true (break the stone, dig, or wait for the day), their trust in your voice jumps (C-REVELATION). This is information, not a miracle, so it is allowed under "No wonders".

### 9.6 Miracles (only when "No wonders" is off)
- **Available miracles:** send rain (tomorrow becomes rain), calm a storm, heal one person, or bless a harvest (+50% yield this season).
- **Logging.** Each one is logged.
- **Interpretation.** People interpret miracles however their minds do.

### 9.7 Messengers and ages
- **Choosing.** In messenger mode you choose one messenger per **age**, and the choice is irreversible.
- **When an age ends.** When the messenger dies, or after 50 years. A new age then lets you choose again.
- **Who hears you.** Only the messenger.
- **Preaching.** The messenger may preach, teach and write. Each listener's mind then decides to follow, to reject, or to wait.
- **The counter.** Followers are counted in the top bar.

### 9.8 Seeing everything
- **Inspector:**
  - body;
  - mind: plan, recent thoughts, memories, beliefs, relationships;
  - LOD tier;
  - hidden facts of any object.
- **Overlays:** faith heat, peoples, languages, weather.
- **Charts:** faith over time per person and per people, population, awareness, intelligibility.
- **Other panels:** Forecast, Ledger, Chronicle, and the Story viewer (each version of a story, with its fidelity).

---

## 10. Metrics (C-FAITH, C-AWARE)

- **Faith** (per person, 0–100) has three components:
  - **Talk:** the stance in the person's utterances that mention you;
  - **Attention:** how often they think of you;
  - **Action:** whether they keep your commandments when tempted to break them, or practise toward you. Merely knowing a rule earns nothing.

  The weights are 35 / 30 / 35, using warm-started running averages. A person who has never heard of you scores 0. World faith and per-people faith are the mean over people aged 5 or older.
- **Awareness** (per person, 0–3) is the highest level reached:
  - 1: sighted the signature;
  - 2: their reflection calls it meaningful;
  - 3: their reflection says a maker made it.

  World awareness is the mean of level/3, shown as a percentage.
- **Other metrics:**
  - population and year;
  - followers (messenger mode);
  - Murmur pressure (Creator-only: whispers perceived in the last 30 days and the faith change that followed);
  - intelligibility between peoples;
  - story fidelity.

---

## 11. The Murmur (C-MURMUR, P-MURMUR)

- **Waking.** It wakes right after the Creator's first message to anyone, or at the start of Year 2 if the Creator stays silent. It needs the world setting to be on.
- **Its goal:** to lower the world's faith in the Creator.
- **Its powers:**
  - **Whisper:** one target, ≤ 30 words, up to N per day (default 3).
  - **Observe:** public events and utterances, needs and moods, relationships and expressed beliefs. Not private thoughts, and not the Creator's threads.
  - **Forecast:** the weather table, 7 days ahead.
- **Its limits:** no physical acts. It is invisible to humans and never ages.
- **Perception.** Each whisper passes a perception roll (C-MURMUR).
  - If perceived, it enters the target's next mind request as **an intrusive thought with no source**.
  - If not perceived, it **dissolves**, and the Creator sees it fade.
- **Planning** happens every 3 game days (smart tier). The Murmur picks targets, writes whispers and can run a **proxy prophecy**: it feeds a forecast to an ambitious person as a hunch, who may then announce it as a prophecy. The prompt pushes it toward true but misleading framing: credit shifting, pointing at the voice's silence, offering tangible alternatives.
- **Outcomes.** It tracks each target's faith over the 10 days after a whisper and adapts.
- **The Creator** can talk with it in its own thread. It answers in character, knows its role and never lies about its own powers.

---

## 12. Ages and the long fast-forward (C-ERA)

- **Choosing.** "Let years pass" takes N from 1 to 1000.
  - N ≤ 5 runs the normal simulation at Max speed, with every mind at BACKGROUND and auto-pause off.
  - N > 5 runs **era mode**. The Creator is silent throughout.
- **Era mode, step by step:**
  1. Each people is converted into an aggregate: population by age band and sex; households; food security; health; the distribution of faith (mean and spread); awareness counts; devotion per deity; known discoveries; words; settlements and structures; tension; notable lineages; priest count; and Murmur pressure.
  2. The model steps **by season**, using the same weather table, so droughts line up. It covers births and deaths, faith dynamics (memory decay each generation unless inscriptions or a messenger's followers hold it), cult growth, splits, technology diffusion, word drift each generation, awareness chances (astronomers × clear skies) and events (droughts, famines, rare epidemics, temples, prophets).
  3. **Chronicle:** one CHRONICLE job per people per 100 years, batched, plus a world summary.
  4. **Rematerialization:**
     - individuals are created from the aggregates (total capped at 300; larger peoples are scaled down and flagged "represented");
     - households, names, traits and beliefs are sampled from each people's distributions;
     - roles are assigned (priests, carvers, elders, a chief, a ferryman);
     - memories are seeded: shared cultural memory (that people's current version of your words) plus templated personal memories;
     - up to 6 notable people per people get BIOGRAPHY sketches;
     - structures are laid out on the settlement sites: huts, a temple, idols and tombs of named ancestors.
  5. The Ledger records "Era: Year A–B", the world resumes **paused**, and the Murmur keeps a summary of its own work.
- **Limits.** Island capacity caps the total population (about 400 people on a medium island). The number of peoples is capped by island size (S 6, M 10, L 14), and dwindling peoples merge into their neighbours. Only people who know the Creator can have faith in it.

---

## 13. Presentation: our own look (C-THEME)

- **Mood:** ink and parchment under a night sky. This is deliberately unlike the series' dark-teal and cream dashboard.
- **Palette tokens** (exact values in C-THEME): night ink, deep indigo, parchment, sepia text, gold leaf, faith teal, Murmur violet (Creator-only) and ember (danger).
- **Fonts:** Cormorant Garamond for display and Inter for the UI. Both are bundled through `@fontsource`, with no CDN at runtime.
- **Layout.**

```
┌────────────────────────── Firmament bar ───────────────────────────┐
│ Y3 · Summer · D12 06:40 ☀ 24°  │ Faith 41% · Aware 0% · Pop 6 · ✦ │
├──┬──────────────────────────────────────────────────────┬──────────┤
│V │                                                      │Inspector │
│P │                isometric world map                   │ (drawer) │
│C │                                                      │          │
│M │                                                      │          │
│S │                                                      │          │
│L │                                                      │          │
│… │                                                      │          │
├──┴──────────────────────────────────────────────────────┴──────────┤
│ ⏸ ▶ ▶▶ ▶▶▶ ⏩ Max │ Let years pass… │ event ticker ────────────────  │
└────────────────────────────────────────────────────────────────────┘
```

  The left rail holds Voice, Prayers, Covenant, Messenger, Signature, Ledger, Chronicle, Charts, Forecast, Peoples and Settings. The Voice opens as a parchment drawer; you can't type straight into a map overlay.
- **Map.** Isometric 2:1, drawn as painterly flat shapes. Since round 4 the rule for art is: **original, stored in the repository and served by the game itself.** It may be drawn by code or be a file. Nothing is loaded from another site, and nothing comes from the videos. Codex builds the picture (§21).
  - Humans are small figures: scaled by age, grey-haired as elders, wearing their people's clothing hue.
  - Bubbles: parchment speech bubbles; dashed thought bubbles (Creator-only); violet ripples for whispers (Creator-only); candle flames rising for prayers.
  - Weather is drawn on the map (§6.4).
- **Accessibility.**
  - Keyboard: Space toggles pause, 1–5 select 1×/5×/20×/100×/Max, F follows the selected person, Esc closes.
  - Visible focus rings, text contrast ≥ 4.5:1, and a reduced-motion option.

---

## 14. Persistence (C-DB)

- **Storage.** Everything lives in SQLite at `/data/quiet-heavens.db` (WAL): world snapshots, the event log, memories, threads and messages, prayers, covenant rules, Ledger, Chronicle, AI call records and settings.
- **Keys.** AI keys are encrypted at rest with the volume's secret key.
- **Autosave** runs daily in game time at speeds up to 20×, every 10 game days above that, and on pause and shutdown. After a restart, worlds resume **paused**.
- **Export and import.** A world exports to `.qhworld.json.gz`, which never contains a secret or a key. Imports always create a new world.

---

## 15. Deployment and operations (04-ops)

- **Image and compose.** GitHub Actions builds and pushes `ghcr.io/atvriders/quiet-heavens:latest`, plus `:<sha>` and `:<semver>`, for amd64 and arm64. Compose has one service, one named volume and port 3060, with **no environment, no env_file and no `${}`**.
- **First run.** A setup code is printed in the container log and saved to `/data/setup-code.txt` (mode 0600). It is used once and then deleted.
  - Login uses a passphrase.
  - A forgotten passphrase is reset with `docker compose exec quiet-heavens node packages/server/dist/cli.js reset-access`.
- **Secrets.**
  - The session key is generated at first start in `/data/secret.key` (0600).
  - AI keys are entered in the browser, encrypted at rest, and never sent back to the browser, logged, exported or written to evidence.
- **Reverse proxy or tunnel:** Settings → Network (trust proxy, trusted proxy addresses, allowed origins).
- **Backups:** copy the volume, or export worlds. **Upgrades:** `docker compose pull && docker compose up -d`; migrations run at boot.
- **Health checks:** `/api/health` (liveness, no auth) and `/api/status` (details, requires a session).

---

## 16. Testing and acceptance (overview; the details are in the plans)

- **Determinism.** The sim uses only the seeded RNG streams and the tick clock. `Math.random` and `Date.now` are banned from `packages/sim` and enforced by lint. Determinism tests hash world state after N ticks across runs and after snapshot/restore.
- **Eco minds.** The Mock/template provider produces valid output for every kind, so every mechanic runs Eco.
- **Scenario tests** S1–S16 (§17) run in CI in Eco mode with scripted mind replies.
- **Multi-call tests** are required for every stateful function: needs over days, EMAs, drift, decay.
- **E2E.** Playwright (Chromium) against the built server in Eco mode.
- **CI compose smoke.** The real image is pulled from GHCR, then: first run with the setup code taken from the log, create a world, run, check health.
- **Live acceptance** is one optional, owner-approved run with a real provider (S1, S2 and S4, short) that records the cost. Without approval it is recorded as not run, and the build carries on.

---

## 17. Acceptance scenarios (each is an automated test in Eco mode with scripted replies; ★ = also run once live in P8.5, if the owner approved it)

| ID | Scenario | Passes when |
|---|---|---|
| S1 ★ | **First light.** New world, seed 1, 2 founders | Within 3 game days both drank, ate, slept and explored. They met, at least 3 shared words were coined, and no one died |
| S2 ★ | **First contact.** Creator messages one founder | A reply arrives in the thread, the Ledger holds both messages, and that founder's faith is > 0 at the next midnight with T/A/X traceable to tags |
| S3 | **Covenant.** Commandment "do not eat from the Violet Tree"; scripted violation on day 5 | One FORBID rule compiled; the violation is logged; the violator's Action component drops versus a complier's |
| S4 ★ | **Drought.** Forced drought regime (test hook) for 40 days | River level < 0.25 by day 35; riverbed sigil visible; ≥ 1 prayer in the inbox; hydration stress recorded; when the drought ends, ≥ 1 reflection mentions the rain |
| S5 | **Whisper.** Murmur on; scripted whispers to the least faithful person | Perception roll logged; perceived whispers appear as intrusive thoughts in that person's next prompt; dissolved ones never do; pressure metric > 0 |
| S6 | **First idol.** A carver makes an idol | Deity created and named; devotion recorded; map pin "first idol" with its year |
| S7 | **Generations.** 40 years, kinship founders' exception | Population ≥ 4; no parent–child bond; children have their household's words with drift; a Creator story's fidelity at generation 3 ≈ 0.7² ± 0.15 |
| S8 | **Split.** Forced tension | A new people with its own settlement across the river; forked lexicon; intelligibility falls over 3 generations (era) |
| S9 | **Messenger.** Messenger mode | Only the messenger can be addressed (others → 409); preaching produces ≥ 1 follower; the counter shows it |
| S10 | **Hidden crack.** Creator reveals an idol's hidden flaw to the messenger | The messenger breaks the idol; the fact is verified; trust jumps; `revelation.verified` logged |
| S11 | **Writing.** Holder of COUNTING with an important message | WRITING discovered; an inscription stores the exact text; a reader gets fidelity 1.0 |
| S12 | **Five hundred years.** Era of 500 years from a 6-person world | Finishes in < 120 s CPU in Eco mode; chronicle written; ≥ 2 peoples; rematerialized world steps 30 days with all invariants intact |
| S13 | **Mob.** Priest incites against the messenger | A mob forms; a respected kin intervenes; the mob disperses (scripted decisions) |
| S14 | **Awareness.** An astronomer observes clear nights | Sighting logged; scripted reflections raise the level to 3; world awareness > 0 |
| S15 | **Budget.** Cap $0.01 with a priced mock provider | Governor degrades, then stops non-REPLY AI. Sim keeps running. Spend **never** exceeds the cap; your own conversations keep working from the reserve until the cap itself is reached |
| S16 | **Restart.** Kill the server mid-run | Restart resumes from the last snapshot, paused, with no lost Creator messages |
| S17 | **Named day** (round 2). The Creator tells the messenger, by a weather fact, the day rain comes; a priest contests it | Messenger claims `rain_on` with `exactDay`; `prophecy.contested`; rain falls that day; ≥ 1 witness becomes a follower; the priest's offerings over the next 30 days fall below the 30 days before |
| S18 | **The tally** (round 2). A priest whose offerings fell, a counter, and 6 followers | `persecution.list` ordered by stake; a door marked at night; ≥ 1 recants and keeps their home; ≥ 1 stands and their dwelling burns with witnesses; followers count falls; witnesses' p_follow halves |
| S19 | **Dry crossing** (round 2). Persecuted followers, the messenger told of water under a desert rock | `lead_exodus`; the group travels by night; DIG reveals the water; a well is built; a settlement (and a new people) is founded ≥ 25 tiles from any other; nobody dies of thirst in 30 days; a skill only the stayers knew is missing |
| S20 | **Keepsake** (round 2). An inscribed stele is burned while a follower stands near | A chip relic is made; its holder retells the inscription's story 3 times with no fidelity loss; the relic passes to kin at death |
| S21 | **The haven** (round 2). The messenger and 3 followers have died | The Creator grants a haven; a new world "Haven of …" holds 4 adults with their names, traits, core memories and bonds; they converse (Eco); the Creator's message gets a reply; the original world is unchanged |
| S22 | **The moved stone** (round 3). Wonders allowed; a person who prayed for a sign and knows an old inscribed stone | The Creator moves the stone to the shore near them: `sign.moved`; they recognise it (`sign_seen`), trust +0.3, faith +10, awareness +1 if they had sighted the signature; Interventions shows 1; a Ledger entry |
| S23 | **The light that waits** (round 3). The Creator creates the Herald and sends one idea to a chief | `herald.created`; the idea is delivered at night; perceived → `accept_idea` → the chief's next plan contains the idea's action; the Murmur's next chat knows of the Herald; Interventions 2 (creation + idea) |
| S24 | **Dawn reading** (round 3). A settlement keeps a dead messenger's inscription | `recitation` each dawn; attendees' fidelity stays 1.0 across 3 generations (era); a scribe's tablet copy drifts; CHECK_COPY finds and corrects the error (`copy_error_found`) |
| S25 | **We already know** (round 3). A closed people (≥ 60% hold the old messenger's story) and a new messenger | An elder denounces (`messenger_denounced`); listeners' p_follow × 0.3; a mob forms; up to 3 rescuers pull the messenger out (`rescued`); the mob disperses `target_gone` |
| S26 | **The house that speaks** (round 3). A people reaches 60 with a two-generation chiefly house and a founder's tomb | `kingdom.founded`; the divine-right claim halves subjects' p_follow; during scarcity a small neighbour is made servants (`made_servants`); a missionary preaches to another people |
| S27 | **The spring debt** (round 3). A proud, devoted priest who perceived a fear whisper | At spring a young adult becomes a temple servant (`taken_to_serve`), unharmed and working at the temple; witnesses feel fear; the household grieves |
| S28 | **Hidden in the huts** (round 3). A messenger preaches against the king's claim | `hunt.started`; followers hide them (`hide_messenger`); households near sightings are punished (`household_punished`); the hunt ends `timeout` after 30 days or `found` (the messenger becomes a servant, not killed) |
| S29 | **World, not people** (round 3). The vow `worldNotPeople` on, wonders allowed | `heal` is refused with 409; rain is allowed; Interventions counts each change; the Ledger lists them |
| S30 | **Talk that reads like people** (round 3). The 30-day seed-1 quality world in Eco | `npm run eco:check` passes; every conversation, reply, prayer and whisper line comes from the hand-written r3 corpus; C-ECO variety and repetition are measured and reported as they are |
| S31 | **The first season** (round 4). Two founders in 24 new worlds, left alone | At least 45 of 48 are alive on day 60 and on day 120; nobody walks on the spot, builds nothing, or freezes beside a roof |
| S32 | **After the years** (round 4). A 60-year era in four worlds | At least 95 of 100 people are alive a season later, and a village lives through its first winter; every settlement has its own name; nobody starts with empty hands |
| S33 | **A crown** (round 4). Three eras of 60 years in 8 worlds | Kingdoms in at least 4 of them, each with one living king and a tomb for the founder; servants stay fed |
| S34 | **In your own words** (round 4). 1,659 varied messages teach the reader, and other messages test it | The kind of message is recognised without AI; what is unclear is called unclear; a message of 2,000 characters is read at once |
| S35 | **Nobody repeats** (round 4). The 30-day quality world in Eco | No line is cut; at most 1% is heard again within 3 days; babies and children speak lines written for them; nobody talks about what their people have not worked out |
| S36 | **Top speed** (round 4). A village after a 60-year era, at Max | The server answers within half a second all the time, and Pause lands at once |
| S37 | **Why it stopped** (round 4). A prayer, a death, a discovery | The world stops at that tick and says why, with names; every switch works by itself; the page has no pause rule of its own |
| S38 | **Words while time stands still** (round 4). A message in a paused world, also one never started | The person answers, a commandment becomes a rule, the Murmur answers, and no time passes |
| S39 | **No AI today** (round 4). An AI preset with no key, failing calls, useless answers or a spent budget | Everybody still answers, plans and prays, through the Eco engine |
| S40 | **The power went out** (round 4). The server is killed after a message was answered | It starts again, the world plays on, the message is answered once, and nothing is paid for twice |
| S41 | **A day** (round 4). 32 people, three weeks | They sleep at night and are up by day, walk more than 15 tiles a day, do several different things, do what they planned, sit by the fire in the evening, and hardly ever share a tile |
| S42 | **A true picture** (round 4). A page is open while the world runs and pauses | The `scene` message tells it only what changed, and the last state is shown at the pause |

---

## 18. Left to the builder (decide sensibly; note your choice in PROGRESS.md)

- Pixel-level UI layout inside each panel, icon drawing, animation easing and sprite details, as long as they stay inside C-THEME and the §13 layout.
- The noise implementation and the internal data structures of `packages/sim`, as long as the public API and determinism rules in C-SIM hold.
- Choosing between `uPlot` and hand-rolled SVG for charts.
- UI copy, except the fixed strings in C-STRINGS.
- How to batch WebSocket deltas, within the C-WS limits.

---

## 19. Round 2: faith under pressure (added 2026-12-18)

The inspiring series' third episode turned the messenger story toward what believing costs. Quiet Heavens adds the
same kinds of pressure as **systems**, with its own people, words and art (originality rules unchanged). Contracts:
C-CONTEST, C-PERSECUTION, C-EXODUS, C-RELICS, C-HAVEN, C-ECO-R2.

- **Naming the day.**
  - You can show your messenger the day the rain will come (a weather fact from the Forecast panel). That's information, not a wonder.
  - If they say it in public, a priest may stake their name against it. When the day comes, everyone who heard remembers who was right.
  - Followers can come in a rush, and the losing god's offerings dry up.
- **The tally.**
  - A priest whose offerings have fallen may turn on the messenger's people.
  - Someone who can count keeps the tally. Marks appear on doors at night, and holdouts lose their homes, rafts or pens to fire with the neighbours watching. The most exposed may face a mob.
  - You see every mark and every fire in the Ledger and the Chronicle, and you can't move a single person.
  - Fear spreads: people who watched are slower to follow.
- **Recant or stand.**
  - Each marked follower chooses: take it back at the temple and keep the roof, stand and lose it, or flee to the messenger.
  - Families split over it, and kin may step in front of the torches.
- **Water under the rock.**
  - Deserts hide water that only digging finds, and you can say where.
  - Under pressure, a messenger may lead the faithful out by night into country no one has lived in. They dig, build a well and start over, often as a new people.
  - Whatever only the people left behind knew is gone from them.
- **Keepsakes.**
  - A chip of a burned inscription, or a parent's tool given at parting, keeps its story whole in the hands that carry it.
  - It also makes its holder harder to break.
- **The haven.**
  - When a messenger has died, you may give them, and the followers who died with their age, a world of their own.
  - It is small and kind, with no tempter, no drought and no wolves. They live on there with their memories and each other, and you can still talk with them.
  - Nobody is brought back into the world they left.
- **Lifting a vow** stays as it was (§9.1): you may turn "No wonders" off later, and the Ledger records the broken vow.

---

## 20. Round 3: world, not people (added 2026-12-19)

The inspiring series' fourth episode moved its story two hundred years on and gave its god a new rule: change the
world, never a person. Quiet Heavens adds the same kinds of tools and pressures as systems, with its own people, words
and art (originality rules unchanged). Contracts: C-INTERVENTIONS, C-SIGNS, C-HERALD, C-CANON, C-KINGDOM, C-ECO-R3.

- **A new vow: world, not people.** You may still change the world (rain, a calm sea, a blessed harvest, a sign, the
  Herald), but nothing that reaches into a person, such as healing. An **Interventions** counter in the stats bar counts
  every change you make, and the Ledger lists each one. Messages are not interventions.
- **Signs.** Move a thing with a history (a carved stone, an idol, a keepsake) to where someone will find it. People who
  know it recognise it; someone who asked you for proof may finally believe, and a stargazer may understand more.
- **The Herald.** Make a being of light that carries exactly the words you give it, one idea a night, to one person, as
  a thought that seems their own. It adds nothing and argues with no one. The Murmur notices.
- **Old words, new messenger.** A people who keep a dead messenger's words read them aloud each dawn and check every
  copy against the stone. Such a people may believe the voice has said all it had to say, and turn on a new messenger,
  even with stones. Sometimes strangers pull the messenger out.
- **Kingdoms and their weight.** A large people with a ruling house and a founder's tomb becomes a kingdom whose king
  may claim the voice speaks through his house. Kingdoms can make a weaker people their servants in hard times, send
  preachers to others, take a young person each spring to serve a temple, and hunt a messenger, punishing the
  households that might hide them.
- **A ship far from water.** People can build a great ship on dry land. Why they would is up to them, or up to an idea
  that came in the night.
- **Eco speech, rewritten.** Every conversation line, reply, prayer and Murmur whisper is now written by hand (no
  generated text), and replies are short: an answer, and at most one more thing.

---

## 21. Round 4: people live (added 2026-12-22)

Rounds 1 to 3 built the whole game. Round 4 makes it work for somebody who plays it: people stay alive, understand you,
say things worth reading and live a day you can watch. Contracts: C-SURVIVAL, C-ERA-R4, C-KINGDOM-R4, C-RELICS-R4,
C-NLU-R4, C-ECO-R4, C-ASK, C-MURMUR-R4, C-SPEED, C-AUTOPAUSE, C-TEXT, C-TALK, C-RESTART, C-VIEW-R4, C-DAYS and C-PAGE-R4.

- **The first pair usually lives.** Founders look after themselves through their first seasons without your help,
  because new worlds begin with the vow "No wonders" and you often can't help them. The world still kills, through winter, wolves, illness and age.
- **A village is still there after a time skip.** People come out of the years with homes, names for their places,
  food, tools, and what their winters taught them. Ruling houses pass through the years too, so kingdoms can form.
- **People live a day.** They get up in the morning, go out, work until they have enough, look around, visit each other,
  sit round the fire in the evening and sleep at night. What they planned in the morning is what they do.
- **They understand you.** Your message is compared with many written examples, not with a list of patterns. When they
  don't follow, they say so.
- **They answer what you ask.** Ask for a name, an age, a family or what somebody needs, and you get a plain answer that
  is true in the world, with or without an AI.
- **They speak in whole lines** that suit their age and character, about things they know, and they don't repeat
  themselves. The Murmur has moods and moves on from old news.
- **You can talk while time stands still.** Pause, ask, and they answer. No time passes.
- **When the world stops by itself, it says why,** and you choose what may stop it.
- **It keeps running.** Top speed doesn't freeze the page, a crash doesn't break a world, and a missing AI key silences
  nobody.
- **The picture gets data of its own** (C-VIEW-R4), so it can be redrawn without touching the simulation.

---

## 22. Round 6: the great water and the Creator's wonders (added 2026-12-26)

Round 6 brings all the wonders into one book, counts what the Creator did by kind, and
adds a great water that people can hear about, prepare for and survive, on ships and in
high houses whose owners decide whom they let in. Contracts: C-SUMMIT, C-WONDERS,
C-COUNTER, C-FLOOD, C-REFUGE, C-ECO-R6.

- **One book of wonders.** The sky can be given rain, calm, a storm, a dry spell, a dark
  noon, a guiding light or a rainbow. Water can spring from dry ground, open a dry way or
  be sent back. The land can be blessed with harvest, plenty, a winter fruit tree, a herd
  or a turning away of wolves, or shaken and struck by lightning. People can be healed,
  given a child, shown what they were close to knowing, sent a dream or shielded. A
  wonder is refused cleanly when the vow forbids it, the person or place is missing, or
  it cannot happen then, and a refusal changes nothing.
- **People notice when they can see it.** Rain is felt when it falls, dark noon at noon,
  a dream after sleep. Those who see a wonder may think or speak of it, while everyone
  else remembers it; the same wonder again within a month has half the effect, and half
  again each further time. A wonder can answer a prayer or keep a promise, and what was
  seen goes into the history and the Ledger.
- **The counter.** An **Interventions** counter in the stats bar counts every wonder,
  every moved sign, the making of the Herald and each idea the Herald carries. Messages
  are not interventions. The list shows the newest acts first and, for each, whom or
  where it was for, how many saw it, prayers answered, promises kept, and the world's
  faith ten days later. Older worlds are counted once from their Ledger; an act that
  cannot be found is shown as uncounted rather than guessed. A copy keeps the count and
  then adds its own; a haven starts at zero.
- **A sign seen from the top.** The third place of the sign is the highest ground that
  can be reached on foot, on a clear day between late morning and mid-afternoon. Curious
  people climb to look; someone who has already seen it in one place looks elsewhere,
  and someone who knows how to show it can take up to three trusting adults with them,
  where each has a better chance of seeing it for themselves. Being told about it does
  not change what somebody notices.
- **The great water.** You may call it over **the shores**, **the lowlands** or
  **everything but the heights**, to begin rising in 10, 40 or 120 days. At the chosen
  morning the sea climbs steadily and stays at its height before falling again; you may
  also call it off while it still waits or send it back once it has come. Covered land
  cannot be crossed except by shallow wading; wild food there is lost, fires go out,
  fields lose their crop and buildings wear away. The water can be drunk and brings
  fishing at its edge. Dry land breaks into pieces: people choose food, water, work and
  company on their own piece. A household whose home will be covered moves together
  ahead of the water, people caught in deep water swim for land and may drown, and deer,
  goats and other animals walk uphill while herds lose some of their number. A dry way
  can open from a person to the nearest larger piece of dry land. No trek, new village
  or merging of villages happens while the water stands. Fast-forward is refused while a
  flood runs, and the world can stop by itself when the water begins to rise and when it
  has gone. Afterwards the covered land flowers again for two months, fields sown there
  within a year give a quarter more, and survivors tell a story of what happened.
- **Who is lost.** From the moment the water rises, deaths by drowning, hunger, thirst or
  cold are counted as lost; death by old age is not. What the water or a quake destroys
  is marked apart from what burned, so the page no longer calls it burned.
- **Who knows, and what they do.** From six years old, people can learn that the water
  is coming from your message (including one heard up to 120 days before), a dream, an
  idea they accept, word from somebody they trust, or the sight of covered land. Knowing
  it better replaces knowing it less. Those who are sure enough decide whether to build
  a ship, build a high house on high ground, carry food up, or stay, according to what is
  possible, how many days remain and what the village already knows. Only so many are
  asked to decide each day; the rest make the same choice by chance.
- **Ships and high houses.** A village builds one ship and one high house at a time.
  The great ship needs 200 wood and 40 reeds; the high house needs 120 wood and 40 stone.
  Without the right knowledge the work takes twice as long, and the builders learn
  carving and rafting, or hut-building, when it is finished. Those who chose the work
  give it at least half their waking hours; then they bring food until ten units lie
  there for every person, in the ship or house or in piles on high ground. An ordinary
  ship is not a refuge.
- **The door.** Whoever did most of the work owns the finished refuge and decides who
  is let in: everyone, their own people, people of the same belief, or those who helped.
  A message asking them to open it can change their mind, especially toward everyone.
  Children under twelve and the owner's family always come in, and helpers and family
  have their places kept until two hours before the water arrives. A ship holds thirty
  and a high house forty. Guests are entered once, and anyone kept out is turned away
  once, remembers it, and loses trust and affection for the owner before heading to high
  ground.
- **Aboard and inside.** On a ship, people eat from its store, drink, fish, talk, tell
  stories, pray and sleep dry and warm. The ship floats with the water, drifts on the
  wind over covered land only, and lands when the water leaves its tile; a day later all
  go ashore. A high house is home to its guests until the water is gone: they sleep and
  eat there, and come and go for food and water.
- **The Murmur and promises.** A heard whisper can shake someone's certainty that the
  water is coming. A promise that the water will never come again is broken by the next
  great water, and everyone who held it trusts the voice less. The Murmur works on those
  who know with fear, grievance and promises of tangible help.
- **What the player sees.** Before calling the water you can see how far it would climb
  and how many people know it might come. While it runs you see its phase, edge, fish,
  paths and how the living are divided between ship, high house, high ground and home,
  with the lost counted beside them. A person's page shows what they know and chose, a
  refuge shows its door rule and store, and the Ledger, history and page feed carry the
  calling, the coming, the doors, the landing and the end.
- **A measured result.** In ten grown worlds played with Eco minds, telling people about
  the water raised the share who live through it from 69.5 to 96.6 out of 100 on
  average, and no told world did worse than its untold twin. In a year with a wonder
  every ten days, the measured average of every need was equal or better, faith moved,
  and no kind of sentence took more than a tenth of all thoughts (`evidence/P14.18/notes.md`).


---

## 23. Round 7: people who answer (added 2026-12-30)

Round 7 gives people reasons among themselves and with the voice. They quarrel over
something real and make up, notice when an announcement comes true, build a temple or
a ship because the voice asked, strike a deal and keep or break it, ask the voice what
to do, and pass the news from mouth to mouth. Contracts: C-MATTERS, C-TALKFACTS,
C-DIARY, C-ERRAND, C-ATTITUDE, C-TELL, C-TALK-PAGE, C-LIKING, C-GROUNDWORK, C-LINES,
C-QUARREL, C-FORETOLD, C-WORKS, C-DEAL, C-ADVICE, C-GOSSIP.

- **They answer what you ask.** A question is read as a matter and a side of it, such
  as what somebody did yesterday, how they feel, what the voice has done for them, or
  whether they trust themselves. The answer comes from what is true in the world, and
  "I do not know" or "not yet" is a real answer. A short "Why?", "Who?" or "And then?"
  asks about the same thing from another side, and a nod changes nothing.
- **They remember days and keep count.** Each person remembers the last seven days,
  what they did, with whom, where, what they brought home and why, along with the
  strongest moments of their life, the village news and what the voice has told them.
  All answers are drawn from those facts.
- **They do what you ask, and tell you how it went.** A request becomes an errand.
  They fetch what it needs first, go, and come back to say what they brought, what
  went wrong or why it could not be done. People only promise what they can do.
- **What the voice says and does decides how they stand to it.** Kind words, cruelty,
  answered prayers, kept or broken promises, wonders seen and announcements that came
  true all count. Flattery alone wins nobody.
- **They fall out and make up.** A quarrel needs a reason: food carried past somebody
  who is hungry, jealousy or a rival in love, one person working while another does
  not, or disagreement about the voice. The two argue, stay cool to each other while
  the quarrel is open, and may make up the next morning. Some quarrels end without
  words and leave rivals.
- **They notice what the voice announces.** A prediction about rain, a storm, a birth,
  a death, the water or the herds is remembered and judged by what the world does.
  People gain trust when it comes true and lose trust when it does not, and they come
  to tell the voice what became of it.
- **A temple for the voice.** The voice can ask for a temple, a shrine, a ship or a
  raft. One agreeable person begins it; others help when it is within reach; the
  building belongs to the voice and the one who agreed gains faith. A village can only
  build what it knows how to build.
- **Deals.** A person and the voice can agree that one does a task and the other sends
  a wonder. Either side may go first. They keep their part, wait, complain when the
  other is late, and remember a kept or a broken word.
- **Advice.** When somebody really is unsure about a quarrel, a gift, a courtship, a
  child's teaching, a roof, food, rest or the sea, they may ask the voice what to do.
  "Yes" sends them off to do it; "no" is respected.
- **News by word of mouth.** People who stand near a quarrel, a fight, a make-up or a
  new partnership remember having seen it. In conversation one may tell another the
  freshest heavy news, and the listener reacts according to what it is and whom they
  like; then the listener knows it too. News dies out when nobody passes it on.
- **What the player sees.** A conversation shows what is still open between the
  voice and that person and offers questions that are known to be understood. People's
  pages, the history and the feed carry quarrels, reconciliations, temples, deals,
  advice and announcements.
- **A measured result.** In ten grown worlds played over 200 days
  (`evidence/P15.9/notes.md`, `balance-200.txt`, `worlds-200.txt`) the rules
  held: 3.6 quarrels per 100 grown people in 10 days, 462 of 523 made up
  within 20 days, 0.00 fights, 2.3 more rivals per 100, 99 % of friendships
  and 101.3 % of people against the start. In the active ten worlds every
  grown world carried 400 announcements; people came to say whether they came
  true (80 came / 300 did not in S6-60; 120 / 259 in M3-60), they kept 59 of
  120 deals in S6-60 (66–80 kept of 113–147 in the grown worlds), news reached
  at most 36 people a day, and no sentence stood in more than 1.52 % of
  answers (limit 2 %).
