# P9.2 C-ECO quality measurement — three recorded corpus-growth rounds

Measured with `node scripts/eco/quality.mjs --markdown evidence/P9.2/quality-*.md`
on 2026-12-18 after scene-r2 had 1,568 written fragments (1,104 grounded beats/responses
added in the corpus), then two recorded growth rounds of 30 new original lines each:
- Attempt 1 — `quality-attempt1.log`, 4,606 total corpus fragments:
  distinct-2 **0.095** (2,611 / 27,513 bigrams); repetition **8** per-person repeats
  across 5 people, **23.95%** repeated anywhere; grounding **79.0%** conversation /
  **100%** replies (PASS); understanding **100%** (PASS); consistency **0.982**
  (PASS); pacing **3880 ms** on / **528 ms** off (PASS).
- Attempt 2 — `quality-attempt2.log`, 4,636 total corpus fragments (growth round 2,
  30 new lines): distinct-2 **0.097** (2,660 / 27,498); repetition **8** per-person,
  **24.86%** anywhere; grounding **79.4%** conversation / **100%** replies (PASS).
- Attempt 3 — `quality-attempt3.log`, 4,666 total corpus fragments (growth round 3,
  30 new lines): distinct-2 **0.099** (2,707 / 27,343); repetition **10** per-person
  repeats across 6 people, **25.16%** anywhere; grounding **78.6%** conversation /
  **100%** replies (PASS); understanding **100%** (PASS); consistency **0.981**
  (PASS); pacing **3871 ms** on / **485 ms** off (PASS).

**Known failure (C-ECO-R2 §4, after 3 recorded growth rounds):** distinct-2 remains
&lt; 0.6 at **0.099**; repetition also remains above the unchanged threshold
(10 per-person repeats, 25.16% repeated anywhere). Grounding, understanding,
consistency and pacing pass. No displayed text was changed to alter a metric;
the measured values are reported honestly in the quality report.
