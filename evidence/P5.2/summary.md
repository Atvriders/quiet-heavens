# P5.2 Oral tradition — evidence

Commit: `703a3a9` P5.2: oral tradition.

- `red.log` — the new story tests + the updated Eco test run against the pre-P5.2 tree (worktree at `00db11b`): both files fail (story module missing, Eco retell test fails).
- `green.log` — full `npm test`: 343 tests / 62 files pass; lint, typecheck and sweep clean.
- `mutation.log` — 7 of 7 mutations caught:
  - M1 STOPWORDS no longer removed (fidelity fixtures)
  - M2 peer rate 0.9 → 0.8 (budget)
  - M3 Eco truncation index 0.618 → 0.5 (eco.test)
  - M4 a worse version replaces the better one (best-version test)
  - M5 RETELL output not cut to the budget (online cut test)
  - M6 evening tales chance 0.25 → 0.5 (statistical rate test)
  - M7 Memory decay ignored in the budget (S7 decay-off test)
- `wired.log` — TELL_STORY through the action table completes into a RETELL request for the listeners within 3 with the C-STORY budget; a CONVERSE_SCENE outcome with `storyTold` gives the listener the deterministic-truncated version without a RETELL call and emits the `story.retold` event + story memory.

Tests in `packages/sim/src/story/story.test.ts` (16) and `packages/mind/src/eco/eco.test.ts` (+2):
- Fidelity: identical = 1; 10-word paraphrase hand-computed F = 4/5 = 0.8 (content sizes 5 and 7 asserted); stemming eating→eat, walked→walk, roads→road, sing unchanged.
- Budget: 20-word version → 14 for a one-generation-younger listener, 18 for a peer, 20 with Memory decay off, minimum 5; same-generation listener 15+ years younger counts as one generation down; grandchild direct = ceil(W×0.49) = via-parent result for W=20.
- S7 (fidelity part, Eco): a 23-word Creator message across three tellings — generation 3 fidelity **observed 0.40** (pinned `toBeCloseTo(0.4)`, inside C-STORY's 0.49 ± 0.15); with Memory decay off fidelity stays 1.0 and the text is unchanged.
- Online RETELL: 30-word output cut to the listener's 12-word budget; `fromId` recorded.
- Best version kept: poor copy → full version replaces → later worse version does not replace, but a `story` memory is written.
- Evening tales habit (C-HABITS): registered; fires 0.25 ± 3σ per check at a lit fire in 18:00–21:00 with a listener who needs the story; silent with no needy listener or outside the window.
- Eco engine retell: deterministic truncation (remove index floor(len×0.618) until budget) matches a hand-computed 20→14 removal sequence; short versions untouched.

Implementation notes:
- `packages/sim/src/story/{fidelity,retell,stories}.ts`: STOPWORDS + content() + F; retellRate/retellBudget/deterministicTruncate/cutToBudget; receiveStory (best version kept, story memory, `story.retold` event), listenersFor, bestStoryForListener, bestStoryToTell, tellStoryDirect, requestRetell, applyRetellText.
- `StoryState` gained `importance: number` (internal; Creator stories 10) for the C-HABITS gates (≥6 tales, ≥8 scribing). Origin story versions now record the holder's own `generation`.
- `applyRetell` in `sim/src/mind/apply.ts` now applies to the listener(s) (not the teller) via `applyRetellText`; `applyScene` handles `storyTold` via `tellStoryDirect`.
- `humans/actions.ts`: TELL_STORY completion → `requestRetell`. `humans/habits.ts`: `evening_tales` registered (window 18:00–21:00, lit fire within 2, needy listener within 3, chance 0.25).
- `mind/src/eco/engine.ts`: Eco RETELL is the C-STORY deterministic truncation.
- `sim.views.stories()` now maps the story state to `StoryView`.
- Habit registry pin in `humans.test.ts` updated to include `evening_tales`.
