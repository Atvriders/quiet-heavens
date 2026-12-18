# P5.4 Roles and influence — evidence

Commits: `23d13f4` P5.4: roles + follow-up test commit "P5.4: pin the role priority order without a chief".

- `red.log` — roles.test.ts against the pre-P5.4 tree (`501326e`): fails to load (roles module missing).
- `green.log` — full `npm test`: 355 tests / 64 files pass; lint and typecheck clean.
- `mutation.log` — 5 of 5 caught: chief margin 1.5→1.3, chief needs 7 adults, influence respect weight 0.4→0.5, carver needs 2 CARVEs, roles not sorted by priority.
- `wired.log` — the 4 roles.test.ts tests (3 CARVE actions through the action table → carver; chief margins; influence formula; display order).

Tests (`packages/sim/src/roles/roles.test.ts`, 4):
- **Carver:** three CARVE actions (through startAction/tickAction) → `carver` appears after the third; a year later the acts expire and the role is gone.
- **Chief:** 8 adults, respect 70 vs 40 (ratio 1.4) → no chief; respect 100 vs 40 (1.8×) → chief; 7 adults with the same margin → no chief.
- **Influence:** fixture with 5 living kin, mean respect 40, carver (0.4), age 30 → 0.4·0.4 + 0.2·0.5 + 0.2·0.4 + 0.2·0.5 = 0.44, within 1e-9.
- **Display:** messenger + chief + carver → `h.roles` is `['messenger','chief','carver']` and `views.human().roles` = `['messenger','chief']`; a lone messenger+carver gives `['messenger','carver']` (priority order).

Implementation: `roles/influence.ts` (ROLE_WEIGHT, kinOf/kinCount, roleWeight, influenceFor/influenceOf; chief test uses influence excluding the chief weight), `roles/roles.ts` (recordRoleAct per kind with a one-year window, recomputeRoles yearly + event trigger on CARVE, rolesDaily at day 0 of each 360-day year). `Human` gained `influence` and `roleActs`; `HumanDetail.influence` added (additive contract extension). Acts recorded in CARVE, HARVEST, HUNT, CARE-of-sick and CROSS-with-others.
