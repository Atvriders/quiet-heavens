# P15.9: All of it together

All of Round 7 is now played and measured together in ten worlds over 200 days, with the quarantine and hot simulation paths made faster without changing any outcome.

Written by `round7/task.mjs` after everything held.

More about it: `notes.md`.

- 1498 tests passed in all suites; types, lint and sweep are clean; no locked file was changed.
- No new code was asked for.
- Tests from before this round that were changed: none.
- **Known, not solved:**
  - 300 people: the no-minds stress scene measured 3180-3334 ms against a 2859-2930 ms start, +11 to +14 % over the 8 % limit; direct quarantine is ~50 ms and the rest is the social-RNG world trajectory; six behaviour-preserving attempts are measured in evidence/P15.9/notes.md
  - S3-120: the 120-person world measured 2566-2707 ms against 2398-2463 ms, +7 to +10 %, over the 8 % limit in one of the alternating runs; same measurements and optimisations are in evidence/P15.9/notes.md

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
- ok [S3-120] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 595 ms at the beginning and 387 ms after 150 days (at most twice as much)
- ok [S6-60] a world that has run on for 150 days is as fast as it was at the beginning: a day costs 471 ms at the beginning and 277 ms after 150 days (at most twice as much)
- ok [S6-60] people fall out for a reason, not often, and most make up: 3.2 quarrels for 100 grown people in 10 days, {"food":1,"love":2,"work":6}; 1 of 1 made up; 0 times the same two again within 10 days
- ok [S8-60] people fall out for a reason, not often, and most make up: 1.6 quarrels for 100 grown people in 10 days, {"work":6}; 2 of 3 made up; 0 times the same two again within 10 days
- ok [S3-120] people fall out for a reason, not often, and most make up: 4.5 quarrels for 100 grown people in 10 days, {"work":6,"food":15,"love":6}; 7 of 9 made up; 0 times the same two again within 10 days
- ok [M3-60] people fall out for a reason, not often, and most make up: 3.2 quarrels for 100 grown people in 10 days, {"work":8,"food":5}; 4 of 4 made up; 0 times the same two again within 10 days
- ok [S8-60] they can say what it was about: 5 quarrels with a cause, 8 of 8 spoke of it when they were asked
- ok [S3-120] they can say what it was about: 6 quarrels with a cause, 8 of 8 spoke of it when they were asked
- ok [S6-60] rain was announced and comes: they notice, trust the voice more, and some come to say so: 8 of 8 keep it in mind, for 8 it has come true, 8 trust the voice more, 6 came to say so
- ok [M6-60] rain was announced and comes: they notice, trust the voice more, and some come to say so: 8 of 8 keep it in mind, for 8 it has come true, 8 trust the voice more, 6 came to say so
- ok [S6-60] rain was announced and does not come: that costs trust: for 8 of 8 it has not come, 8 trust the voice less
- ok [S8-60] rain was announced and does not come: that costs trust: for 8 of 8 it has not come, 8 trust the voice less
- ok [S6-60] a question, a wish and a condition announce nothing; the same thing twice counts once: 6 of 6 expect nothing, 3 of 3 expect one storm
- ok [S8-60] a temple for the voice: begun, built with the others, and told: begun at once; it stands after 1 days; said to the voice: "Come and look. A temple, just as you asked."
- ok [M3-60] a temple for the voice: begun, built with the others, and told: begun at once; it stands after 1 days; said to the voice: "It's done. A temple stands here now, and my back will never be the same."
- ok [M6-60] a ship where they know how, a shrine where they do not know more, and an honest no: Bouthe Rowan agreed to a ship
- ok [S6-60] a ship where they know how, a shrine where they do not know more, and an honest no: Kothou Heron agreed to a shrine
- ok [S12-120] a ship where they know how, a shrine where they do not know more, and an honest no: 6 of 6 say that nobody here knows how
- ok [M6-60] they begin: they go fishing, the voice sends rain, and they say that it kept its word: they did their part; "My part's done, I went fishing. You remember what you said about the rain?" "I've seen the rain. You keep your word. Not many do."; trust 0.85, then 0.95
- ok [S2-120] they begin: they go fishing, the voice sends rain, and they say that it kept its word: they did their part; "I went fishing. Now it's your turn." "I've seen the rain. You keep your word. Not many do."; trust 0.85, then 0.95
- ok [M6-60] the voice lets them wait: they say so once, and in the end it has broken its word: 1 reminder in five days; after twelve the deal is over, trust 0.85, then 0.67
- ok [S2-120] the voice lets them wait: they say so once, and in the end it has broken its word: 1 reminder in five days; after twelve the deal is over, trust 0.85, then 0.73
- ok [S6-60] the voice begins: rain first, then their part: before the rain 0 words, after it "I gathered wood, as you wanted. Did you see?"; the deal is done
- ok [M6-60] the voice begins: rain first, then their part: before the rain 0 words, after it "You asked me for something. It's done, I gathered wood."; the deal is done
- ok [small10] the voice begins: rain first, then their part: before the rain 0 words, after it "It's lying there. I didn't look back to see if you took it."; the deal is done
- ok [S6-60] they ask what they really are unsure about, and do what they are told: 22 of 60 are unsure about something, 8 asked (build, explore), 8 went to do it, 8 came back to say how it went
- ok [S3-120] they ask what they really are unsure about, and do what they are told: 13 of 60 are unsure about something, 5 asked (explore), 5 went to do it, 5 came back to say how it went
- ok [M3-60] they ask what they really are unsure about, and do what they are told: 23 of 60 are unsure about something, 13 asked (build, explore), 13 went to do it, 13 came back to say how it went
- ok [S8-60] news goes from mouth to mouth, and whoever heard it knows it: 316 of 1396 talks carry news, 0 of them stale, light or about the listener; 40 of 40 listeners of the last two days know it now
- ok [S3-120] news goes from mouth to mouth, and whoever heard it knows it: 248 of 1515 talks carry news, 0 of them stale, light or about the listener; 24 of 24 listeners of the last two days know it now
- ok [M3-60] news goes from mouth to mouth, and whoever heard it knows it: 288 of 1422 talks carry news, 0 of them stale, light or about the listener; 26 of 26 listeners of the last two days know it now
