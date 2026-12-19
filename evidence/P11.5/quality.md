# Eco quality report (C-ECO metrics; C-ECO-R3 §8)

World: seed 1, size M, 30 game days, 6 founders (4 alive at end), 894 mind requests, 1878 spoken lines, invalid outputs 0, fallbacks 0.

## Metrics

Variety, repetition and grounding are measured and reported, not pass/fail gates (C-ECO-R3 §8).

| Metric | Value | Threshold | Result |
| --- | --- | --- | --- |
| Repetition — per person | 4 repeats (3 people) | reported (old target 0) | reported |
| Repetition — anywhere | 42.07% (790/1878) | reported (old target < 5%) | reported |
| Variety — distinct-2 | 0.401 (6800/16953 bigrams) | reported (old target ≥ 0.6) | reported |
| Grounding — conversation lines | 31% (1815 lines) | reported (old target ≥ 70%) | reported |
| Grounding — REPLYs | 16.7% (30 replies) | reported (old target ≥ 90%) | reported |
| Understanding — intent fixtures | 100% (60/60) | ≥ 85% | PASS |
| Understanding — main entity mentioned | 26.7% (4/15) | reported (names-only echo, §4) | reported |
| Consistency — Spearman (REPLY + talk) | 0.983 (185 observations) | ≥ 0.5 | PASS |
| Pacing — typingDelay on | 3766 ms (reply 113 chars; expected ~3600 ms; typing indicator true) | 1.2–4 s + indicator | PASS |
| Pacing — typingDelay off | 555 ms | quick (no added delay) | PASS |

## Understanding misses

- None.

## Consistency per person

| Person | Faith | Mean stance | Observations |
| --- | --- | --- | --- |
| Ash | 37.3 | -0.248 | 28 |
| Birch | 38.93 | -0.329 | 36 |
| Cedar | 39.75 | -0.167 | 35 |
| Dune | 26.55 | -0.34 | 33 |
| Elm | 41.99 | -0.293 | 26 |
| Fern | 31.32 | -0.219 | 27 |

Overall: **PASS**

## Sample lines

### Conversation lines (10)

- Dune (tick 6): Some seasons the fish crowd the river mouth, and some they don't.
- Dune (tick 6): Deer change their paths when the season turns. Worth watching.
- Ash (tick 6): A hut to sweep and a fire to feed, and only two hands.
- Birch (tick 6): Guess what is hiding in the marsh grass? A fat old duck, asleep!
- Cedar (tick 6): No need to hurry, Birch. It will still be here tomorrow.
- Cedar (tick 6): You get used to it, the way you get used to cold feet.
- Birch (tick 6): The goats give less milk when the grass goes dry.
- Cedar (tick 6): Salt from the shore would help, if anyone could gather it.
- Birch (tick 6): That did me good, Cedar. Same rock tomorrow?
- Elm (tick 6): Found a stone with a hole clean through it! The old ones say that is lucky.

### Replies (10)

- Ash (tick 360): Where the river came from? I thought some things just always were.
- Birch (tick 360): A voice I've never heard, giving me orders? All right, all right, I'll do it. So it is the Violet Tree you want me to think on.
- Cedar (tick 360): You can see what hasn't happened yet? Who are you?
- Dune (tick 360): Let me weigh that myself. How did you know? I've told nobody how I feel.
- Elm (tick 360): Work can wait a moment. Am I going mad. You speak of the White Stone.
- Fern (tick 360): Heavy or light, I can carry it. Are you the one the others call Sky-that-speaks? And you claim to be my maker?
- Ash (tick 792): Truly, all I wanted was for you to talk to me, not just warn me. It costs my pride to say it, but I do believe a little.
- Birch (tick 792): The whole fire will hear of this! Stay long enough to hear it this time, and I'll tell you what I think. Around the others I keep quiet, but I half believe.
- Cedar (tick 792): You wouldn't answer me, but now you hand me rules to keep? The others should know that you named the Violet Tree.
- Dune (tick 792): I'd rather you'd answered me than blessed me.

### Prayers (5)

- (tick 288): Morning, hurry. The ground is drinking all my warmth.
- (tick 288): Maybe, my back is one big knot from digging… Someone loosen it.
- (tick 288): Sun, come back out from behind those clouds.
- (tick 288): I cannot feel my fingers anymore… Whoever hears, warm them.
- (tick 288): Too worn to eat.

### Whispers (5)

- (tick 361): All that work was yours, Ash, and still you bow your head as if someone handed it to you.
- (tick 361): You asked plainly, Ash: "Morning, hurry. The ground is drinking all my warmth." A plain thing deserves a plain answer.
- (tick 361): The stone by the river will still be there tomorrow, Ash. Can you say that of the voice?
- (tick 361): Watch the birds flying low, Ash. Rain, and you read it yourself.
- (tick 361): Remember how the believers smiled at you, Ash, like you were a child who could not hear?

blind check not run (no approval)
