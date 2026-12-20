# P12.2 — Signs (C-SIGNS)

## Red first

`evidence/P12.2/red.log` — 5 new tests failed before the code:

- `signs.test.ts` 4 tests failed (the four scenarios below);
- `s22.test.ts` 1 test failed (move returned 404: route missing).

## Implemented

- **Contracts (additive, ext: r3):** `SignObjectView { kind: 'artifact' |
  'node'; id; x; y; label; facts }`; `sign.moved` added to
  `LEDGER_EVENT_TYPES` (the event itself was already added in P12.1's round-3
  event union).
- **Sim (`creator/signs.ts`):**
  - `listMovableSigns`: idols, inscribed steles/tablets (with text, storyId or
    a fact), stone nodes with a hidden fact; labels and facts included.
  - `moveSign` / `Sim.moveSign`: refuses `vow_no_wonders` (403), bad
    destinations (not land/shallows), unknown objects, no-history objects,
    living persons and carried relics, each with its own code; moves the
    object in place (facts, stories and ids kept), invalidates the node
    spatial grid (`invalidateNodeGrid`) for a moved node, emits
    `sign.moved {objectId, fromX, fromY, toX, toY}`, records one
    `intervention.counted {kind: 'sign', refId: objectId}` and returns the
    event batch.
  - Recognition within 3 tiles: knowers (saw it before, hold the object's
    story, or know a fact/flaw via `knownFactIds` / `pendingFacts`) get REACT
    `sign_seen` salience 9 with eventText "The old … moved in the night…",
    a memory.write importance 9 and a `signSeenLog` entry (feeds the
    `witnessed_sign` situation); those who prayed for a sign in the last 30
    days (`sign`/`omen`/`token`/`proof`/`prove`/`show me|us`) or hold a
    creator story get trustInVoice +0.3 and faith +10; awareness ≥ 1 gains +1
    (max 3, `awareness.changed` emitted). Strangers within 3 get only REACT
    salience 3 with "A stone where none was.".
  - `signsDaily` records `seenSigns` for people standing within 3 of movable
    objects (daily and just before a move).
  - State extensions: `WorldState.signSeenLog`, `Human.seenSigns`,
    `BeliefState.knownFactIds` (filled when a fact is told in
    `deliverCreatorMessage`); snapshot normalizes `signSeenLog`.
- **Server:** `GET /api/worlds/:id/signs` (movable objects for the UI) and
  `POST /api/worlds/:id/signs {objectId, x, y, kind?}` → 201; optional `kind`
  (`artifact|node|relic|human`) disambiguates colliding ids and gives clear
  refusals; without `kind` the contract body resolves artifact → stone node →
  living person → carried relic. `WorldRunner.recordEvents` writes Ledger rows
  for `sign.moved` (`a sign moved: (x, y) → (x, y)`) beside the
  `intervention.counted` row. Route allow-list updated in `vows.test.ts`.
- **Client:** new **Signs** button (`open-signs`, placed early in the toolbar)
  and `SignsPanel` listing movable objects (`GET /signs`); picking one opens
  the new `ObjectInspector` aside with its label, position, facts/story and a
  **Move this** button (disabled with "You vowed: no wonders." when the vow is
  on). **Move this** enters destination mode; a click on the map (tile or a
  person's tile) sets the destination; **Confirm move** posts `/signs` and
  refreshes pins. The Ledger shows the `sign.moved` row when opened.
- **Tests:** `packages/server/src/creator/signs.test.ts` (4 tests: refusals,
  facts/stories kept, recognition/bonuses/awareness, stranger sees only a
  stone); `packages/server/src/world/s22.test.ts` (S22 The moved stone);
  `e2e/world-culture.spec.ts` extended to move the culture-setup idol through
  Signs → Object inspector → Move this → tile click → Confirm move → Ledger
  `sign.moved`.

## Green

- Targeted: 5/5 passed (`evidence/P12.2/green.log`).
- Full suite: **619 passed / 127 files** (`evidence/P12.2/full-test.log`).
- `npm run typecheck` exit 0; `npm run lint` exit 0.
- E2E `world-culture.spec.ts`: 2 passed (setup + culture, 36.7 s)
  (`evidence/P12.2/e2e.log`; includes the Signs move and axe on the culture
  panels).

## Notes / follow-ups

- No ground relics exist in the state model yet (relics live in inventories);
  a carried relic id is refused with `sign_carried`, which matches the review
  focus "someone is carrying: the API refuses with a reason".
- `sign_seen` corpus mapping (eventText → eventClass) lands in P12.7; the
  sim already sends `eventClass: 'sign_seen'` in the REACT payload and the
  text "The old … moved in the night. It stands here now.".
