# P15.7: News goes from mouth to mouth

People now see quarrels, fights, makeups and partnerships nearby, tell each other fresh heavy news in their own words, react to it by what it is and whom they like, and pass the moment on to the listener's diary with two less weight.

Written by `round7/task.mjs` after everything held.

- 1490 tests passed in all suites; types, lint and sweep are clean; no locked file was changed.
- Without the new code these fail (4):
  - sim/src/talk/gossip.test.ts
  - mind/src/eco/talk/gossip.test.ts > R7 C-GOSSIP
  - mind/src/eco/talk/gossip.test.ts > R7 C-GOSSIP
  - mind/src/eco/talk/gossip.test.ts > R7 C-GOSSIP
- Named in the plan and true without the new code already:
  - the prompt of an AI scene never holds the news
- Tests from before this round that were changed: none.

## Played (109 of 109 checks)

- ok [S6-60] whoever agrees to a request does it and comes back to say how it went: 9 of 16 agreed, 9 of them came back to say how it went
- ok [M6-60] whoever agrees to a request does it and comes back to say how it went: 9 of 16 agreed, 9 of them came back to say how it went
- ok [S2-120] whoever agrees to a request does it and comes back to say how it went: 15 of 16 agreed, 15 of them came back to say how it went
- ok [S6-60] they fetch what it takes and get it done, and what cannot be done they do not promise: 25 agreed and 25 of them did it; 8 times it could not be done and nobody promised it (40 could have)
- ok [M3-60] they fetch what it takes and get it done, and what cannot be done they do not promise: 23 agreed and 23 of them did it; 8 times it could not be done and nobody promised it (40 could have)
- ok [S3-120] they fetch what it takes and get it done, and what cannot be done they do not promise: 24 agreed and 24 of them did it; 8 times it could not be done and nobody promised it (40 could have)
- ok [S6-60] friendly questions win people over, and insults lose them: after five days of questions: stance 0.47, 84 of 100 requests agreed to; after five days of insults: stance -0.97, 16 of 100 requests agreed to
- ok [M6-60] friendly questions win people over, and insults lose them: after five days of questions: stance 0.47, 83 of 100 requests agreed to; after five days of insults: stance -1.00, 17 of 100 requests agreed to
- ok [S6-60] opened again every three days, a world goes on exactly as if it had run on, with all that the voice has said in it: the same after nine days, opened again after three, six and nine
- ok [M6-60] opened again every three days, a world goes on exactly as if it had run on, with all that the voice has said in it: the same after nine days, opened again after three, six and nine
- ok [S3-120] opened again every three days, a world goes on exactly as if it had run on, with all that the voice has said in it: the same after nine days, opened again after three, six and nine
- ok [S6-60] guiding light: more people come to it than to the same spot without it: 89 hours spent there in six days, 6 without the light
- ok [M6-60] guiding light: more people come to it than to the same spot without it: 82 hours spent there in six days, 0 without the light
- ok [S3-120] guiding light: more people come to it than to the same spot without it: 163 hours spent there in six days, 5 without the light
- ok [S3-120] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 728 ms at the beginning and 465 ms after 150 days (at most twice as much)
- ok [S6-60] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 479 ms at the beginning and 340 ms after 150 days (at most twice as much)
- ok [S8-60] news goes from mouth to mouth, and whoever heard it knows it: 316 of 1396 talks carry news, 0 of them stale, light or about the listener; 40 of 40 listeners of the last two days know it now
- ok [S3-120] news goes from mouth to mouth, and whoever heard it knows it: 248 of 1515 talks carry news, 0 of them stale, light or about the listener; 24 of 24 listeners of the last two days know it now
- ok [M3-60] news goes from mouth to mouth, and whoever heard it knows it: 288 of 1422 talks carry news, 0 of them stale, light or about the listener; 26 of 26 listeners of the last two days know it now
