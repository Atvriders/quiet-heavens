# Contract change requests

Additive changes made during the run, each with the reason and the test that
pins it. Nothing here removes or reinterprets a locked number or formula.

| # | Phase | Change | Reason | Pinned by |
| --- | --- | --- | --- | --- |
| 1 | P3.4 | Stable prompt text keeps its digits (§1.2 etc.) | The compiler prompt quotes schema field names that contain digits; stripping them would change the locked text | `packages/mind/src/prompts.test.ts` golden files |
| 2 | P4.7 | `WorldSummary.vows: { noWonders, addressMode }` | The client must show "You vowed: no wonders." and disable miracle buttons | `packages/client/src/ui/WorldPage.tsx`, `e2e/world-creator.spec.ts` |
