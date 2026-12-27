# Round 4, played live on a real server

Version 2.0.0, Eco minds, one server, 48 seconds. Made by `round4/live.mjs`.

| Check | | Now | In v1.2.0 (Claude's measurements) |
|---|---|---|---|
| A first season: 8 founders, 60 days, nobody helps them | ok | day 60, 8 people alive, 14 pauses, 0 without a reason (Fern has worked out how to build a shelter. · Heath has noticed the same sign in the world and wonders about it. · Fern has worked out how to weave baskets. · Fern prayed to you.) | 20 of 64 alive; stopped 25 times in 29 days, without a reason |
| Talk while the world is paused | ok | an answer after 0.4 s, time passed: 0 ticks. "You're close, and you have no footsteps. It's been a good day, and I'm not afraid to say so." | no answer at all |
| Plain questions get plain answers | ok | Dune, 18 years old, says: "Let me get my hand off my mouth… Dune. Was that the wrong answer?" "Eighteen. Some mornings it feels like more." "We have a roof near the Violet Tree. Were you expecting something else?" | "What is your name?" got "You came all this way to talk about nothing?" |
| An AI preset without a key | ok | an answer after 0.1 s. "Are you talking to me? No hunger today. My hands did well." | nobody answers |
| The power goes out (kill -9), twice | ok | the server lives, the message has its one answer, 8 → 8 people, 3 of 3 people in a world that was never started | the server stops each time the world is played; new people are gone |
| A time skip of 60 years, then top speed for 20 s | ok | 170 → 170 people, 29 days lived; the longest wait for an answer 0.9 s; Pause 0.30 s, at worst 1.06 s | 6 days in 66 s; an answer took up to 9.4 s, Pause up to 39 s; most people die within weeks |
