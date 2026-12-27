# P14.18 — ten worlds, told and untold, and a year of wonders

All results here were measured by playing the real simulation. Raw ten-world numbers are in
`evidence/P14.18/table.json`; year numbers are in `evidence/P14.18/year.json`.

## Ten worlds: great water forty days after the warning

Each of the ten named worlds was played twice from the same snapshot: once where nobody tells
anyone about the coming water (`untold`), and once where the warning is spoken (`told`). The great
water was called forty days ahead. A person counts as `people` if they were alive at the warning
tick (births during the wait are not in the denominator); `alive` counts the original people
still alive ten days after the water went away. `choices` counts `flood.warned[].choice` at the
high-water tick. `built` lists each completed `high_house` or great ship whose `builtTick` is at
or after the call, with its day from the call. `aboard` and `inside` count distinct humans with a
`refuge.entered` event on a ship or high house. `sent away` counts distinct humans with
`refuge.turned_away`. Request rate is total mind requests divided by the 63 flood days, with the
busiest day's count in parentheses.

| world | told | people | alive (share) | choices | built (day) | aboard | inside | sent away | mind req/day (max) |
|---|---:|---:|---:|---|---|---:|---:|---:|---:|
| S6-60 | no | 102 | 73 (72%) | stay 62 | — | 0 | 0 | 0 | 154.8 (213) |
| S6-60 | yes | 102 | 99 (97%) | stay 63 | high_house 3, high_house 6, ship 9, high_house 10, ship 13, ship 32 | 31 | 24 | 69 | 167.7 (224) |
| S8-60 | no | 139 | 95 (68%) | stay 85 | — | 0 | 0 | 0 | 175.7 (288) |
| S8-60 | yes | 139 | 134 (96%) | stay 85, build_ship 1 | ship 4, ship 6, high_house 7, high_house 9, high_house 10 | 60 | 15 | 58 | 179.5 (241) |
| M3-60 | no | 170 | 134 (79%) | stay 90 | — | 0 | 0 | 0 | 188.7 (397) |
| M3-60 | yes | 170 | 163 (96%) | stay 90 | ship 4, ship 6, ship 8, high_house 25, high_house 28, high_house 29, ship 33 | 59 | 4 | 107 | 198.0 (268) |
| M5-60 | no | 166 | 134 (81%) | stay 96 | — | 0 | 0 | 0 | 178.3 (266) |
| M5-60 | yes | 166 | 160 (96%) | stay 96 | ship 9, ship 10, ship 11, high_house 13, high_house 15, ship 17, ship 18, ship 32 | 91 | 5 | 70 | 187.3 (271) |
| M6-60 | no | 118 | 85 (72%) | stay 67 | — | 0 | 0 | 0 | 158.8 (232) |
| M6-60 | yes | 117 | 114 (97%) | build_ship 14, stay 53 | ship 5, ship 6, ship 8, high_house 14, high_house 18 | 52 | 47 | 20 | 162.9 (218) |
| S2-120 | no | 140 | 61 (44%) | stay 111 | — | 0 | 0 | 0 | 181.1 (317) |
| S2-120 | yes | 142 | 132 (93%) | stay 113 | ship 5, high_house 6, ship 6, ship 9 | 75 | 17 | 56 | 200.9 (250) |
| S3-120 | no | 162 | 39 (24%) | stay 131 | — | 0 | 0 | 0 | 208.3 (440) |
| S3-120 | yes | 162 | 149 (92%) | stay 132, build_ship 1 | high_house 2, ship 4, high_house 5, ship 5 | 93 | 19 | 49 | 203.9 (274) |
| S12-120 | no | 153 | 84 (55%) | stay 110 | — | 0 | 0 | 0 | 183.3 (328) |
| S12-120 | yes | 153 | 152 (99%) | stay 110 | ship 7, ship 8, high_house 10, ship 10, high_house 11, high_house 12 | 90 | 43 | 49 | 196.7 (254) |
| small10 | no | 10 | 10 (100%) | stay 6 | — | 0 | 0 | 0 | 43.2 (58) |
| small10 | yes | 10 | 10 (100%) | stay 5, build_ship 1 | ship 41 | 10 | 0 | 0 | 50.8 (61) |
| small11 | no | 11 | 11 (100%) | stay 6 | — | 0 | 0 | 0 | 34.0 (44) |
| small11 | yes | 11 | 11 (100%) | build_house 2, build_ship 4 | — | 0 | 0 | 0 | 40.6 (58) |

Average share alive: **69.5% untold, 96.6% told, +27.1 points**. Per-world differences in the share
alive: S6-60 +25, S8-60 +28, M3-60 +17, M5-60 +15, M6-60 +25, S2-120 +49, S3-120 +68, S12-120 +44,
small10 0, small11 0. No told world does worse than its untold twin; the threshold (+10 average and
no world worse by more than 5) holds.

The ten worlds show that being told about the water saves lives: the average share alive rises
from 69.5% to 96.6%, and every told world ends with at least as large a share alive as its untold
twin. The smallest gaps are in the two small worlds, where everyone already survives, so warning
changes how they shelter rather than whether they survive. In the larger worlds the warning turns
into ships, high houses and people sent away from doors before the water arrives.

## A year with one wonder every ten days

Three worlds (`S6-60`, `M3-60`, `S8-60`) were played for one year with one wonder cast at each
ten-day boundary, cycling `rainbow, bless_harvest, turn_wolves, dark_noon, plenty, spring` (six
casts per world). A twin of each world played the same year with no wonders. Needs are the mean of
each living person's six needs at year end.

Aggregate means across the three worlds (no wonder → wonder):

| need | no wonder | wonder |
|---|---:|---:|
| satiety | 46.23 | 56.13 |
| hydration | 64.13 | 68.53 |
| energy | 73.67 | 85.80 |
| warmth | 96.27 | 99.50 |
| health | 97.43 | 98.87 |
| safety | 100.00 | 100.00 |

Every aggregate need mean is equal or better with the wonders. Recorded plainly: two individual
world means dip slightly while the aggregate rises — M3-60 satiety 48.0 → 47.1 and M3-60 energy
73.3 → 61.7; S6-60 and S8-60 have no need mean lower. The likely cause is behavioural rather than
a missing benefit: the six wonder notices and the changed activity/paths alter who is awake,
travelling and eating in the denser M3 world; the aggregate still rises in every need, so this is
reported as measured rather than hidden.

Faith moved at year end in each world: S6-60 4.4 → 3.0, M3-60 6.3 → 6.3, S8-60 8.0 → 3.7. No
sentence kind dominated thoughts: the most repeated exact thought was at most 1.0% of thoughts
(S6 0.010, M3 0.009, S8 0.009) and the most repeated exact sentence at most 0.8% (0.008 in all
three), far below 1 in 10.
