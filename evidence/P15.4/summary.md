# P15.4: Works for the voice

The voice can ask for a temple, shrine, ship or raft; one agreeable person begins it for the voice, all help within four hours a day, and the maker is named in history and gains five faith.

Written by `round7/task.mjs` after everything held.

- 1466 tests passed in all suites; types, lint and sweep are clean; no locked file was changed.
- Without the new code these fail (8):
  - sim/src/talk/works.test.ts > R7 C-WORKS
  - sim/src/talk/works.test.ts > R7 C-WORKS
  - sim/src/talk/works.test.ts > R7 C-WORKS
  - sim/src/talk/works.test.ts > R7 C-WORKS
  - sim/src/talk/works.test.ts > R7 C-WORKS
  - mind/src/eco/talk/works.test.ts > R7 C-WORKS
  - mind/src/eco/talk/works.test.ts > R7 C-WORKS
  - mind/src/eco/talk/works.test.ts > R7 C-WORKS
- Named in the plan and true without the new code already:
  - a world saved in the middle of the work finishes it on the same tick
- Tests from before this round that were changed: none.

## Played (96 of 109 checks)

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
- ok [S3-120] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 661 ms at the beginning and 425 ms after 150 days (at most twice as much)
- ok [S6-60] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 448 ms at the beginning and 289 ms after 150 days (at most twice as much)
- ok [S8-60] a temple for the voice: begun, built with the others, and told: begun at once; it stands after 1 days; said to the voice: "Come and look. A temple, just as you asked."
- ok [M3-60] a temple for the voice: begun, built with the others, and told: begun at once; it stands after 1 days; said to the voice: "It's done. A temple stands here now, and my back will never be the same."
- ok [M6-60] a ship where they know how, a shrine where they do not know more, and an honest no: Bouthe Rowan agreed to a ship
- ok [S6-60] a ship where they know how, a shrine where they do not know more, and an honest no: Kothou Heron agreed to a shrine
- ok [S12-120] a ship where they know how, a shrine where they do not know more, and an honest no: 6 of 6 say that nobody here knows how
