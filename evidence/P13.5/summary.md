# P13.5: whole lines, right for each age, not repeated

Written by Claude as `05-speech.patch`, applied and checked by `apply.mjs` in 3.3 minutes: 25 files, 709 tests passed.

| Check | Result | Tests |
|---|---|---|
| sim-1 | passed | 77 passed (77) |
| sim-2 | passed | 87 passed (87) |
| sim-3 | passed | 69 passed (69) |
| sim-4 | passed | 80 passed (80) |
| qhmind | passed | 136 passed (136) |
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
| server-1 | passed, with a second run | 1 failed, 100 passed (101) |
| server-2 | passed, with a second run | 1 failed, 90 passed (91) |
| eco-check | passed |  |

Failed beside the other checks and passed in a second run by itself:

- server-1: websocket hub > sends hello with the map, then at most 16 deltas in 3 s at max speed
- server-2: S21 The haven > the dead faithful wake in a haven and answer the Creator

Claude's run, on 22 December 2026, in a copy of this repository. `codex/round4.mjs` put the same patch in here and compared every
file with that copy (fingerprint `9806c0e3ad221230`). The full check on a fresh clone is in `evidence/GATE-P13/summary.md`.
