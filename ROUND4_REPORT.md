# Quiet Heavens: round 4 report

Round 4 ("people live") is released as **v1.3.0** (commit `a949104`). Claude wrote and tested the 18 steps on 22 December 2026. Codex put
them in, checked them on a fresh clone and released them. `codex/round4.mjs` wrote this report on 2026-12-22 from the logs it names.

## 1. The steps

The findings (R3-1 to R3-36) are the faults found in v1.2.0. "Without the code" is the step's own tests on the code before it. "All tests" is
every unit and server test with the step in, from `evidence/P13.n/summary.md`.

| Step | Commit | Findings | Without the code | All tests |
|---|---|---|---|---|
| P13.1: people keep themselves alive | `79eb464` | R3-3 | 16 failed, 3 passed (19) | 667 passed |
| P13.2: a village survives a time skip | `7e21407` | R3-15, R3-18 | 3 failed, 1 passed (4) | 671 passed |
| P13.3: kingdoms can happen, and their servants eat | `38c9b47` | R3-7, R3-34 | 8 failed, 1 passed (9) | 680 passed |
| P13.4: messages are understood from examples | `2504414` | R3-2 | 2 failed, 1 passed (3) | 692 passed |
| P13.5: whole lines, right for each age, not repeated | `78f3282` | R3-1, R3-5, R3-6, R3-10, R3-13, R3-14 | 21 failed, 6 passed (27) | 709 passed |
| P13.6: the Murmur has moods and new things to say | `536ad70` | R3-4, R3-12 | 13 failed (13) | 722 passed |
| P13.7: people talk about what they know | `dc120b5` | R3-20 | 1 failed (1) | 728 passed |
| P13.8: top speed runs and Pause answers at once | `0c8d006` | R3-16 | 4 failed (4) | 732 passed |
| P13.9: the server says why it paused | `2f9383f` | R3-11 | the test file does not load | 744 passed |
| P13.10: text is never cut inside a word | `35bebf5` | R3-17, R3-19 | 3 failed (3) | 747 passed |
| P13.11: a crash does not break a world | `e8d0fec` | R3-23, R3-35 | 3 failed, 1 passed (4) | 751 passed |
| P13.12: people answer while the world is paused | `34d85dc` | R3-21 | 6 failed (6) | 757 passed |
| P13.13: the Eco engine answers when no AI can | `5ecdc6e` | R3-22 | 4 failed (4) | 761 passed |
| P13.14: people live their day | `10b90f1` | R3-25 to R3-33 | 38 failed, 1 passed (39) | 800 passed |
| P13.15: the page gets what a picture needs | `2bd14e8` | R3-24 | 10 failed (10) | 810 passed |
| P13.16: the page says why it stopped | `ff644d2` | R3-8, R3-11 | 1 failed (1) | 811 passed |
| P13.17: people answer plain questions | `6c493c0` | R3-36 | 2 failed (2) | 836 passed |
| P13.18: the guides, and version 1.3.0 | `5dda9c9` | none: guides, design documents and version | 1 failed, 1 passed (2) | 838 passed |

