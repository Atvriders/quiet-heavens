# P6.1 Murmur core — evidence

- `red.log` — new `packages/sim/src/murmur/murmur.test.ts` + `packages/server/src/ai/murmur.test.ts` against the pre-P6.1 tree (`13ffdd1`): fail (missing murmur modules / null wake).
- `green.log` — full `npm test`: 398 tests / 71 files; lint, typecheck, sweep clean.
- `mutation.log` — 9/9 caught: disabled Murmur wakes, wake day a year late, half anxiety weight, perception draws twice, importance 5, whisper injected twice, budget off by one, pressure counts dissolved, intrusive not attached to request.

Tests (8 sim + 1 server):
- **Wake:** disabled never wakes (not on message, not at Year 2 Day 1); enabled wakes on the tick of the first creator.message (one `murmur.awake`); with silence wakes at Year 2 Day 1 (day index 120) via Sim.daily and emits `murmur.awake`.
- **S5:** formula pinned to 0.59/0.74 including satiety<30 and kin death ≤10 days; one `murmur` stream draw per whisper; `whisper` events logged with perceived; perceived → intrusive memory.write importance 6 → payload.intrusive on the next request once → delivered; dissolved never reaches payload or memory; scripted MURMUR_PLAN whispers go to the least-faithful founder; pressure > 0 after faith falls.
- **Pressure distinguishing:** two identical runs differing only in perception give 2.0 vs 0.
- **Budget:** 4 planned with whispersPerDay 3 → 3 placed day 0, 1 carried and placed day 1 (whispersToday 3 → 1); missing targets dropped; never places while asleep.
- **Prompt (MockProvider):** perceived whisper appears as `A thought rises in you: "…"` in the recorded PLAN prompt; no prompt names the Murmur; dissolved text appears in no recorded prompt.
