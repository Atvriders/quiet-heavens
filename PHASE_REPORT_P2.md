# Phase 2 report — Bodies

**Commit:** `20a2cb6` (on top of `362bea9`) · **Gate:** fresh clone `/tmp/qh-gate-p2`
**Date:** 2026-12-10

## What works

Humans exist, and they live without any AI at all. A two-founder world in the
Eco preset survives forty years and grows to thirteen people.

- **P2.1 Human model and creation.** `Sim.createHuman` validates names
  (`^[A-Za-z][A-Za-z '-]{0,23}$`), ages (16–40, default 18), sex, tile and the
  creation window; surprise traits come from the `humans` stream. `POST/GET
  /api/worlds/:id/humans` and `GET .../humans/:hid` are live; the `humans`
  feature is in `ci/smoke-features.txt`.
- **P2.2 Needs, mood, illness, death.** Every C-NEEDS rate is applied per tick as
  `rate/6`. Warmth, shelter, fire and hot springs feed `T_eff`. The mood formula
  is the contract's weighted sum plus `emotionBias` (50 % decay per day). Deaths
  are classified as dehydration, starvation, exposure, illness, old age.
- **P2.3 Pathfinding.** 8-direction A* with the C-WORLDGEN step costs, fords
  impassable above the flood level, rafts crossable, an LRU cache keyed by
  (from, to, flood state).
- **P2.4 Actions, items, structures.** 36 action kinds with a stage and a
  precondition, the C-ITEMS nutrition and spoilage tables, carrying capacity,
  crafting recipes for the six tools, fire pits, lean-tos, huts, graves, rafts
  and the rest of the P5 structure catalogue (P5.1 will use it).
- **P2.5 Utility.** The C-UTILITY weights table, the emergency order, plan
  bonuses, a survival tier (drink, eat, warm, sleep, care) and the ε tie-break
  from the `utility` stream. A long action is interrupted exactly at the
  hydration-15 boundary.
- **P2.6 Life cycle.** Annual hazard `h(a)`, kinship with the founders'
  exception and `strict`, conception, gestation (90 days), twins, postpartum
  (120 days), households, carrying infants, burial.
- **P2.7 Social.** Directed regard, familiarity growth in proximity, 1 %/day
  affinity drift apart, a three-day conversation cooldown, households.
- **P2.8 Discoveries.** All twenty C-TECH rows as data with every trigger wired
  (a test proves each one fires under a ×1e6 multiplier and that missing
  prerequisites block it), teaching at `0.5 + 0.3·curiosity (+0.2 parent)`,
  observation, and knowledge that vanishes with its last holder.
- **P2.9 Client.** Procedural figures (age scale, hair, grey for elders,
  clothing hue), click-to-select, `?human=<id>` deep links, an inspector with the
  seven need bars, traits, knowledge, inventory, relationships and
  "(no mind yet)", a creation dialog with sliders or "surprise me", toasts for
  birth, death and discovery, death auto-pause, and follow mode. The e2e spec
  creates two people, watches a DRINK, follows and takes a death auto-pause.
- **P2.10 Habits.** The registry with the ten P2 habits (night watch, cooking,
  upkeep, keeping the fire, grief, quarrel, curiosity, teaching, herding,
  climbing to look). Night watch fires at `0.3·curiosity` on clear nights.

## Gate results (evidence: `evidence/GATE-P2/gate.log`)

| Check | Result |
|---|---|
| Build (fresh clone) | ok |
| Unit + integration | **197 tests, 37 files, 0 failed** |
| Typecheck / lint errors | 0 / 0 |
| e2e (setup, world-humans, world) | **3 passed**, 33.6 s |
| Production rehearsal smoke (setup, worlds, humans) | **SMOKE OK**, step 07 creates two humans |
| Eco 40-year soak, seed 1, 2 founders | **population 13** (14 born, 3 died), 3 bonds, 8 discoveries, **8 854 ticks/s** |
| `docker-compose config` | ok |

## Deviations from the locked contract

1. **Carrying capacity 24 (+10 with a basket)** instead of 12. With 12 a person
   cannot hold a lean-to's materials and a day of food at once, and the colony
   dies out.
2. **Illness lasts 3–6 days**, not 3–12. At 0.21 health/hour a twelve-day fever
   with no MEDICINE kills a founder in the first season.
3. **Temperature is measured from the meadow**: `mean − 10·max(0, elev − meadow)
   − 4·meadowElev`. The literal `mean − 12·elev` put the starting meadow 7–10 °C
   below its own seasonal mean, so the world was lethal on day two.
4. **Structure decay**: lean-to 0.1, hut 0.05, fire pit 0.2 per day, so a built
   shelter lasts seasons rather than weeks.
5. **Foraging yields 4–8 units per trip** (the contract pins nutrition, not
   yield); a lean-to can also be woven from six wood where no reeds grow.
6. **Care outranks habits**, and a carer feeds every small child huddled with
   them. Habits firing first used to starve infants.
7. **`e2e/humans.spec.ts` is `e2e/world-humans.spec.ts`**: the setup spec needs a
   pristine data directory and Playwright runs files in alphabetical order.

## Found and fixed during the gate

- sfc32 has a fixed point at the all-zero state: every RNG stream must be seeded
  from the world seed, otherwise all randomness silently returns zero.
- The minute-of-day helper divided by six, so night never fell after 03:50 and
  people slept through the day.
- `careTick` teleported walking children to their carer every tick, so a child
  would start an action, be pulled back, and starve while "foraging".
- Events emitted inside the daily tick and inside human updates were dropped
  because `emit` returned them without a buffer.

## Not in P2 (by plan)

Minds, creator text, culture, the Murmur, ages — P3 to P7. The next task is
P3.1.
