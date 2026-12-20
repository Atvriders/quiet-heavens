# P12.1 — World, not people, and the Interventions counter (C-INTERVENTIONS)

## Red first

`evidence/P12.1/red.log` — new tests run before the code:

- `interventions.test.ts` 6 tests failed: heal returned 200 instead of 409
  `vow_world_not_people`; `state.interventions` undefined; the helper
  `recordIntervention` absent; messages test failed on undefined counter;
  Ledger/counter test failed; `POST /vows` route 404.
- `s29.test.ts` 1 test failed: heal returned 200 instead of 409.
- Total: 7 failed / 7 (for the right reasons: missing vow, counter, route).

## Implemented

- **Contracts (additive, ext: r3):** `Vows.worldNotPeople` (default off in
  `DEFAULT_WORLD_CONFIG`); `WorldSummary.vows.worldNotPeople` and
  `WorldSummary.interventions`; `StatsView.interventions`; the round-3
  `WorldEvent` union (`intervention.counted`, `sign.moved`, `herald.created`,
  `herald.delivered`, `recitation`, `copy_error_found`, `messenger_denounced`,
  `rescued`, `kingdom.founded`, `made_servants`, `taken_to_serve`,
  `missionary_preached`, `hunt.started`, `household_punished`, `hunt.ended`);
  `mob.dispersed` reason `target_gone`; `vow.changed` vow `worldNotPeople`;
  `intervention.counted` in `LEDGER_EVENT_TYPES`; string
  `error.vow_world_not_people`.
- **Sim:** `WorldState.interventions` (snapshot-normalized to 0 for old saves);
  `recordIntervention(state, kind, refId)` increments and emits
  `intervention.counted`; `Sim.performMiracle` refuses `heal` with
  `SimError('vow_world_not_people')` under `worldNotPeople` and records one
  intervention per miracle (`refId` = targetId or 0); `Sim.setVow(vow, value)`
  emits `vow.changed`; `statsView` exposes `interventions`.
- **Server:** `POST /api/worlds/:id/vows {vow: 'noWonders'|'worldNotPeople',
  value: boolean}` (400 `bad_vow`, 409 era, returns the world summary); miracle
  route returns 409 `vow_world_not_people` for heal and keeps returning the
  `miracle` Ledger row; `WorldRunner.recordEvents` now notifies WS listeners so
  paused worlds still update; `WorldRunner.summary()` exposes `interventions`
  and `vows.worldNotPeople`; `recordEvents` persists one Ledger row per
  `intervention.counted` (`summary: intervention: <kind>`, details
  `{kind, refId}`) and marks a `noWonders: true → false` change as
  `(broken vow)`; WS hub pushes stats immediately on `intervention.counted`.
- **Client:** stats bar shows `Interventions N` (`data-testid="interventions"`);
  new **Vows panel** (`VowsPanel.tsx`, `open-vows`, `vows-panel`) lists all six
  vows, toggles No wonders (shows "This vow is broken; the Ledger records it.")
  and World, not people, and switches address mode; the creation dialog now
  offers both changeable vows; the miracle `heal` button is disabled with the
  vow as the reason via `worldNotPeople` (server 409 backs it up).
- **Tests:** `interventions.test.ts` 6 tests + `s29.test.ts` 1 test;
  `vows.test.ts` route allow-list updated for `POST /api/worlds/:id/vows`;
  `e2e/world-creator.spec.ts` starts with `Interventions 0`, opens Vows, lifts
  No wonders, clicks rain, sees `Interventions 1`, then continues the existing
  Voice/Covenant/Prayer/Charts flow.

## Green

- Targeted: 7/7 passed (`evidence/P12.1/green.log`).
- Full suite: **614 passed / 125 files** (`evidence/P12.1/full-test.log`).
- `npm run typecheck` exit 0; `npm run lint` exit 0.
- E2E `world-creator.spec.ts`: 2 passed (setup + creator, 46.9 s)
  (`evidence/P12.1/e2e.log`).

## Notes / follow-ups

- The counter/ledger path for `sign`, `herald` and `herald_idea` is wired and
  tested through `recordIntervention`; P12.2 (signs) and P12.3 (the Herald)
  call that helper from their acts.
- E2E lesson: the world starts paused in the vow step and the clock starts only
  after rain; a natural prayer auto-pauses a running world (default
  `autoPause.prayer`), which had frozen the reply in an earlier attempt. Not a
  product bug.
