# P6.4 Murmur chat and client — evidence

- `red.log` — client `render/murmur.test.ts`, server `creator/murmurChat.test.ts` and the P6.4 chat template test against `98fb15c`: fail (modules/export missing).
- `green.log` — full `npm test`: 421 tests / 76 files; lint, typecheck clean.
- `e2e.log` — full Playwright suite: 7 passed (new `e2e/world-murmur.spec.ts`: asleep → first Creator message → awake → whisper ripple visible → panel lists the whisper → Murmur thread reply in the Voice).
- `mutation.log` — 8/8 caught: no MURMUR_CHAT request, reply not emitted, creator message stays pending, no typing on, no typing off, Eco chat ignores Maker words, ripple alpha does not fade, reduced motion ignored.

Server test (2): a Murmur thread message creates priority-0 MURMUR_CHAT with creatorMessage/threadId/messageId/chatHistory; the running world applies the Eco reply → message row author 'murmur' kind 'reply', creator message delivered, thread pending 0, ledger row murmur.reply, WS typing on/off for humanId 'murmur' and a chat message; a human thread still creates REPLY and never MURMUR_CHAT.
Client tests (4): violet = 0x6b4fa3; ripple expands and fades; reduced motion keeps ripple/dissolve still and brief; dissolve fades without rippling.
Cloud: e2e uses eco preset; MURMUR_PLAN triggers on the tick after wake and the Eco plan places a whisper on the lowest-faith knower (the human just addressed).
