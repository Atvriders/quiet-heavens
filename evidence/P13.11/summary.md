# P13.11: a crash does not break a world

Written by Claude as `11-restart.patch`, applied and checked by `apply.mjs` in 2.4 minutes: 5 files, 751 tests passed.

| Check | Result | Tests |
|---|---|---|
| sim-1 | passed | 82 passed (82) |
| sim-2 | passed | 88 passed (88) |
| sim-3 | passed | 78 passed (78) |
| sim-4 | passed | 74 passed (74) |
| qhmind | passed | 149 passed (149) |
| qhcontracts | passed | 32 passed (32) |
| qhclient | passed | 10 passed (10) |
| scripts | passed | 26 passed (26) |
| types-contracts | passed |  |
| types-sim | passed |  |
| types-mind | passed |  |
| types-server | passed |  |
| types-client | passed |  |
| lint | passed |  |
| sweep | passed |  |
| server-1 | passed | 106 passed (106) |
| server-2 | passed | 106 passed (106) |
| eco-check | passed |  |

Claude's run, on 22 December 2026, in a copy of this repository. `codex/round4.mjs` put the same patch in here and compared every
file with that copy (fingerprint `8603d9867c7d6ce0`). The full check on a fresh clone is in `evidence/GATE-P13/summary.md`.
