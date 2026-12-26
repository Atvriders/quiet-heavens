# P14.16 — the seven moments of the water, played

The seven keys of `WATER_MOMENTS` were reached in two played worlds
(`packages/sim/src/flood/minds.test.ts`, test `all seven moments of the water are reached`).
Both worlds are ordinary `village()` worlds played a day at a time with Eco minds,
until the great water had gone; every `REACT` eventText and every `memory.write`
text was matched against the contract sentence with the person's name filled in.

| World | Setup | Moments reached |
|---|---|---|
| Ship world | `village({ adults: 34, children: 0, seed: 3, food: 300 })`, a finished great ship with an `everyone` door on the nearest free land to the meadow, then `high_water` great in 10 days. One person warns another by word of mouth. | `warning`, `came_aboard`, `turned_away`, `sent_away`, `land_back` |
| House world | `village({ adults: 8, children: 0, seed: 5, food: 120 })`, a finished high house with an `everyone` door on the nearest free land to the meadow, then `high_water` great in 10 days. | `warning`, `let_in`, `home_lost`, `land_back` |

Together the two worlds reach all seven moments:
`warning`, `home_lost`, `came_aboard`, `let_in`, `turned_away`, `sent_away`, `land_back`.

The ship world's 34 adults overflow the 30 places, which is why it reaches both
`turned_away` (the guest's side) and `sent_away` (the owner's side). The house
world reaches `home_lost` when one of its huts is taken by the water.
