# P12.5 — A closed canon and rescue (C-CANON 3–4)

Implemented the closed canon, denouncement, p_follow penalty, witness incitement and rescue.

## What was built

- **Belief/state (ext: r3 C-CANON):** `BeliefState.voiceFinished`, `closedCanonStoryId`, `storyDevotions` (devotion to a story); `StoryState.messengerId` (set when a Creator message is delivered during an active age; old stories without it count as a dead messenger's); `WorldState.denouncements`; `MobState.rescuerIds`; `Human.status`/`statusSinceTick` (`free`/`servant`/`temple_servant`).
- **Closed canon:** `closedCanonStoryFor` checks a people's living adults: ≥ 60% hold a dead messenger's Creator story at fidelity ≥ 0.8, and an elder or priest has story devotion ≥ 0.6. `checkClosedCanon` sets `belief.voiceFinished = true` (and the closed story id) for all living members; runs at dawn after recitation, on each daily tick, and before preaching.
- **Denouncement:** when a new messenger preaches to a closed people, every elder of that people (not the speaker) gets DECIDE `denounce_messenger` with `denounceChance = clamp(0.3 + 0.4·pride + 0.2·devotion, 0, 0.95)` and options `denounce`/`keep_silent`; Eco branch implemented. Applying `denounce` emits `messenger_denounced {elderId, messengerId}`, records the denouncement, and makes `followChance` × 0.3 for listeners of that people toward that messenger for 60 days (then expires). One witness (a listener of that preaching, else any adult of the people) rolls p 0.3 on the social stream to INCITE a mob against the messenger.
- **Rescue:** when a mob forms against a messenger or follower, up to 3 people within 10 tiles who have affinity ≥ 30 to the target, or witnessed the target's verified truth (copy-check witness or co-witnessed sign), or are servants get DECIDE `rescue_messenger` (Eco p 0.15). Accepting pulls the target ≥ 5 tiles away (typically 12), emits `rescued {targetId, rescuerIds}` and disperses the mob with reason `target_gone`.
- **Tests:** 3 new tests in `canon.test.ts` (voiceFinished thresholds; elder denounces, p_follow ×0.3 for 60 days, witness incites; at most 3 rescuers, pull away, mob disperses `target_gone`) and S25 We already know in `s25.test.ts`; red first saved.

## Evidence

| Check | Result | Log |
| --- | --- | --- |
| Red first | 4 failed / 6 (3 new canon tests + S25; missing voiceFinished/incite/rescue) | `red.log` |
| Targeted green | 2 files passed, 6/6 tests | `green.log` |
| Full suite | 132 files passed, 634/634 tests | `full-test.log` |
| Typecheck | clean | `typecheck.log` |
| Lint | clean | `lint.log` |

## Notes / contract extensions

- `storyDevotions` + `storyDevotionOf`/`addStoryDevotion` model "devotion to that story" (no existing field carried it).
- `closedCanonStoryId` remembers the old story after the closed people's population changes (voiceFinished persists).
- Rescue witness truth uses `copyCheckLog` (from P12.4) and `signSeenLog` (P12.3); servants use the P12.6 status field added now.
- Mob rescue decisions are capped at 3 at creation; the accepted rescuer pulls the target and the mob disperses immediately with `target_gone`.
