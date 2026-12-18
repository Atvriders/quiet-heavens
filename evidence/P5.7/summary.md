# P5.7 Writing and inscriptions — evidence

Commits: `308f12c` P5.7: writing + "P5.7: test that the mind idea multiplies the discovery chance".

- `red.log` — writing.test.ts against the pre-P5.7 tree (`ced1f4e`): fails to load (writing modules missing).
- `green.log` — full `npm test`: 373 tests / 67 files pass; lint and typecheck clean.
- `mutation.log` — 5 of 5 caught: WRITE truncating the text, READ ignoring the WRITING requirement, READ marking the version unwritten, 117 glyphs, the mind idea carrying no multiplier.
- `wired.log` — the 4 writing.test.ts tests.

Tests (`packages/sim/src/writing/writing.test.ts`, 4):
- **S11:** a COUNTING messenger holding a 10-importance story and stone invents WRITING through the real `dailyTriggers` idle_office path (never without COUNTING); WRITE (18 ticks) makes a stele whose text equals the writer's version exactly and emits `inscription.made`; a WRITING reader's READ (1 tick) gives a version with `written: true` and fidelity equal to the inscription's (and the writer's); an outsider without WRITING cannot start READ, `readInscription` returns false and they get no version.
- A degraded copy (fidelity < 1) inscribed on a stele gives the reader exactly that fidelity.
- **Glyphs:** `glyphSetFor` gives 118 distinct glyphs, one per core concept, identical for the same seed/people and different for another people; another world with the same seed reproduces the script.
- **Idea multiplier:** WRITING arrives sooner with the mind `idea` (×5 chance) than without, with the same seed.

Implementation: `writing/{script,inscribe,read}.ts`; `ArtifactState.storyId`; WRITE requires WRITING + stone 4 (stele) or clay 2 (tablet); READ minStage child, requires WRITING + an inscription within 1; `receiveStory` lets a written version replace an equal-fidelity one; `dailyTriggers` wires the C-TECH WRITING trigger (story importance ≥ 8, messenger/priest/elder, idle with stone or clay).
