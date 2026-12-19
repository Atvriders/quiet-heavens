# P11.1 — Locked files in (red)

- Copied 20 files under `~/quiet-heavens-handoff/round3/locked/` byte-for-byte into the repo at the same relative paths:
  - `packages/mind/eco/corpus/r3-01-openers-pairs.yaml` … `r3-15-events-e4.yaml` (15 files);
  - `scripts/eco/check-lines.mjs`, `scripts/eco/check-lines.test.ts`, `scripts/eco/no-generators.test.ts`,
    `scripts/eco/locked-corpus.test.ts`, `scripts/eco/locked-corpus.json`.
- `cmp` verified all 20 files: 20 CMP OK, 0 CMP FAIL (`cmp.log`, not tracked because `*.log` is ignored).
- Red run on unchanged v1.1.0 code (commit a23e28f):
  `npx vitest run scripts/eco/check-lines.test.ts scripts/eco/no-generators.test.ts scripts/eco/locked-corpus.test.ts`
  → 2 files failed / 1 passed; 3 tests failed / 11 passed (14).
  - `check-lines.test.ts > the shipped corpus > passes every corpus rule`: `expect(violations.slice(0, 10)).toEqual([])`
    failed — C9 on old generated fragments in rewritten kinds (plus C6/C7/C8).
  - `no-generators.test.ts > no corpus generator scripts exist`: `expect(found).toEqual([])` failed — 9 generator scripts present.
  - `no-generators.test.ts > no source file writes into packages/mind/eco/corpus`: `expect(writers.map(...)).toEqual([])`
    failed — 7 writer scripts present.
  - `locked-corpus.test.ts`: 2/2 passed (15 r3 files match `locked-corpus.json` SHA-256).
  - Built corpus loader baseline: fixed `FILES` list loads 4,986 old fragments, 0 r3 fragments (`loader-red.log`).

Logs: `evidence/P11.1/{cmp,red,loader-red}.log` (ignored by git due to `*.log`; kept on disk).
