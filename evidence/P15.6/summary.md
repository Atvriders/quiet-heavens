# P15.6: They ask for advice

People can have real doubts about quarrels, courtship, gifts, teaching, building, hunting, rest or exploring, ask the voice about them, and a yes sends them to do it.

Written by `round7/task.mjs` after everything held.

- 1482 tests passed in all suites; types, lint and sweep are clean; no locked file was changed.
- Without the new code these fail (3):
  - sim/src/talk/doubts.test.ts
  - mind/src/eco/talk/advice.test.ts > R7 C-ADVICE
  - mind/src/eco/talk/advice.test.ts > R7 C-ADVICE
- Named in the plan and true without the new code already:
  - after a day a yes is only a yes
- Tests from before this round that were changed: none.

## Played (106 of 109 checks)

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
- ok [S3-120] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 761 ms at the beginning and 476 ms after 150 days (at most twice as much)
- ok [S6-60] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 493 ms at the beginning and 324 ms after 150 days (at most twice as much)
- ok [S6-60] they ask what they really are unsure about, and do what they are told: 22 of 60 are unsure about something, 8 asked (build, explore), 8 went to do it, 8 came back to say how it went
- ok [S3-120] they ask what they really are unsure about, and do what they are told: 13 of 60 are unsure about something, 6 asked (explore), 6 went to do it, 6 came back to say how it went
- ok [M3-60] they ask what they really are unsure about, and do what they are told: 23 of 60 are unsure about something, 9 asked (build, explore), 9 went to do it, 9 came back to say how it went