Tests that measure time failed once beside the others and passed by themselves in P13.5 (in Claude's run).

Fixes after the steps:

- `da1d649` P13: fix automatic pauses stopping the unattended smoke world

## 2. The game, played

Version 1.3.0, Eco minds, one server, 50 seconds. Made by `round4/live.mjs`.

| Check | | Now | In v1.2.0 (Claude's measurements) |
|---|---|---|---|
| A first season: 8 founders, 60 days, nobody helps them | ok | day 60, 8 people alive, 11 pauses, 0 without a reason (Briar has worked out how to build a shelter. · Fern prayed to you. · Elm has worked out how to make tools from stone. · Ash has worked out how to grow grain.) | 20 of 64 alive; stopped 25 times in 29 days, without a reason |
| Talk while the world is paused | ok | an answer after 0.4 s, time passed: 0 ticks. "Give me a moment, I've never been spoken to like this. Happy, today. I don't ask why." | no answer at all |
| Plain questions get plain answers | ok | Dune, 18 years old, says: "I may be dreaming, but I'll answer. My name is Dune. Do you have one?" "I'm eighteen winters old. Is that a lot, to you?" "Near the Violet Tree, under a roof I trust." | "What is your name?" got "You came all this way to talk about nothing?" |
| An AI preset without a key | ok | an answer after 0.1 s. "That came from inside my own head. I've eaten enough to sit still for once." | nobody answers |
| The power goes out (kill -9), twice | ok | the server lives, the message has its one answer, 8 → 8 people, 3 of 3 people in a world that was never started | the server stops each time the world is played; new people are gone |
| A time skip of 60 years, then top speed for 20 s | ok | 169 → 169 people, 13 days lived; the longest wait for an answer 0.5 s; Pause 0.26 s, at worst 1.26 s | 6 days in 66 s; an answer took up to 9.4 s, Pause up to 39 s; most people die within weeks |

- **What it shows:** on a real server with the built game, founders live through their first two months by themselves, people answer while the
  world is paused, plain questions get true answers, the Eco engine answers when an AI has no key, two power cuts in a row break nothing, and
  a village lives on after a 60-year skip while the server still answers and Pause works.
- **What it doesn't show:** other worlds than this one, how the game looks, and real AI models, because no paid call was approved.

## 3. Speech and understanding

From `npm run eco:check` in the gate:

| | Result | Limit |
|---|---|---|
| Written lines | 7,298 | |
| Broken rules | 0 | 0 |
| Records checked | CONVERSE_SCENE 1524, REFLECT 249, PLAN 199, REACT 179, REPLY 36, MURMUR_PLAN 90, DECIDE 10, CONVERSE_TURN 10, CHRONICLE 2 | every kind at least once |
| Heard again within 3 days (F1) | 0.1% of 1590 lines | 1% |
| Heard again from the same person within 30 days (F2) | 0.1% | 1% |
| Messages understood (60 examples) | 90% | 85% |

S30 ("talk that reads like people") is this check on the 30-day world. Forty lines from its dump, taken at even distances:

**Conversations**

- My mother always called spring the mending time.
- I had not heard that, Elm.
- We should talk again when our bellies are full, Dune.
- I sang all the way back from the river and nobody stopped me!
- Before first light I was out there. Where were you hiding?
- Everything here bites, stings or sinks.
- No sense fighting the season, Birch. You work with it.
- You believe anything anyone tells you, Ash.
- Look, most things shrink when you walk right up to them.
- Nowhere better than the grass near the Violet Tree on a day like this.
- Any real maker wouldn't need us to believe in it, Ash.
- Whichever way I sit, Dune, the wind puts the smoke in my eyes.
- I'll bring you a share of whatever the traps hold.
- Gulls got at the drying fish while you sat there watching.
- I'm going to wash the mud off before it dries on me.
- Sorry would change nothing, Fern, so I will not say it.

**Answers to the player**

- Who asks such things inside a person's head? I don't know where anything came from. I will keep doubting until the doubting stops being useful.
- I know my own worth, thank you. The knot in my chest just let go. What are you?
- All I wanted was for you to talk to me, not just warn me. I believe a bit, but I lean more on my own two hands.
- I'd rather you'd answered me than blessed me.
- Late or not, I'll keep this blessing close.
- Threaten me if you must, but you owe me an answer first. My faith is thin, and I will not pretend it is thicker.
- Let me get this straight. A maker who will not answer… I do not know what to do with that.
- Let me weigh that myself. I asked and asked, and when you finally speak, it's a rule.
- You want my prayers? You had them, and you never answered.
- So you heard me after all. That's all I wanted to know.
- It's just Ash. I have seen twenty-two winters.
- At the moment I'm sitting for a while.

**Reactions**

- I learned something today: stone tools. I know what it means.
- Let the day bring what it brings. Hunger sets the order.
- No one will teach me; I will find it. I am slow today.
- The faithful left by night for a new home.

**The Murmur**

- They will say the voice helped when you learned shelter. You remember it differently, Ash.
- You asked plainly, Fern: "Is there any warmth left anywhere out there?" A plain thing deserves a plain answer.
- A long dry spell coming, Fern. Your gut says so, and your gut has kept you alive.
- They will say the voice helped when you learned cooking. You remember it differently, Elm.

**Reasons for a decision**

- One should finish what one starts.
- The choice is mine to make.
- If I keep quiet and this is the tempter, the whole people will follow it.
- Let them hear our way before they hear anyone else's.

## 4. Gate, CI and release

The gate ran on a fresh clone of `da1d649` in 5 minutes:

| Check | Result | |
|---|---|---|
| `npm ci` | passed |  |
| `npm run sweep` | passed | 787 tracked files, 0 violation(s) |
| `npm run lint` | passed |  |
| `npm run typecheck` | passed |  |
| `npm test` | passed | 838 passed in 164 files |
| `npm run build` | passed |  |
| `npm run eco:check` | passed | 7298 written lines, 0 broken rules |
| `npm run e2e` | passed | 23 browser tests passed |
| `live.mjs` | passed | 6 of 6 checks ok |

| GitHub | Jobs | |
|---|---|---|
| `master` | verify success (8.1 min), image success (1.6 min), compose-smoke success (0.4 min) | [run 51169119014](https://github.com/Atvriders/quiet-heavens/actions/runs/51169119014) |
| `v1.3.0` | verify success (11.1 min), image success (0.7 min), compose-smoke success (0.5 min) | [run 51171694330](https://github.com/Atvriders/quiet-heavens/actions/runs/51171694330) |

The image `ghcr.io/atvriders/quiet-heavens:1.3.0` can be pulled without logging in. It exists for amd64 and arm64, and
both name version 1.3.0 and commit `a949104`. `latest` is the same image.

## 5. Blockers, known failures and contract requests

- Blocked steps: none.
- No check of the gate needed a second run.
- Contract requests in this round: none.

## 6. Not changed in this round

- The graphics. Codex redraws the world and the page in the next releases, so the screenshots in `docs/img` still show v1.2.0.
- Thoughts, memories of the older kinds of events, the chronicle and life stories still use the old text.
- 9 of the 20 discoveries and 15 of the 23 buildings can't happen in live play yet.
- An error inside one world still stops the server for all worlds.

The full list is in the findings of the round-3 review, under "For round 5".
