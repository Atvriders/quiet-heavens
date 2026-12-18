# P6.5 Eco Murmur — evidence

- `red.log` — `packages/mind/src/eco/murmur.test.ts` and `packages/sim/src/murmur/facts.test.ts` against `1ce5d16`: fail (modules missing).
- `green.log` — full `npm test`: 432 tests / 78 files; lint, typecheck clean.
- `validate.log` — `node scripts/eco/validate.mjs`: 2700 fragments, 46 REACT classes, phase-full clean.
- `mutation.log` — 9/9 caught: credit ignores achievement, silence ignores prayer, missing fact leaves placeholder, name slot not filled, chat ignores intent, achievement reads oldest, answered prayer counted, safety crisis not detected, forecast hint always null.

Tests (7 mind + 4 sim):
- **Real events:** ecoMurmurPlan with the corpus: credit whisper contains "learned FARMING" and silence contains "Please send rain" when the target has them; without them plain lines, no placeholder leak; every tactic × situation builds from its corpus cell.
- **Limits:** corpus fragments ≤ 20 words; across 25 seeds × 15 whispers: ≤ 30 words, never contain "murmur", never graphic, no placeholders/undefined/null.
- **MURMUR_CHAT:** all 40 (5 moods × 8 intents) cells reply from their own cell; same intent across moods yields ≥ 4 distinct replies, same mood across intents ≥ 6; deterministic; schema-valid.
- **Coverage:** validator phase-full clean; 8×4 whisper cells ≥ 4; 5×8 chat cells ≥ 2.
- **Sim facts:** latest achievement (newest, achievements only), latest open prayer (answered ignored), four situations, forecast hint, payload carries all of it.
