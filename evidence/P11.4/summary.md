# P11.4 — Voice tic rule

- **Tic (C-ECO-R3 §6):** `voice.ts` now lowercases the old first word after a tic unless it is "I" (and contractions) or a name (a slot-filled name, matched exactly so a leading "the" in "the White Stone" is lowercased). `VoiceOptions.names` carries the line's slot values from `renderFragment`.
- **Exclamation (C-ECO-R3 §6a):** the sociable "!" applies only when `allowExclaim` is true; `renderFragment` passes true only for `opener`/`closer` parts or fragments tagged `joy`/`hope`. Musing/doubtful/sad full stops stay ".".
- **Slot values (C-ECO-R3 §6b):** `{achievement}` is lowercased when filled (and in the recorded provenance slots), so "learned FARMING" reads "learned farming"; `{discovery}` was already lowercased in `extractFeatures`.
- **Tests (red first, then green — 13 passed / 3 files):**
  - `voice.test.ts › after a tic the old first word is lowercased unless it is I or a name` — direct cases for all seven tics (Keep→keep, The→the, I preserved, Dune with names preserved) + 1,000 voiced corpus lines with a tic forced, 0 H8 violations.
  - `voice.test.ts › "!" only on openers, closers and joy/hope lines (C-ECO-R3 §6a)` — direct allowExclaim gate + engine run over 200 sociable scenes: every "."→"!" line is an opener/closer or joy/hope fragment (exclaims > 0).
  - `features.test.ts › achievement and discovery slot values are lowercase` — view discovery "farming"; `fillWhisperSlots` renders "learned farming" and never "FARMING".
  - `murmur.test.ts` P6.5 credit assertion updated from "learned FARMING" to "learned farming" (the old expectation encoded the pre-round-3 rule).
- **Green suite:** full `npm test` 607 passed / 123 files; lint, typecheck, sweep (662 tracked, 0 violations) clean.
- Logs: `red.log`, `green.log`, `full-test.log`, `lint.log`, `typecheck.log`, `sweep.log`.
