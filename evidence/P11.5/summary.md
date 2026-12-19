# P11.5 — Measure Eco honestly (C-ECO-R3 §8)

## Structural gate

- `npm run eco:check`: **exit 0** — corpus 5,968 fragments; dump records:
  CONVERSE_SCENE 1,804 · REFLECT 253 · REACT 165 · PLAN 216 · REPLY 30 · MURMUR_PLAN 90 · DECIDE 4 · CONVERSE_TURN 11 · CHRONICLE 1; **0 violations**, `CHECK-LINES OK`.
- `heldout-intents.test.ts` (locked held-out understanding): **3/3 passed** (34/34 = 100%, bar ≥ 85%).
- `quality.mjs --markdown evidence/P11.5/quality.md`: **overall PASS** (gated metrics: understanding intent fixtures, consistency, pacing).
- `quality.mjs` updated for C-ECO-R3 §8: repetition, variety, grounding and main-entity mention are measured and **reported, not gated**; the report marks them `reported`. The quality world follows Ash for 2 game days so the dump/samples include real CONVERSE_TURN lines (11).
- `fillChronicleFrame` now lowercases a common capitalized starter (`A`, `The`, …) when a chronicle frame places `, ; :` right before `{text}` (check-lines H8); names are untouched. This fixed the one H8 record violation (`…tells of Year 1: A lean to was built.`).

## Metrics as measured (seed 1, M, 30 days, 6 founders, 4 alive at end; 1,878 spoken lines; 0 invalid, 0 fallbacks)

| Metric | Value | Claude r3 baseline | Result |
| --- | --- | --- | --- |
| Repetition — per person | 4 repeats (3 people) | 4 | reported (not gated) |
| Repetition — anywhere | 42.07% (790/1,878) | 39% | reported (not gated) |
| Variety — distinct-2 | 0.401 (6,800/16,953 bigrams) | 0.39 | reported (not gated) |
| Grounding — conversation | 31% (1,815 lines) | 35% | reported (not gated) |
| Grounding — REPLYs | 16.7% (30 replies) | — | reported (not gated) |
| Understanding — intent fixtures | 100% (60/60) | — | PASS (≥85%) |
| Understanding — main entity mentioned | 26.7% (4/15) | — | reported (names-only echo, §4) |
| Consistency — Spearman | 0.983 (185 obs) | — | PASS (≥0.5) |
| Pacing — typingDelay on / off | 3,766 ms (113 chars, indicator true) / 555 ms | — | PASS / PASS |

What each shows and what it does not:
- **Repetition / variety**: numbers are close to Claude's baseline (per-person repeats equal; exact-repeat share +3 points; distinct-2 +0.01). They show that hand-written lines with the §5b scene shape and freshness still repeat copy-paste chunks; they do not show whether any given line is apt, and they are no longer gates.
- **Grounding** (31% vs 35%): hand-written lines name the listener/place less often; this is expected and reported only.
- **Main entity mention** (26.7%): the old metric expected concept words to be echoed; C-ECO-R3 §4 now echoes names only, so concept mentions are intentionally absent.
- **Intent fixtures 100%**: covers the 60 builder fixtures; the locked held-out 34/34 is the generalisation check.
- **Consistency 0.983**: stance tags track faith in this world; it is a construction-level sanity check, not a judgement of naturalness.
- **Pacing**: measured in a real browser against the production server; both modes pass.

## 40 samples

`evidence/P11.5/samples.md`: 15 conversation, 10 replies, 5 prayers, 5 whispers, 5 turns, each with its fragment ids. Read.

## Logs

`eco-check.log`, `quality.md`, `quality.json.log`, `heldout.log`, `full-test.log` (607 passed / 123 files), `lint.log`, `typecheck.log`, `sweep.log` (664 tracked, 0 violations).
