# Round 4, played live on a real server

Version 1.3.0, Eco minds, one server, 49 seconds. Made by `round4/live.mjs`.

| Check | | Now | In v1.2.0 (Claude's measurements) |
|---|---|---|---|
| A first season: 8 founders, 60 days, nobody helps them | ok | day 60, 8 people alive, 9 pauses, 0 without a reason (Briar has worked out how to build a shelter. · Fern prayed to you. · Glen has worked out how to grow grain. · Fern has worked out how to make tools from stone.) | 20 of 64 alive; stopped 25 times in 29 days, without a reason |
| Talk while the world is paused | ok | an answer after 0.4 s, time passed: 0 ticks. "Well, this is new. Cheerful, if you can believe it." | no answer at all |
| Plain questions get plain answers | ok | Dune, 18 years old, says: "My heart jumped just now… Dune! It's nice to be asked." "I thought something had happened. Eighteen winters, if nobody has miscounted." "Near the Violet Tree. There's a roof, and it mostly keeps the rain out." | "What is your name?" got "You came all this way to talk about nothing?" |
| An AI preset without a key | ok | an answer after 0.1 s. "I looked up first, and then behind me. I'm full, and I mean to enjoy it." | nobody answers |
| The power goes out (kill -9), twice | ok | the server lives, the message has its one answer, 8 → 8 people, 3 of 3 people in a world that was never started | the server stops each time the world is played; new people are gone |
| A time skip of 60 years, then top speed for 20 s | ok | 178 → 178 people, 10 days lived; the longest wait for an answer 0.9 s; Pause 0.28 s, at worst 0.82 s | 6 days in 66 s; an answer took up to 9.4 s, Pause up to 39 s; most people die within weeks |
