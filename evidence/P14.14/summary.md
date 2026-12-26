# P14.14: Aboard and inside

People live aboard a floating ship and in the high house on its store, fish and water; the ship drifts only over flooded land and lands, the guests go out for food and come home to sleep, and a saved world opens with everyone still aboard

Written by `round6/task.mjs` after everything held.

- 1130 tests passed in all suites; types, lint and sweep are clean; no locked file was changed.
- Without the new code these fail (1):
  - sim/src/flood/aboard.test.ts
- Tests from before this round that were changed: none.

## Played (67 of 67 checks)

- ok [S6-60] a ship floats, drifts over covered land only, lands, and everybody goes ashore: 30 aboard, 8 different places (0 ticks on dry land), landed 1 times 6 tiles from home, 0 still aboard two days later
- ok [M6-60] a ship floats, drifts over covered land only, lands, and everybody goes ashore: 30 aboard, 34 different places (0 ticks on dry land), landed 1 times 8 tiles from home, 0 still aboard two days later
- ok [S2-120] those aboard live, and the store feeds them: 30 of 30 aboard are alive at the end
- ok [S8-60] saved with people aboard and opened again, they are still aboard: 30 aboard, 30 after opening
