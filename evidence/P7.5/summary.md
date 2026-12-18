# P7.5 Export and import — evidence

- `red.log` — the new export test file against `0c3b1a9`: module `./export.js`
  missing, 1 file failed / no tests.
- `green.log` — lint, typecheck, sweep, full `npm test`: 473 tests / 88 files,
  all exit 0.
- `mutation-*.log` — 12/12 killed: export drops memories, export leaks the
  settings table, import reuses the old world id, import mutates restored state
  (state hash differs), import skips chronicle rows, import swallows bad-row
  errors (partial rows survive), version check disabled, bad snapshot falls
  back to a fresh world, origin guard removed from import, content-disposition
  removed, export uncompressed, import ignores the snapshot and creates a fresh
  world.
- `wired.log` — modules, format, route wiring, CLI, test-runner hardening.

Tests (4 server tests):
- **Round trip:** world with a human, stepped events, a memory, a thread with a
  posted message, and rows in inputs/prayers/covenant_rules/ledger/chronicle/
  stats. GET export → 200, application/gzip,
  `attachment; filename="Export_isle.qhworld.json.gz"`; decompressed file has
  format qhworld, version 1, the original world id, snapshot tick = current
  tick, and > 0 rows in every exported table. POST import → 201 with a NEW world
  id and the same name; the imported runner exists; `stateHash(imported) ===
  stateHash(original)`; every exported table's row count is equal (memories
  > 0); only the latest snapshot travels (1 row); the original world is
  untouched and both worlds are listed.
- **No secrets:** planted a DeepSeek API key via SettingsStore.setKey, read the
  `scrypt$` auth record, the raw session cookie value and its stored sha256
  session id, and secret.key bytes. The decompressed export contains none of
  them (raw bytes, utf8, base64 or hex), has exactly the 15 world-file top-level
  keys (no settings/secrets/sessions), and no `"settings"`/`"secrets"`/
  `"sessions"` strings.
- **Corrupt import:** 10 corrupt bodies (not gzip, not JSON, wrong format,
  wrong version, bad snapshot JSON, unsupported snapshot schema, missing
  events, events not an array, event row missing columns, duplicate primary
  key mid-insert) each → 400 `bad_world_file`; total row counts for worlds,
  snapshots and every world table are unchanged afterwards (transaction, no
  partial rows); a good file still imports after all the failures.
- **Guards:** GET export without session 401; POST import without session 401;
  unknown world export 404; import with a bad Origin 403 `bad_origin`; a JSON
  body on import 400 `bad_world_file`.

Test-runner note: the P7.4 S12 30-day sweep was split into three ten-day tests
(same daily sweep, same assertions) and root vitest.config caps workers at
max(2, min(8, availableParallelism() - 2)) after a worker's onTaskUpdate RPC
timed out under 36-way parallelism (all tests passed but the run exited 1).
Two consecutive full runs with the cap exited 0 in ~92 s.
