# P7.8 Eco chronicle and biographies — evidence

- `red.log` — new test file against `d9ef398`: `./chronicle.js` missing (1 file failed).
- `validate.log` — `node scripts/eco/validate.mjs` (full phase): 3038 fragments,
  chronicleFrames 168, chronicleConnectives 68, chronicle 236, biography 102;
  corpus ok.
- `green.log` — lint, typecheck, sweep, full `npm test`: 485 tests / 91 files,
  all exit 0.
- `mutation-*.log` — 5/5 killed: frames repeat instead of varying, connectives
  removed, role clause dropped, lineage clause dropped, version ignored.
- `wired.log` — corpus files, composer, validator, engine routing, tests.
