# P12.7 — The ship, the tablet, client and prompts

Implemented C-STRUCTURES ext r3, mapped the round-3 corpus classes/decisions, surfaced the new systems in the client, and added the seeded kingdom e2e.

## What was built

- **Ship (C-STRUCTURES):** `STRUCTURE_DEFS.ship` requires CARVING + RAFT, costs wood 80 + reeds 20, work 240 builder-ticks (multi-builder through the existing BUILD/stint path), decays 0.05%/day, and is built on dry land (`beginShelter` chooses it when both knowledges/materials are present and the tile is not water). Completing it emits the usual `structure.built`; `shipsDaily`/`waterReachesTile` sets `floating` and `capacity = 30` once water reaches its tile, exposed as `StructureView.floating/capacity`; REACT class `ship_built`.
- **Tablet (C-STRUCTURES):** `STRUCTURE_DEFS.tablet` aligned to clay 2, work 6, decay 0.02%/day; portable tablet artifacts get `condition = 100` on `copyInscription` and `artifactDecayDaily` applies 0.02%/day; `COPY` remains clay 2 / work 6 from P12.4.
- **Corpus wiring:** `EVENT_CLASSES` gains the 11 round-3 classes ahead of older classes (`sign_seen`, `herald_idea`, `recitation`, `copy_error_found`, `messenger_denounced`, `missionary_preached`, `taken_to_serve`, `made_servants`, `household_punished`, `rescued`, `ship_built`), with `extractFeatures` honouring `payload.eventClass`; `CHRONICLE_EVENT_TYPES` gains the same 11. `salienceFor`/`reactionTriggers` create REACT requests for the r3 events with their classes; `recordPublicEvents` records their public chronicle frames; `quality.mjs` injects one real REACT per r3 class, one DECIDE reason per mapped decision and one CHRONICLE over the r3 frames, so `eco:check` proves the locked r3 lines. DECIDE reasons select the six r3 decision fragments via `extra.decision`; `make_servants`/`hunt_fugitive` keep profile reasons. CHRONICLE `{people}` slots are filled and recorded for provenance.
- **Prompts:** all eight P-DECIDE r3 rows are wired (exact question/option payloads from the P12.3/P12.5/P12.6 sim decisions; e.g. `denounce/listen/say_nothing`, `rescue/stay_back`, `make_servants/leave_them`, `take/let_it_pass`, `send/let_them_be`, `hunt/ignore`, `hide/refuse`, `act/ignore`).
- **Server/views:** Ledger rows for every round-3 event (plus ship `structure.built`), Chronicle panel shows the r3 acts, `GET /api/worlds/:id/hunts` (read-only; added to the vows route allow-list), `HuntView`, `PeopleView.kingdom {kingId, kingName, divineRight, foundedTick}`, `HumanDetail.status/servantToKingdomId/servantUntilTick/kingdom`; test-only `POST /api/test/worlds/:id/kingdom-setup` under `NODE_ENV=test`.
- **Client:** ship + tablet map pins (`PinKind` adds `ship`/`tablet`, glyphs/colours; ship structure sprite), Peoples shows `kingdom of {name} · king {kingName}`, Inspector shows `servant` / `temple servant` status and kingdom, Messenger panel polls and shows active/ended hunt states (`data-testid="hunt-state"`), Chronicle reader lists r3 acts; e2e `world-kingdom.spec.ts` (seeded world; axe on new panels).
- **Tests:** `packages/sim/src/build/structures.test.ts` (exact requested names), `packages/mind/src/eco/round3.test.ts`, `e2e/world-kingdom.spec.ts`.

## Evidence

| Check | Result | Log |
| --- | --- | --- |
| Red first | structures.test 2 failed / 2 (missing ship def + shipsDaily) | `red.log` |
| Targeted green | structures 2/2; round3 corpus tests 4/4; kingdom e2e 2 passed (setup + spec) | `green.log`, `e2e.log` |
| Locked readability | 3 passed (setup + 1280x800 + 1440x900) | `readability.log` |
| Full suite | 138 files passed, 648/648 tests | `full-test.log` |
| Typecheck | clean | `typecheck.log` |
| Lint | clean | `lint.log` |
| eco:check | CHECK-LINES OK, 0 violations; dump includes r3 REACT line/memory 11 each, r3 DECIDE reasons 6, r3 CHRONICLE frame | `eco-check.log` |

## Notes / contract extensions

- Additive only (ext: r3): `StructureView.floating?/capacity?`; `artifacts[].condition?`; `PinKind` adds `ship`/`tablet`; `PeopleView.kingdom?`; `HumanDetail.status?/servantToKingdomId?/servantUntilTick?/kingdom?`; `HuntView` + `GET /api/worlds/:id/hunts`; `ChronicleEventInput.people?` for `{people}` slots. No locked file or threshold was edited (locked cmp: 0 diffs).
- `beginShelter` chooses a ship only when CARVING+RAFT and the full wood/reeds cost are present on a dry tile, so ordinary shelter behaviour is unchanged.
- `eco:check` remains the locked checker invocation (`--require ...REACT,DECIDE,CHRONICLE`); r3 line coverage is proven by the provenance dump records for the r3 fragments.
