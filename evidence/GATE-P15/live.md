# Round 4, played live on a real server

Version 2.1.1, Eco minds, one server, 49 seconds. Made by `round4/live.mjs`.

| Check | | Now | In v1.2.0 (Claude's measurements) |
|---|---|---|---|
| A first season: 8 founders, 60 days, nobody helps them | ok | day 60, 8 people alive, 10 pauses, 0 without a reason (Ash has worked out how to build a shelter. · Dune prayed to you. · Ash has worked out how to grow grain. · Fern has worked out how to make tools from stone.) | 20 of 64 alive; stopped 25 times in 29 days, without a reason |
| Talk while the world is paused | ok | an answer after 0.5 s, time passed: 0 ticks. "I thought someone was standing behind my shoulder. Good. Don't tell anyone, or it might stop." | no answer at all |
| Plain questions get plain answers | ok | Dune, 18 years old, says: "I was just having a thought of my own. They call me Dune…" "Eighteen. Some mornings it feels like more…" "Home is near the Violet Tree. I sleep better there than anywhere…" | "What is your name?" got "You came all this way to talk about nothing?" |
| An AI preset without a key | ok | an answer after 0.0 s. "If I answer, will you show yourself? I'm full. It doesn't happen every day." | nobody answers |
| The power goes out (kill -9), twice | ok | the server lives, the message has its one answer, 8 → 8 people, 3 of 3 people in a world that was never started | the server stops each time the world is played; new people are gone |
| A time skip of 60 years, then top speed for 20 s | ok | 168 → 167 people, 28 days lived; the longest wait for an answer 0.7 s; Pause 0.37 s, at worst 1.19 s | 6 days in 66 s; an answer took up to 9.4 s, Pause up to 39 s; most people die within weeks |
