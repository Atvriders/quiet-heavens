# P7.4 Rematerialization — evidence

- `red.log` — the new/updated test files against `8a6420e`: 3 files failed
  (rematerialize + biography modules missing; chronicle era test expects
  BIOGRAPHY requests).
- `green.log` — lint, typecheck, sweep, full `npm test`: 467 tests / 87 files,
  all exit 0.
- `mutation-*.log` — 25/25 killed: cap bypass (no allocation cap), missing
  people.represented flag, belief components T/A/X, counts {10,10,10},
  conception from the Maker version, history memory tag, chief role, carver
  role, farmer role, hut spacing block, temple, idols, tomb bodyId, knowledge
  copy, awareness range, messenger id hand-over, messenger name preserved,
  BIOGRAPHY drain filter, BIOGRAPHY subjects/payload match, applyBiography
  lifeSummary, biography memory tag, template role sentence, template six cap,
  template Maker version, Eco engine BIOGRAPHY case.
- `wired.log` — modules, rematerialization steps, wiring, performance work,
  test-only flake fixes.

Tests (5 sim + 3 mind + updated chronicle era expectation):
- **S12 continued:** 6 founders, `runEra(500)` -> 50..300 living, full invariant
  sweep at day 0 then every day for 30 days (hourly steps with requests drained):
  household members exist + dead have deathTick, home huts exist, households and
  peoples exist, parents older than children, finite needs/traits/faith/T/A/X,
  lexicon words parse within the people's phonology; final alive ≤300 and
  ≥2 peoples. (~86 s, yields between days.)
- **Cap:** M seed 1 model pop >300 -> alive ≤300, every scaled people has
  represented=true and non-scaled false, peoples view carries the flag; small
  5-year era -> nobody scaled, no flag.
- **Beliefs/households/roles/memory:** 12 founders, half know the Maker, a
  Creator story held by one founder, `runEra(20)`: knowers have T=A=X=faith/100
  and counts {10,10,10} and conception = the Maker's words; non-knowers faith 0;
  every living person has ≥2 memory.write events incl. the Maker's words and a
  history tag, no writes for the dead; huts = households with builtTick and
  condition; one chief per people; BIOGRAPHY requests: one per living people,
  tier bulk, 1..6 subjects matching persons/payload keys, absent from the drain
  queue; a scripted BIOGRAPHY result sets lifeSummary, conception and a
  biography-tagged reflection memory.
- **Layout:** second rematerialize with temple + 2 idols + CARVING/FARMING +
  ancestor deity: 1 temple, 2 idol artifacts each bound to an idol deity with
  matching origin, a tomb whose bodyId is the ancestor, huts pairwise ≥3
  Chebyshev tiles apart, carver + farmer roles, knowledge copied, awareness in
  0..3.
- **Messenger:** chosen messenger survives a 10-year era as a living person with
  the same name, role 'messenger', age stays active (age.endTick null),
  belief.messenger {messengerId: self, status: 'follower'}, phonology ≥10
  consonants.
- **Template (mind):** schema-valid, 3 people, lifeSummary carries name/people/
  role/lineage, conception carries the Maker's words, every person's memories
  include the Maker's words, importance integers; 9 people capped at 6; no
  Maker story -> 'I have not heard the voice.' + 'no words of the Maker' memory;
  EcoEngine answers BIOGRAPHY with schema-valid keys.
- **Perf:** post-era 300-human world ~2.7 s/day (~1,650 ticks/s) after
  relationship/node/household/profile caches (see wired.log).
