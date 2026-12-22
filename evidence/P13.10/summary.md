# P13.10: text is never cut inside a word

Written by Claude as `10-text.patch`, applied and checked by `apply.mjs` in 2.6 minutes: 21 files, 747 tests passed.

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
| server-1 | passed | 105 passed (105) |
| server-2 | passed | 103 passed (103) |
| eco-check | passed |  |

Claude's run, on 22 December 2026, in a copy of this repository. `codex/round4.mjs` put the same patch in here and compared every
file with that copy (fingerprint `4e504bc225b30155`). The full check on a fresh clone is in `evidence/GATE-P13/summary.md`.
