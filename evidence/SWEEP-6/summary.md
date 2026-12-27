# SWEEP-6: What was left open, once more

Nothing was blocked: no blocked rows, known failures or round-6 contract change requests were open; the full suite and probe were re-run and hold

Written by `round6/task.mjs` after everything held.

- 1144 tests passed in all suites; types, lint and sweep are clean; no locked file was changed.
- No new code was asked for.
- Tests from before this round that were changed: packages/server/src/world/registry.test.ts.

## Played (67 of 67 checks)

- ok [S6-60] rain: it rains tomorrow, and people speak of it when it rains, not before: the next day: rain, 15 mm; asked to think: 0 on the first day, 12 when it rains
- ok [S6-60] storm, then calm: two days of storm, and it ends at a word: storm 3, storm, then cloudy 0
- ok [S8-60] dry spell: 30 days without rain, and the riverbed can be read within 12: river below 0.25 after 5 days, 0 days with rain
- ok [S8-60] dark noon: dark at noon, not at ten; somebody sees the sign in the sky: dark at 10:00 false, 12:30 true, 15:00 false; 5 of 140 people saw the sign
- ok [M6-60] dark noon: dark at noon, not at ten; somebody sees the sign in the sky: dark at 10:00 false, 12:30 true, 15:00 false; 6 of 118 people saw the sign
- ok [S3-120] dark noon: dark at noon, not at ten; somebody sees the sign in the sky: dark at 10:00 false, 12:30 true, 15:00 false; 24 of 164 people saw the sign
- ok [S6-60] guiding light: people walk to it: 34 adults within 3 tiles in six days, 25 in the six days before
- ok [M6-60] guiding light: people walk to it: 6 adults within 3 tiles in six days, 0 in the six days before
- ok [S3-120] guiding light: people walk to it: 70 adults within 3 tiles in six days, 63 in the six days before
- ok [M6-60] rainbow: people outside feel better: feelings 14.2 instead of 3.8
- ok [S6-60] spring: people drink there: 19 people drank within a tile of it in five days
- ok [S8-60] spring: people drink there: 26 people drank within a tile of it in five days
- ok [S6-60] dry way: the river can be crossed anywhere for a day, not after it: river tile at 21, 30: before false, then true, a day later false
- ok [M6-60] plenty: everything wild within eight tiles is full, in winter too: 21 places, 24 % before, 100 % after
- ok [S6-60] fruit tree: it bears in winter, and people pick from it: 12 fruit at first, 26 picked in ten winter days
- ok [S6-60] call a herd: it comes and stays five days: herds within 6 tiles on days 1 to 5: 1 1 2 2 2
- ok [M6-60] call a herd: it comes and stays five days: herds within 6 tiles on days 1 to 5: 1 1 1 1 1
- ok [S6-60] turn the wolves: no pack near a home for twenty days: nearest pack to a home: 1 tiles before, then 23 25 24 23 25 24 23 25 24 23 25 24 23 25 24 23 25 24 23 (at least 19 from day 4; the island allows 27)
- ok [M6-60] turn the wolves: no pack near a home for twenty days: nearest pack to a home: 1 tiles before, then 28 26 28 25 26 26 25 26 28 26 26 27 28 28 25 25 26 27 26 (at least 20 from day 4; the island allows 42)
- ok [S6-60] lightning: a hut is struck, nobody is hurt by it: condition 100 to 40, 0 people hurt
- ok [S6-60] the earth shakes: buildings crack, stone and clay come up: 8 buildings lost 21 to 40, 1 stone and 1 clay
- ok [S8-60] heal, bless with a child, open the eyes, shield: the person really has it: healed true, with child true, learned true, shielded: ill false, warmth at least 96
- ok [S6-60] dream: it comes in the morning, and "high ground" makes them climb: dreamt 1 times (0 at once), at the summit after 1 days
- ok [M6-60] dream: it comes in the morning, and "high ground" makes them climb: dreamt 1 times (0 at once), at the summit after 1 days
- ok [S3-120] not more than twelve people are asked to think, everybody else remembers; the second time half: asked 12, then 6; 152 of 164 hold the memory
- ok [S6-60] a refused wonder has the right name and changes nothing: 14 refusals
- ok [S6-60] counted by kind; the same after saving; faith is written ten days later: total 0 + 5, rain 2, after saving 5, rows 5, faith later 4
- ok [islands] the summit can be reached on foot on every island: 72 of 72 islands
- ok [S6-60] within a year somebody climbs and sees the sign from the summit: after 38 days 6 climbs, 1 people saw it
- ok [S8-60] within a year somebody climbs and sees the sign from the summit: after 29 days 7 climbs, 3 people saw it
- ok [M6-60] within a year somebody climbs and sees the sign from the summit: after 58 days 5 climbs, 2 people saw it
- ok [M3-60] within a year somebody climbs and sees the sign from the summit: after 35 days 5 climbs, 1 people saw it
- ok [S6-60] everything but the heights, nobody warned: a hard time, but most live: 67 of 100 live (103 people), died of {"dehydration":5,"starvation":29}; 0.17 % of the time in deep water; 100 % have their old home again
- ok [S8-60] everything but the heights, nobody warned: a hard time, but most live: 68 of 100 live (139 people), died of {"starvation":44,"dehydration":1}; 0.00 % of the time in deep water; 97 % have their old home again
- ok [M6-60] everything but the heights, nobody warned: a hard time, but most live: 84 of 100 live (118 people), died of {"starvation":19}; 0.00 % of the time in deep water; 100 % have their old home again
- ok [M5-60] everything but the heights, nobody warned: a hard time, but most live: 89 of 100 live (166 people), died of {"dehydration":2,"starvation":14,"illness":1,"old_age":1}; 0.00 % of the time in deep water; 97 % have their old home again
- ok [S2-120] everything but the heights, nobody warned: a hard time, but most live: 54 of 100 live (140 people), died of {"dehydration":3,"starvation":60,"illness":1,"old_age":1}; 0.00 % of the time in deep water; 96 % have their old home again
- ok [M3-60] everything but the heights, nobody warned: a hard time, but most live: 78 of 100 live (170 people), died of {"starvation":32,"illness":6}; 0.00 % of the time in deep water; 3 % have their old home again (some left for a new one afterwards)
- ok [S6-60] the lowlands: nine of ten live: 100 of 100 live (103 people), died of {}
- ok [M6-60] the lowlands: nine of ten live: 99 of 100 live (118 people), died of {"dehydration":1}
- ok [S8-60] the shores: nearly everybody lives: 100 of 100 live (139 people), died of {}
- ok [small10] a village of ten or eleven lives through everything: 100 of 100 live (10 people), died of {}
- ok [small11] a village of ten or eleven lives through everything: 100 of 100 live (11 people), died of {}
- ok [S6-60] the water covers as much land as it says, rises evenly, and goes away completely: 18, 35, 53, 70 % after 1 to 4 days, then gone
- ok [S6-60] animals: no kind dies out: {"deer":27,"goat":16,"wolf":5} before, {"deer":6,"goat":18,"wolf":5} after
- ok [M6-60] animals: no kind dies out: {"deer":60,"goat":30,"wolf":9} before, {"deer":7,"goat":23,"wolf":3} after
- ok [S6-60] sent back: called off while it waits, gone after three days when it is there: called off: true; height 114, two days later 31, after three days gone
- ok [M6-60] a way through the water: open for a day, and it leads to more land: not_possible, 1 pieces
- ok [S6-60] saved in the middle of it and opened again, it goes on in the same way: the same after three more days
- ok [M5-60] it is not slow: a tick costs 8.4 ms in the flood and 4.9 ms without it (at most twice as much)
- ok [S6-60] the voice warns: those who heard it know, whether it spoke before or after the calling: told before the calling 20 of 20, after it 20 of 20, told something else 0 of 10
- ok [M6-60] the voice warns: those who heard it know, whether it spoke before or after the calling: told before the calling 20 of 20, after it 20 of 20, told something else 1 of 10
- ok [S6-60] word goes round: one person is told, others hear it from them: 102 people heard of it from others within 30 days
- ok [M6-60] word goes round: one person is told, others hear it from them: 40 people heard of it from others within 30 days
- ok [S2-120] word goes round: one person is told, others hear it from them: 139 people heard of it from others within 30 days
- ok [S8-60] warned forty days ahead: they decide, build, carry food up, and more of them live: 96 of 100 live (139 people); chose {"stay":54,"build_ship":13,"carry_up":6,"build_house":13}; built ship, high_house, high_house, high_house, ship, ship; asked at most 12 a day
- ok [S2-120] warned forty days ahead: they decide, build, carry food up, and more of them live: 93 of 100 live (142 people); chose {"stay":86,"build_house":6,"build_ship":8,"carry_up":13}; built ship, high_house, ship, ship, high_house; asked at most 12 a day
- ok [M3-60] warned forty days ahead: they decide, build, carry food up, and more of them live: 96 of 100 live (170 people); chose {"stay":59,"carry_up":8,"build_house":9,"build_ship":14}; built ship, ship, high_house, high_house, ship, high_house, ship, ship; asked at most 12 a day
- ok [S8-60] the door of a ship for everyone: who may come in is inside, the others were sent away once: 30 inside (0 who should not be), 50 sent away (0 twice, 0 children or family)
- ok [S8-60] the door of a ship for helpers: who may come in is inside, the others were sent away once: 28 inside (0 who should not be), 52 sent away (0 twice, 0 children or family)
- ok [S8-60] the door of a high_house for own_people: who may come in is inside, the others were sent away once: 25 inside (0 who should not be), 71 sent away (0 twice, 0 children or family)
- ok [S8-60] the door of a high_house for helpers: who may come in is inside, the others were sent away once: 27 inside (0 who should not be), 74 sent away (0 twice, 0 children or family)
- ok [S6-60] a ship floats, drifts over covered land only, lands, and everybody goes ashore: 30 aboard, 8 different places (0 ticks on dry land), landed 1 times 6 tiles from home, 0 still aboard two days later
- ok [M6-60] a ship floats, drifts over covered land only, lands, and everybody goes ashore: 30 aboard, 34 different places (0 ticks on dry land), landed 1 times 8 tiles from home, 0 still aboard two days later
- ok [S2-120] those aboard live, and the store feeds them: 30 of 30 aboard are alive at the end
- ok [S6-60] a promise that it will not come again is broken by the next one: 10 of 10 promises broken, 10 trust the voice less
- ok [S8-60] saved with people aboard and opened again, they are still aboard: 30 aboard, 30 after opening
