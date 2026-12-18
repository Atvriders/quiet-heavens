# P10.5 Relics (C-RELICS)

## What changed
- Contracts: `RelicInfo` (`kind: 'stone' | 'tool'`, `label`, `storyId`, `giverId`, `holders`) on inventory slots in `HumanDetail`.
- Sim state/model: inventory slot `id`/`relic`, `ArtifactState.chipTaken`, `EraAggregate.relics`, `relic` counter.
- `packages/sim/src/items/relics.ts`: stone chips (first follower within 6, Eco p0.9 (life stream), `a chip of the {object kind}`, linked story) on artifact break (`BREAK`), burning (standalone BURN and persecuted structure burn), or exodus abandonment (`relicsLeftByExodus`, marks `chipTaken`); parting tools at exodus departure and parent deathbed (most-used tool, Eco p0.5 (life stream), `{giver}'s {tool}`, holders grow); death passes existing relics to closest living kin (partner → child → parent → sibling) with holders growing.
- Story hooks: `tellStoryDirect`/`applyRetellText` keep fidelity and full text when the teller holds a relic for the story; `holdsRelic` recant −0.2 already wired in P10.3.
- Era: `convert.ts` aggregates relic counts per story and `rematerialize.ts` restores relic slots round-robin with new ids.
- Inspector `humanDetail` exposes relic info; `relic.made` emitted for each new relic.

## Tests
- Red-first: first run failed on no-relic fidelity assertion (repeated test text kept fidelity 1); log `evidence/P10.5/P10.5-tests-red.log`.
- `relics.test.ts` 5 tests: burned/abandoned chip to first follower within 6 (and none >6, inspector API), parent parting/deathbed tool, holder retelling fidelity/text preservation vs ordinary truncation, closest-kin passing at death, era fast-forward relic counts per people.
- `s20.test.ts` 1 test: S20 Keepsake — burned stele chips; 3 retellings fidelity 1/text unchanged; chip passes to partner kin at death.
- Mutation: `hasRelicForStory` forced false failed both fidelity tests; restored green (`evidence/P10.5/mutation-fidelity.log`).
- Full suite 570 passed / 112 files; typecheck/lint/build green; `eco:check` 4,762 fragments, 0 violations.
