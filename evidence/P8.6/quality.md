# P8.6 — Eco quality gate (C-ECO "feels equal")

World: seed 1, size M, 30 game days, 6 founders (4 alive at end), 887 mind requests, 2256 spoken lines, invalid outputs 0, fallbacks 0.

## Metrics

| Metric | Value | Threshold | Result |
| --- | --- | --- | --- |
| Repetition — per person | 0 repeats (0 people) | 0 | PASS |
| Repetition — anywhere | 1.51% (34/2256) | < 5% | PASS |
| Variety — distinct-2 | 0.783 (14985/19140 bigrams) | ≥ 0.6 | PASS |
| Grounding — conversation lines | 100% (2198 lines) | ≥ 70% | PASS |
| Grounding — REPLYs | 100% (30 replies) | ≥ 90% | PASS |
| Understanding — intent fixtures | 100% (60/60) | ≥ 85% | PASS |
| Understanding — main entity mentioned | 100% (15/15) | 100% | PASS |
| Consistency — Spearman (REPLY + talk) | 0.968 (108 observations) | ≥ 0.5 | PASS |
| Pacing — typingDelay on | 3829 ms (reply 193 chars; expected ~3600 ms; typing indicator true) | 1.2–4 s + indicator | PASS |
| Pacing — typingDelay off | 505 ms | quick (no added delay) | PASS |

## Understanding misses

- None.

## Consistency per person

| Person | Faith | Mean stance | Observations |
| --- | --- | --- | --- |
| Ash | 36.36 | -0.249 | 21 |
| Birch | 38.91 | -0.259 | 19 |
| Cedar | 39.93 | -0.1 | 20 |
| Dune | 25.88 | -0.221 | 16 |
| Elm | 41.7 | -0.331 | 19 |
| Fern | 31.65 | -0.234 | 13 |

Overall: **PASS**

## Sample lines

### Conversation lines (10)

- Ash (tick 6): Dune: tough bead along golden hammer before merry shuttle behind grass.
- Ash (tick 6): I seek smooth bead above brave gorge beneath noble horn; Dune.
- Dune (tick 6): Ash: great mat over firm thumb grass above clumsy sage.
- Dune (tick 6): Ash: truly keen lake into gaunt boot for wary sprout the slender grass.
- Ash (tick 6): Dune: soft field of little berry onto guarded row.
- Ash (tick 6): lone necklace beneath raw flask; Dune; smile sound.
- Birch (tick 6): Cedar: silly fern upon true peak without moist silence grass of fierce dew.
- Birch (tick 6): Cedar: wild load among happy pan through rude darkness grass before slim stream.
- Cedar (tick 6): Birch: tired shoot into whole summit.
- Cedar (tick 6): Birch: glad tear between noble evening after sandy raspberry toward grass in spring.

### Replies (10)

- Ash (tick 360): Where things come from is not given to us., and I stand as I am. You again. I don't know who made the world, only that it was made. You speak of river, and I have heard that name.
- Birch (tick 360): You again. You tell me to go. I stand going. You speak of the Violet Tree and water and tree, and I have heard those names.
- Cedar (tick 360): You speak of what is coming., though asking costs me something. You again. You say the weather will turn. I will watch the sky. You speak of rain, and I have heard that name.
- Dune (tick 360): You tell me not to fear., though asking costs me something. You again. The fear is smaller when you speak. I remember Dune.
- Elm (tick 360): You again. Something is hidden You speak of the White Stone and stone and ground, and I have heard those names.
- Fern (tick 360): You again. If you made us You speak of maker and sky, and I have heard those names. I remember Fern.
- Ash (tick 792): You say what the weather will do., and I stand as I am. I prayed and nothing came. You say the weather will turn. I will watch the sky. You speak of river, and I have heard that name.
- Birch (tick 792): I prayed and nothing came. I do not know who made the world, only that it was made. You speak of sun and moon, and I have heard those names.
- Cedar (tick 792): You set a law in front of me., though asking costs me something. I prayed and nothing came. If it is a law, I shall keep it as well as I can. You speak of the Violet Tree and fruit and tree, and I have heard those names.
- Dune (tick 792): You are pleased with me., though asking costs me something. I prayed and nothing came. You say I did well. I will remember that. You speak of hand and grain, and I have heard those names.

### Prayers (5)

- (tick 288): I do not know who listens. Send a mild wind.
- (tick 288): I do not know who listens. Let the night be kind.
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
