# P15.8: What they still mishear

People no longer claim friends or children they lack, and answer Alone?, Have I helped you?, nods, broken deals, praying, what was told them, and self-trust honestly.

Written by `round7/task.mjs` after everything held.

- 1498 tests passed in all suites; types, lint and sweep are clean; no locked file was changed.
- Without the new code these fail (8):
  - mind/src/eco/talk/misheard.test.ts > R7 what they still mishear nobody talks with a friend they do not have, or is proud of children they do not have
  - mind/src/eco/talk/misheard.test.ts > R7 what they still mishear "Alone?" asks about the way they went
  - mind/src/eco/talk/misheard.test.ts > R7 what they still mishear "Have I helped you?" is answered from what the voice has done, and honestly when it was nothing
  - mind/src/eco/talk/misheard.test.ts > R7 what they still mishear a nod changes nothing
  - mind/src/eco/talk/misheard.test.ts > R7 what they still mishear "And if I do not?" is about the deal that was offered
  - mind/src/eco/talk/misheard.test.ts > R7 what they still mishear why they stopped praying is only answered by somebody who did
  - mind/src/eco/talk/misheard.test.ts > R7 what they still mishear what the voice has told them is not what it said just now
  - mind/src/eco/talk/misheard.test.ts > R7 what they still mishear asked whether they trust themselves they notice it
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
- ok [S3-120] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 693 ms at the beginning and 559 ms after 150 days (at most twice as much)
- ok [S6-60] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 464 ms at the beginning and 323 ms after 150 days (at most twice as much)
