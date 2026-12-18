# P7.6 Restart safety and the performance soak — evidence

- `red.log` — new test files against `1425ab6`: modules `../src/world/durability.js` missing (2 files failed).
- `green.log` — lint, typecheck, sweep, full `npm test`: 480 tests / 90 files, all exit 0.
- `mutation-*.log` — 10/10 killed: ephemeral event pruning off, human stats
  pruning off, mind_log pruning off, prayer pruning off, replay disabled,
  mind_log reuse disabled, tick accumulator removed (1x never advances),
  restored-day snapshot cadence broken, memory cap off, memory.write/prayer
  event rows duplicated.
- `soak.log` — `node scripts/dev/soak.mjs --server --seed 1 --founders 30 --days 3`.
- `wired.log` — modules, replay, retention, pacing/snapshot fixes, memory cap,
  soak script, tests.

## Bugs found and fixed while proving S16
1. **1x never advanced.** pump() floored elapsed × 2.4 each 100 ms tick to 0 and
   discarded the fraction, so speed 1 never ticked. Fixed with a tickAcc carry.
2. **Auto-snapshot on every pump tick.** lastSnapshotDay was never updated, so
   at ≤20× every pump snapshotted; and a restored runner re-snapshotted its own
   crash boundary at the same tick (destroying the undelivered-message replay
   condition). Fixed: initialise from the restored tick, update on snapshot.
3. **C-MEMORY 300 cap was dead code.** countNonCore/compressCandidates/
   replaceWithSummary existed but nothing called them; added compression in
   SqliteMemoryStore.add (50 oldest non-core importance ≤ 4 → one summary).
4. **C-DB retention was unimplemented.** Added pruneRetention (events 5y, human
   stats 2y, mind_log 60d, prayers 2y) on day.started; memory.write and prayer
   rows are no longer duplicated into events.
