# P5.9 Eco culture voice — evidence

- `red.log` — `packages/mind/src/eco/culture.test.ts` against the pre-P5.9 tree (`813e3a2`): fails to load (`./retell.js` missing).
- `green.log` — full `npm test`: 389 tests / 69 files pass; lint, typecheck, sweep clean.
- `green-culture.log` — the 10 new culture tests: idol talk rate 73%, messenger 48%, prophecy 87% (all ≥ 30%); RETELL paraphrase adds no content word; mob lines name real target/defender; naming glosses per name kind; C-ECO coverage.
- `validate.log` — `node scripts/eco/validate.mjs`: 2460 fragments, 46 REACT classes, phase-full clean (was 2238 before; PROGRESS notes the ≥3000 total completes with the P6.5 and P7.8 corpora).
- `mutation.log` — 8/8 caught: RETELL skipping truncation, RETELL adding a content word, hotTopics always empty, hot topic never placed first, messenger role ignored, mob `says` dropped, targetName slot ignored, naming gloss constant.
- `wired.log` — corpus files, engine and sim wiring.

Tests (`packages/mind/src/eco/culture.test.ts`, 10):
- **RETELL:** every corpus swap has both sides in STOPWORDS (≥ 8 swaps, paraphrase fires); across 100 runs over four teller texts, content(output) ⊆ content(teller), word count unchanged, fidelity 1 with no truncation; with budget 12 fidelity equals pure truncation's fidelity (fidelity falls only through truncation).
- **Relevant topics:** 60 evening CONVERSE_SCENE runs each: idol-today (memory "Someone carved a figure by the meadow today.") 73%; messenger (role) 48%; prophecy-today (memory "A prophecy was spoken by the fire today.") 87% — all ≥ 30%; stale memories ignored; payload hotTopics carried.
- **Mobs:** 12 join_mob DECIDEs name the real target ('Cedar'); 12 defend_mob DECIDEs name the real defender ('Oren'); no placeholders.
- **Coverage:** phase-full validator clean; 7 new topics × 3 stance bands ≥ 6 beats; 8 culture event classes × 4 profile groups ≥ 3 REACT memories; joins/defends DECIDE lines ≥ 4 each; NAME glosses come from naming.yaml for all four name kinds.
