# Quiet Heavens: the whole run on one page

> **Run to completion. Never stop** (START_HERE RULE 0).
> - Work down this page from the top. Every line is a step: when one is done, start the next immediately.
> - Gates, phase reports and pushes are steps too. None of them is a place to stop, report in chat, or wait.
> - The run ends only at the last line, when `FINAL_REPORT.md` is written.

**How each line is done**
- **A task:** the standard task loop (START_HERE §3.2). It has a row in `PROGRESS.md`.
- **A phase gate:** the standard gate procedure (START_HERE §3.4) plus the checks in that plan's gate section. Then the next phase starts at once.
- **Blocked?** Follow START_HERE §3.5: record it, keep going, and retry in the blocker sweep near the end.
- **Owner actions and paid steps never wait.** Record them and continue (START_HERE §3.5 and §1 rule 9).
- **Pushes:** at every gate that passes fully, as fix-forward commits when CI is red, and the release tag (START_HERE §4).

## Before P0.1
1. Read the whole kit, in the START_HERE §0 order.
2. Fill in the PROGRESS.md "Baseline".

## P0 Foundation (`P0-foundation.md`)
Delivers repo, CI, the multi-arch image, first-run setup, the no-`.env` guards.

1. P0.1 Workspace and tooling
1. P0.2 Contracts package
1. P0.3 Server core (config, database, secret key, build info, health)
1. P0.4 First run, auth, sessions, settings API, CLI
1. P0.5 Client shell (theme, setup wizard, login, worlds placeholder, settings)
1. P0.6 Docker, compose, guards and secret sweep
1. P0.7 CI workflow, smoke script and local production rehearsal
1. **Phase 0 gate:** the fresh-clone gate table, squash `P0: foundation`, the **first push** (create the public repo with your own token, or queue it as an owner action), `PHASE_REPORT_P0.md`. Check CI between P1 tasks. Then start P1.1.

## P1 World (`P1-world.md`)
Delivers island, seasons, weather tables, rivers, ecology, animals, the map.

1. P1.1 Sim core (state, events, snapshot, hash)
1. P1.2 World generation
1. P1.3 Weather and climate
1. P1.4 Ecology and animals
1. P1.5 World runner, world API and WebSocket
1. P1.6 Client world view
1. **Phase 1 gate:** smoke (`setup`, `worlds`), bench ≥ 2,400 ticks/s, squash `P1: world`, push, `PHASE_REPORT_P1.md`. Then start P2.1.

## P2 Bodies (`P2-bodies.md`)
Delivers humans who eat, drink, sleep, build, bond, have children and die; habits.

1. P2.1 Human model and creation
1. P2.2 Needs, mood, illness and death
1. P2.3 Pathfinding and movement
1. P2.4 Actions, items and inventory
1. P2.5 Utility AI (Layer 1)
1. P2.6 Life cycle
1. P2.7 Social basics (Eco)
1. P2.8 Discoveries, skills and teaching
1. P2.9 Client (humans, inspector, creation, notifications)
1. P2.10 Habits (Layer-1 social and cultural triggers)
1. **Phase 2 gate:** smoke (up to `humans`), Eco 40-year soak, squash `P2: bodies`, push, `PHASE_REPORT_P2.md`. Then start P3.1.

## P3 Minds (`P3-minds.md`)
Delivers AI presets (Rich, Balanced, DeepSeek, Trio, Custom), the Eco engine, speech, memory, language, budget.

1. P3.1 Provider adapters, JSON schema and validation
1. P3.2 Queue, budget governor and cost ledger
1. P3.3 Memory store and retrieval
1. P3.4 Prompt rendering
1. P3.5 Cognition orchestration (sim side and server wiring)
1. P3.6 Language (phonology, coining, rendering, drift)
1. P3.7 Client (bubbles, AI status, AI settings)
1. P3.8 Eco engine core and everyday minds
1. **Phase 3 gate:** smoke (up to `minds`), S1, S15, the optional live check only if already approved, squash `P3: minds`, push, `PHASE_REPORT_P3.md`. Then start P4.1.

