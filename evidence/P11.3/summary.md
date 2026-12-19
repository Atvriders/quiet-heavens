# P11.3 — Short, true replies (composer and situations)

- **Reply composer (`packages/mind/src/eco/engine.ts`) per C-ECO-R3 §4:**
  - a core (intent × contact) plus at most one of situation (when the speaker has one, p 0.5), echo (when the Creator's message names a person/landmark/place/deity), or follow-up (p 0.4), in that priority order;
  - optional opener first with p 0.35;
  - ≤ 3 sentences and ≤ 200 characters; optional parts are dropped whole until it fits — never clipped (`renderFragment` `noClip` for reply parts); `event`/`story_excerpt` slots are stripped from the reply view and REPLY memory/thought/insight/ground parts are never used;
  - `thought` comes from PLAN/thought; the reply's own hand-written words are the core memory; `conception` is the existing fixed belief line.
- **Situations (C-ECO-R3 §5):** `EcoWorldView.situation` (ext: r3) extracted from `payload.situation`; `featuresOf` exposes it so `when.situation` fragments match only that situation. The sim computes the speaker's most recent situation in `packages/sim/src/mind/situation.ts` and `createMindRequest` puts it on the payload (`enriched.situation`). All 8 situations are handled; witnessed_sign / servant / hunted read the ext: r3 fields that P12.2/P12.6 will populate.
- **Names-only entities (`features.ts`):** concept keywords are no longer echoed; `creatorEntitiesOf` only matches `entityPeople`, `entityLandmarks`, `entityPlaces`, `entityDeities` named in the message (`deliver.ts` now passes places and deities too).
- **Scene shape (C-ECO-R3 §5b):** opener p 0.6, closer p 0.5.
- **Freshness (C-ECO-R3 §5b):** `select.ts` people-use weight × 0.1 (was × 0.3); the server Eco path (`mindService.ts`) now tracks fragment ids per person/people for 30 days and passes `p:`/`people:` keys in `payload.recentFragments`.
- **Tests (red first, then green — 22 passed / 4 files):**
  - `reply.test.ts` (12 tests): shape (core + ≤1 extra + optional opener); ≤3 sentences & ≤200 chars never clipped; echo names only people/landmarks/places/deities; all 8 situations true and false; no memory/event/story text; first-contact core (and default when contact missing).
  - `scene.test.ts`: 1,000 seeded scenes — opener 61.6%, closer 49.5% (targets 0.6 / 0.5).
  - `select.test.ts`: people-used fragment scores × 0.1.
  - `packages/sim/src/mind/situation.test.ts` (8 tests): all 8 situations, recency, and the wired REPLY request payload (`payload.situation === 'marked'`).
- **30 quality-world replies:** saved in `replies.md` from the seed-1 30-day world after rebuilding; read. Echo lines now name only names ("It warms me that you would speak of food."/concept only if a real name — no concept echoes appear), replies are 1–3 short sentences, no memories pasted in.
- **Green suite:** full `npm test` 605 passed / 122 files; lint, typecheck, sweep (656 tracked, 0 violations) clean.
- Commands/logs: `green.log`, `full-test.log`, `lint.log`, `typecheck.log`, `sweep.log`, `red.log`.
