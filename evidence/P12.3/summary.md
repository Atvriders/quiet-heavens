# P12.3 — The Herald (C-HERALD)

Implemented C-HERALD end to end.

## What was built

- **Contracts:** `HeraldView`; `herald.dissolved {targetId}`; RNG streams `herald` and `groups` (ext: r3 C-HERALD/C-KINGDOM).
- **Sim:** `creator/herald.ts` — creation once per world and only where wonders are allowed; one idea per night delivered at 22:00 (`tick % 144 === 96`); perception formula
  `clamp(0.3 + 0.3·curiosity + 0.2·[low need or low mood] + 0.2·(1 − pressure/100), 0.05, 0.95)` rolled on the `herald` stream; dissolved ideas leave no memory/request; perceived ideas write an intrusive memory (importance 7, exact `An idea came in the night: <text>`, no people) and inject `An idea came to you in the night` into the next request; Eco `accept_idea` chance
  `clamp(0.2 + 0.3·curiosity + 0.2·influence + 0.2·[parsable action], 0, 0.9)`; `parseIdeaCommand` reads plain instructions (e.g. "Gather wood by the river." → GATHER_WOOD, "Think about the clouds." → null); accepted ideas prepend one template plan step with a reason mentioning the idea.
- **Murmur:** MURMUR_CHAT payload carries `heraldKnown`; when true the Murmur answers with greeting lines for its current mood.
- **Prompts:** context includes `An idea came to you in the night: "<text>"` when `payload.heraldIdea` is present; DECIDE accept_idea question is `An idea came to you in the night: '<text>'. Will you act on it?` with options `act`/`ignore`.
- **Server:** `GET/POST /api/worlds/:id/herald` (create; give idea with `herald_idea_pending`, `herald_bad_target`, `herald_bad_idea`, `herald_idea_too_long`, `herald_not_created`, `vow_no_wonders`, `herald_exists`); Ledger rows for `herald.created`, `herald.delivered`, `herald.dissolved`, plus `intervention.counted` (`herald` on creation, `herald_idea` on delivery); summarized interventions count.
- **Client:** Herald panel (`open-herald`, make the Herald, pick a living person, 20-word idea, pending/last status) and a dim waiting light on the map at the pending target (`data-testid="herald-light"`); axe clean.
- **Contracts note:** `herald.dissolved` was required by C-HERALD but was omitted from the 15 round-3 event names; recorded as an additive ext r3 event (and in Ledger types). RNG streams `herald`/`groups` are additive.

## Evidence

| Check | Result | Log |
| --- | --- | --- |
| Red first (8 new tests) | 2 files failed, 8 tests failed / 8 (404 routes, missing mechanics) | `red.log` |
| Targeted green | 2 files passed, 8/8 tests | `green.log` |
| Full suite | 129 files passed, 627/627 tests | `full-test.log` |
| Typecheck | clean | `typecheck.log` |
| Lint | clean | `lint.log` |
| E2E | herald 2 passed (setup + herald); creator + culture 3 passed | `e2e.log` |
| Screenshot | Herald panel + waiting light (`evidence/P12.3/herald.png`) viewed | `herald.png` |

## Tests added

- `packages/server/src/creator/herald.test.ts` (7): creation once/only with wonders; one idea per night at 22:00 with exact text and 20-word limit; perception formula/clamp/stream isolation; intrusive memory + next request prompt; Eco accept_idea plan intention (accept and ignore); Murmur chat knows; Herald panel API + interventions count.
- `packages/server/src/world/s23.test.ts` (1): S23 The light that waits — creation, delivery, memory, DECIDE accept, Eco act, plan step, Murmur heraldKnown, interventions 2, Ledger rows, DB events.
- `e2e/world-herald.spec.ts`: Herald panel, idea, waiting light, axe and screenshot.
