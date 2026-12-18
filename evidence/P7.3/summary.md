# P7.3 Chronicle — evidence

- `red.log` — the three new test files against `d59499b`: 3 files failed (missing modules).
- `green.log` — P7.3 files: 8/8; full `npm test` 459 tests / 85 files; lint, typecheck, sweep clean.
- `mutation-*.log` — 14/14 killed: season frequency, season window start, priority 5→3, chunk years 100→200, one-people-only chronicles, floor chunk count, drain filter removed, apply CHRONICLE case removed, frame {text} dropped, event cap removed, Eco engine case removed, route order ASC, route before <=, chronicle row persistence disabled.
- `wired.log` — modules, state, apply, Eco engine, server persistence/route, registrations.

Tests (5 mind + 2 sim + 1 server):
- **Template:** title "Years 3–10"; 9 events → 9 sentences (each ≤1200 chars); every sentence is a frame filled with an event of the list (`sentenceFromEvents`), every event appears verbatim, a sentence built from an outside event is not traceable; deterministic; frames never repeat back to back and the two drought events use different frames; quiet entry for no events; 15 events capped at 9.
- **Eco engine:** CHRONICLE request → SCHEMAS.CHRONICLE valid {title, text}, traceable sentences.
- **Live:** 6 founders, one full year at normal sim: 4 CHRONICLE requests with 30-day windows ([0,4283],[4284,8603],[8604,12923],[12924,17243]), tier smart, priority 5, expiresTick null, subjects [], scope world, fromYear/toYear 1, events only from the public record; second year adds 4 more (windows 17244..30204); applying the first four adds 4 chronicle entries (ids 1–4, title Years 1–1, source template) + 4 chronicle.written events; snapshot keeps them.
- **Era:** split at start (2 peoples), `runEra(300)` returns 7 CHRONICLE requests: 6 people (ids 1 & 2 × Years 1–100, 101–200, 201–300) + 1 world (Years 1–300), all tier smart/priority 5/no expiry; chunk ticks align to era years; payload events all drawn from the era event list with matching years; requests are not in the drain queue; applying all seven adds 6 people + 1 world entries (world title Years 1–300).
- **Server:** applying 5 chronicle entries (4 live world + 1 people llm) persists 5 chronicle rows; GET /api/worlds/:id/chronicle returns newest first with title/text/source/scope/fromYear/toYear; limit=2 → [5,4]; before=4 → [3,2]; before=2 → [1]; before=1 → []; 401 without session; 404 on unknown world.
- **Flake fix:** murmurChat WS test now waits for the WS `hello` before posting (was a fixed 200 ms sleep that lost the typing signal under full-suite load).
