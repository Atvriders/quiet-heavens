# P12.4 — Recitation and copies (C-CANON 1–2)

Implemented recitation at dawn, tablet copies and checking.

## What was built

- **Contracts/state:** actions `COPY` and `CHECK_COPY` (ext: r3 C-CANON); `ArtifactState.copyOfArtifactId` and `.fidelity`; `SettlementState.lastRecitationDay`; `WorldState.copyCheckLog` (checker, tablet, tick, witness ids — groundwork for C-CANON 4).
- **Recitation (C-CANON 1):** at each dawn (`tick % 144 === 0`) every settlement with an inscribed stele of a dead messenger's/Creator message gathers adults within 10 tiles (p 0.5 each, deterministic on the utility stream); attendees' fidelity for the story is set to 1.0; emits `recitation {settlementId, storyId, attendeeIds}` at most once per settlement per day; day tracked in `SettlementState.lastRecitationDay`.
- **Copies (C-CANON 2):** `COPY` action (adult, WRITING, clay 2, work 6, inscription within 2 tiles) produces a `tablet` artifact whose text drops/swaps words deterministically (C-STORY removal index `floor(len·0.618)` plus one neighbouring swap unless very diligent). Fidelity is
  `f = clamp(parent fidelity − 0.03 − 0.05·(1 − diligence), 0, 1)` stored on the artifact and used by READ.
  `CHECK_COPY` (adult, WRITING, work 6) compares a copy tablet with its original within 2 tiles: if they differ, emits `copy_error_found {checkerId, tabletId}`, checker curiosity +0.05, respect +5 from witnesses within 10 tiles, tablet corrected to 1.0 and original text; a clean check emits nothing (no events, no changes).
- **Era (S24 part):** rematerialization now preserves a people's Creator-story stele (and its story) across an era: the stele is restored near the settlement and every new member holds the stele's words at its fidelity (1.0 for a faithful stele), so fidelity stays 1.0 across generations; `hasInscription` remains true in the era model. Dawn recitation continues after the era.
- **Prompts:** the COMPILE golden contains the two new action kinds; golden updated (only COMPILE changed).
- **Tests:** `canon.test.ts` (2 tests) and `s24.test.ts` (S24 Dawn reading, including 3 × 20-year eras); red first saved.

## Evidence

| Check | Result | Log |
| --- | --- | --- |
| Red first (3 new tests) | 3 failed / 3 (no recitation event, COPY refused) | `red.log` |
| Targeted green | 2 files passed, 3/3 tests | `green.log` |
| Full suite | 131 files passed, 630/630 tests | `full-test.log` |
| Typecheck | clean | `typecheck.log` |
| Lint | clean | `lint.log` |

## Notes / contract extensions

- `COPY`/`CHECK_COPY` are additive action kinds; prompt golden COMPILE updated for the new action list (docs contract lists tablet work 6 + COPY; CHECK_COPY has no table row, given same work 6 / adult / WRITING / range 2).
- `ArtifactState.fidelity`/`copyOfArtifactId`, `SettlementState.lastRecitationDay`, `WorldState.copyCheckLog` are additive (ext: r3 C-CANON).
- Era rematerialization now restores Creator-story steles; existing era tests stayed green.
