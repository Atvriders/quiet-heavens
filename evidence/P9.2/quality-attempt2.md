# P8.6 — Eco quality gate (C-ECO "feels equal")

World: seed 1, size M, 30 game days, 6 founders (4 alive at end), 887 mind requests, 2301 spoken lines, invalid outputs 0, fallbacks 0.

## Metrics

| Metric | Value | Threshold | Result |
| --- | --- | --- | --- |
| Repetition — per person | 8 repeats (5 people) | 0 | FAIL |
| Repetition — anywhere | 24.86% (572/2301) | < 5% | FAIL |
| Variety — distinct-2 | 0.097 (2660/27498 bigrams) | ≥ 0.6 | FAIL |
| Grounding — conversation lines | 79.4% (2240 lines) | ≥ 70% | PASS |
| Grounding — REPLYs | 100% (30 replies) | ≥ 90% | PASS |
| Understanding — intent fixtures | 100% (60/60) | ≥ 85% | PASS |
| Understanding — main entity mentioned | 100% (15/15) | 100% | PASS |
| Consistency — Spearman (REPLY + talk) | 0.982 (118 observations) | ≥ 0.5 | PASS |
| Pacing — typingDelay on | 3842 ms (reply 257 chars; expected ~3600 ms; typing indicator true) | 1.2–4 s + indicator | PASS |
| Pacing — typingDelay off | 540 ms | quick (no added delay) | PASS |

## Understanding misses

- None.

## Consistency per person

| Person | Faith | Mean stance | Observations |
| --- | --- | --- | --- |
| Ash | 36.37 | -0.286 | 20 |
| Birch | 38.91 | -0.332 | 17 |
| Cedar | 39.93 | -0.071 | 21 |
| Dune | 25.87 | -0.233 | 18 |
| Elm | 41.72 | -0.282 | 17 |
| Fern | 31.66 | -0.283 | 25 |

Overall: **FAIL**

## Sample lines

### Conversation lines (10)

- Ash (tick 6): The morning tastes sweet when you are near, Dune, my trusted friend.
- Dune (tick 6): Ash, the leaves are turning early this year. It is a small weight.
- Ash (tick 6): I will not back down from that, Dune. It is as good a view as any.
- Ash (tick 6): Go and rest; you have done enough today.
- Birch (tick 6): Cedar, my trusted friend, the day feels lighter with you here.
- Cedar (tick 6): We should share what we have while it lasts, Birch. Keep it in mind.
- Cedar (tick 6): Birch, You talk too much. I will look. The fire was witness.
- Birch (tick 6): Maybe, Let us speak again tomorrow.
- Elm (tick 6): Walk with me.
- Elm (tick 6): I found a patch of mushrooms under the trees.

### Replies (10)

- Ash (tick 360): Where things come from is not given to us., and I stand as I am. You again. I don't know who made the world, only that it was made. You speak of river, and I have heard that name. What else is there to know? I trust you more than last season.
- Birch (tick 360): You say a hard word kindly., and the day will go on. You again. You tell me to go. I stand going. You speak of the Violet Tree and water and tree, and I have heard those names. That is enough for today. I trust you more than last season.
- Cedar (tick 360): You speak of what is coming., though asking costs me something. You again. You say the weather will turn. I will watch the sky. You speak of rain, and I have heard that name. Nothing changes in the world yet. You are a strange thing at the edge of what I know.
- Dune (tick 360): You tell me not to fear., though asking costs me something. You again. The fear is smaller when you speak. I remember Dune. Stay near, if you can. You are the ground under me.
- Elm (tick 360): You give me a direction. You again. I shall look at it and see if it is true. You speak of the White Stone and stone and ground, and I have heard those names. Maybe, Nothing changes in the world yet. I am not certain you are real.
- Fern (tick 360): You steady me., and I do not bow. You again. You say you are the maker. I stand listening. You speak of made and sky, and I have heard those names. I remember Fern. Do not think I ask in awe. I trust you more than last season.
- Ash (tick 792): You say what the weather will do., and I stand as I am. I prayed and nothing came. You say the weather will turn. I will watch the sky. You speak of river, and I have heard that name. I will not forget this. I am not certain you are real.
- Birch (tick 792): You say you are the maker., and I keep my own counsel. I prayed and nothing came. I do not know who made the world, only that it was made! You speak of sun and moon, and I have heard those names. I answer to no one else. I am not certain you are real!
- Cedar (tick 792): You set a law in front of me., though asking costs me something. I prayed and nothing came. If it is a law, I shall keep it as well as I can. You speak of the Violet Tree and fruit and tree, and I have heard those names. I will not forget this. You are the ground under me.
- Dune (tick 792): You are pleased with me., though asking costs me something. I prayed and nothing came. You say I did well. I will remember that. You speak of hand and grain, and I have heard those names. I will believe it when I see it. I trust you more than last season.

### Prayers (5)

- (tick 288): I do not know who listens. Send a mild wind.
- (tick 288): Maybe, I do not know who listens. Let the night be kind.
- (tick 288): If anything is up there, hear me. Keep us warm.
- (tick 288): The sky is quiet, but I speak. The cold gets into the bones.
- (tick 288): I do not know who listens. Let the night be kind.

### Whispers (5)

- (tick 361): Ash, they took the credit and forgot your name. Doubt is wiser than hope.
- (tick 361): Ash, you said "I do not know who listens. Send a mild wind." and nothing answered. Doubt is wiser than hope.
- (tick 361): Ash, the others eat while you go hungry. Doubt is wiser than hope.
- (tick 361): Ash, a hard sky is coming within days. Perhaps no one has heard you anyway.
- (tick 361): Ash, they whisper behind your back. Perhaps no one has heard you anyway.

blind check not run (no approval)