## P4 The Creator (`P4-creator.md`)
Delivers your Voice, prayers, the covenant, faith, signature, hidden facts, vows, Eco replies.

1. P4.1 Threads, delivery and REPLY round-trip
1. P4.2 Prayers and the inbox
1. P4.3 Covenant (compile and comply)
1. P4.4 The faith metric
1. P4.5 Signature and awareness
1. P4.6 Hidden facts and revelation
1. P4.7 Vows, miracles, address mode, creation window and the Ledger
1. P4.8 Client (Voice, Prayers, Covenant, Ledger, Charts, beliefs)
1. P4.9 Eco replies to the Creator, and prayers
1. **Phase 4 gate:** smoke (up to `creator`), S2, S3, S14, S10 (part), squash `P4: creator`, push, `PHASE_REPORT_P4.md`. Then start P5.1.

## P5 Culture (`P5-culture.md`)
Delivers farming, stories that decay, religion and idols, roles, peoples and splits, mobs, writing.

1. P5.1 Building, farming and herding (full)
1. P5.2 Oral tradition
1. P5.3 Religion
1. P5.4 Roles and influence
1. P5.5 Peoples, tension and splits
1. P5.6 Mobs
1. P5.7 Writing and inscriptions
1. P5.8 Client (culture)
1. P5.9 Eco culture voice (stories, gods, prophecy, mobs, writing)
1. **Phase 5 gate:** smoke (up to `culture`), S6, S7, S8, S10, S11, S13, squash `P5: culture`, push, `PHASE_REPORT_P5.md`. Then start P6.1.

## P6 The Murmur (`P6-murmur.md`)
Delivers the tempter that can only whisper.

1. P6.1 State, wake, budget, perception and injection
1. P6.2 Planning, the public digest and outcome tracking
1. P6.3 Proxy prophecy
1. P6.4 Murmur chat and client
1. P6.5 Eco Murmur
1. **Phase 6 gate:** smoke (up to `murmur`), S5, squash `P6: murmur`, push, `PHASE_REPORT_P6.md`. Then start P7.1.

## P7 Ages (`P7-ages.md`)
Delivers one messenger per age, followers, centuries of fast-forward, the chronicle, export, restart safety.

1. P7.1 Messenger mode and ages
1. P7.2 Era model
1. P7.3 Chronicle
1. P7.4 Rematerialization
1. P7.5 Export and import
1. P7.6 Restart safety and the performance soak
1. P7.7 Client (messenger, fast-forward, chronicle)
1. P7.8 Eco chronicle and biographies
1. **Phase 7 gate:** smoke (all features), S9, S12, S16, the soak report, all 22 habits, squash `P7: ages`, push, `PHASE_REPORT_P7.md`. Then start P8.1.

## P8 Release (`P8-release.md`)
Delivers security, accessibility, performance, docs, the optional live check, the Eco quality gate, v1.0.0.

1. P8.1 Security hardening
1. P8.2 Accessibility and UX polish
1. P8.3 Performance
1. P8.4 Documentation
1. P8.5 Live acceptance (optional, paid)
1. P8.6 Eco quality gate ("feels equal")
1. **Blocker sweep** (START_HERE §3.6): up to 3 fresh, evidenced attempts for every `blocked` row. Then go on, whatever the outcome.
1. P8.7 Release v1.0.0 (includes the Phase 8 gate): the fresh-clone gate, squash `P8: release 1.0.0`; if the gate passed fully, push, wait for green CI, and tag `v1.0.0` (a red tag is fixed forward with `v1.0.1`, never moved).
1. **`FINAL_REPORT.md`** (START_HERE §5 and §6). **This is the only end of the run.**

## Totals
- **69 tasks** (P0 7 · P1 6 · P2 10 · P3 8 · P4 9 · P5 9 · P6 5 · P7 8 · P8 7), 9 phase gates, 1 blocker sweep and 1 final report.
- PROGRESS.md has one row for each of them.
