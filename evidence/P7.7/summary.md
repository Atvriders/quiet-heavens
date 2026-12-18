# P7.7 Client (messenger, fast-forward, chronicle) — evidence

- `red.log` — e2e/world-ages.spec.ts against `ac2732f`: messenger spec fails
  (panels/buttons missing at the pre-P7.7 client).
- `green-unit.log` — lint, typecheck, sweep, `npm test`: 480 tests / 90 files,
  all exit 0.
- `green-e2e.log` — full `npx playwright test`: 9 passed (setup, world,
  world-humans, world-minds, world-creator, world-culture, world-murmur,
  world-ages; 1.4 min).
- `mutation-*.log` — 2/2 killed by world-ages e2e: unlocked candidates after a
  messenger exists; confirm dialog bypassed.
- `wired.log` — modules, wiring, verification details.

Note: the spec lives at `e2e/world-ages.spec.ts` (the plan's `e2e/ages.spec.ts`
would sort before `setup.spec.ts` and break the fresh-setup assumption:
Playwright runs specs alphabetically in one serial run).
