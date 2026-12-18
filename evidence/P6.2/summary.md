# P6.2 Murmur planning — evidence

- `red.log` — `plan.test.ts`, `templates/murmur.test.ts` and the extended server murmur test against `30fd4ab`: fail (missing modules / no plan request).
- `green.log` — full `npm test`: 409 tests / 73 files; lint, typecheck clean.
- `mutation.log` — 8/8 caught: digest leaks private thoughts, 6-day forecast, 2-day cadence, outcome one day early, Eco plan ignores knowsCreator, Eco plan ignores the 15 cap (after removing a redundant duplicate guard), scheduler no interleave, whispersAvailable ignores the 3 days.

Tests:
- **Digest privacy (sim + rendered prompt via MockProvider):** REFLECT token in lifeSummary, Creator thread token (delivered message/story), thought token in recentMoments never appear in the MURMUR_PLAN payload or the rendered prompt; the public utterance "The river is high today." does; the prompt carries exactly 7 forecast days.
- **Forecast:** 7 lines today … day +6.
- **Cadence:** over 12 game days awake → 4 MURMUR_PLAN requests at ticks 6, 438, 870, 1302 (3-day spacing, priority 4, whispersAvailable 3).
- **15 whispers:** whispersPerDay 5 → whispersAvailable 15; a 15-whisper plan places 5 on day 0 and the rest across days 1–2; all 15 placed in 3 distinct days, queue empty.
- **Outcomes:** whisper placed day 10 → faithAfter10d null on day 19, filled on day 20 equal to the target's faith at day 20 (and whisperHistoryFor shows the outcome).
- **Eco plan:** targets lowest-faith knower (Cedar, not unbeliever Rowan with lower faith), 9 whispers from the template bank across 7 tactics, deterministic per seed, capped at 15, empty with no knowers; schema-valid.
