# P15.5: Deals

The voice and one person can make a deal with a task and a wonder: whoever begins does a part, the other answers, late and broken words are remembered, and ordinary rain keeps the word too.

Written by `round7/task.mjs` after everything held.

- 1476 tests passed in all suites; types, lint and sweep are clean; no locked file was changed.
- Without the new code these fail (9):
  - sim/src/talk/deal.test.ts > R7 C-DEAL
  - sim/src/talk/deal.test.ts > R7 C-DEAL
  - sim/src/talk/deal.test.ts > R7 C-DEAL
  - sim/src/talk/deal.test.ts > R7 C-DEAL
  - sim/src/talk/deal.test.ts > R7 C-DEAL
  - sim/src/talk/deal.test.ts > R7 C-DEAL
  - mind/src/eco/talk/bargain.test.ts > R7 C-DEAL
  - mind/src/eco/talk/bargain.test.ts > R7 C-DEAL
  - mind/src/eco/talk/bargain.test.ts > R7 C-DEAL
- Named in the plan and true without the new code already:
  - a threat is no deal
- Tests from before this round that were changed: none.

## Played (103 of 109 checks)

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
- ok [S3-120] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 679 ms at the beginning and 443 ms after 150 days (at most twice as much)
- ok [S6-60] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 466 ms at the beginning and 273 ms after 150 days (at most twice as much)
- ok [M6-60] they begin: they go fishing, the voice sends rain, and they say that it kept its word: they did their part; "My part's done, I went fishing. You remember what you said about the rain?" "I've seen the rain. You keep your word. Not many do."; trust 0.85, then 0.95
- ok [S2-120] they begin: they go fishing, the voice sends rain, and they say that it kept its word: they did their part; "I went fishing. Now it's your turn." "I've seen the rain. You keep your word. Not many do."; trust 0.85, then 0.95
- ok [M6-60] the voice lets them wait: they say so once, and in the end it has broken its word: 1 reminder in five days; after twelve the deal is over, trust 0.85, then 0.67
- ok [S2-120] the voice lets them wait: they say so once, and in the end it has broken its word: 1 reminder in five days; after twelve the deal is over, trust 0.85, then 0.73
- ok [S6-60] the voice begins: rain first, then their part: before the rain 0 words, after it "I gathered wood, as you wanted. Did you see?"; the deal is done
- ok [M6-60] the voice begins: rain first, then their part: before the rain 0 words, after it "You asked me for something. It's done, I gathered wood."; the deal is done
- ok [small10] the voice begins: rain first, then their part: before the rain 0 words, after it "It's lying there. I didn't look back to see if you took it."; the deal is done
