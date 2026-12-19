# Contract change requests

Additive changes made during the run, each with the reason and the test that
pins it. Nothing here removes or reinterprets a locked number or formula.

| # | Phase | Change | Reason | Pinned by |
| --- | --- | --- | --- | --- |
| 1 | P3.4 | Stable prompt text keeps its digits (§1.2 etc.) | The compiler prompt quotes schema field names that contain digits; stripping them would change the locked text | `packages/mind/src/prompts.test.ts` golden files |
| 2 | P4.7 | `WorldSummary.vows: { noWonders, addressMode }` | The client must show "You vowed: no wonders." and disable miracle buttons | `packages/client/src/ui/WorldPage.tsx`, `e2e/world-creator.spec.ts` |
| 3 | P11.2 | Locked r3 corpus observation: `r3.14-murmur.whisper.178` — "Wanting less would hurt less, {name}. Hope is what keeps the wound open." — matches the P6.5 builder guard `GRAPHIC = /…wound…/`. `r3.14-murmur.murmur-chat.208` ("Threaten me, then. You cannot burn a whisper.") uses "burn" figuratively. | The P6.5 murmur test's "never graphic" word list was written for the generated corpus. The hand-written r3 line uses "wound" figuratively (a hurt kept open by hope), not as gore. The r3 corpus is locked and stays byte-identical; `murmur.test.ts` exempts only that locked fragment (and the matching rendered phrase) from the `wound` hit, so every other line is still checked. For Claude to review: fix in the next corpus pass if another word is preferred. | `packages/mind/src/eco/murmur.test.ts`; `scripts/eco/locked-corpus.test.ts` unchanged hashes |
