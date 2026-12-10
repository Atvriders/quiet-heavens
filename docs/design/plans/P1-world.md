# P1 World: Implementation Plan

> **For agentic workers (DeepSeek):**
> - Do the tasks in the order of `docs/plans/00-INDEX.md`, each with the standard task loop (START_HERE §3.2). When a task is done, start the next one immediately.
> - **Never stop here.** No task, gate, report or push in this plan is a stopping point (START_HERE RULE 0). The phase gate at the end is a step: run it, squash, push, write the phase report, then go straight on to P2.1.
> - If something blocks a task, follow START_HERE §3.5 and keep going.

**Goal:** A deterministic island world with seasons, weather tables, rivers, ecology and animals. You can create it from the browser and watch it at any speed, and it persists across restarts.

**Architecture:**
- `@qh/sim` holds `Sim` plus pure subsystems: `worldgen/`, `weather/`, `ecology/` and `core/` (state, events, snapshot).
- `@qh/server` gains `WorldRunner` (pacing, persistence, WS fan-out) and the world routes.
- `@qh/client` gains the PixiJS map renderer and the world UI.

**Tech stack:** as P0, plus `pixi.js` 8 and `simplex-noise` 4 (or a hand-written value noise; it must be seeded from `Rng`).

**Spec:**
- contracts: C-RULES, C-TIME, C-RNG, C-WORLDGEN, C-SIGIL, C-WEATHER, C-ECOLOGY, C-EVENTS, C-SIM, C-API (worlds, map, control, forecast), C-WS, C-PERF
- design: §6, §13

## Global constraints
- **Determinism:** `packages/sim/src/**` uses only `Rng` streams and ticks (C-RULES 1–2; lint-enforced since P0.1).
- **Never edit a pinned value to make a test pass.** Determinism hashes are pinned once, after you inspect the output (see P1.2). If an intentional generator change alters a hash, re-pin it with the reason recorded in PROGRESS.md.
- **Snapshot bytes:** `JSON.stringify` of a canonical object (sorted keys) encoded as UTF-8. The server gzips it.

## Review focus
1. **The weather table's front rule.** It is statistically easy to satisfy accidentally with winds that are mostly `W`. Test both directions: preceded-by-W ≥ 75% **and** the non-front-day W share ≤ 40% (P1.3).
2. **Snapshot/restore drift.** RNG state or counters missing from the snapshot. Test: run 500 ticks, snapshot, restore, run 500 more; the state hash equals an uninterrupted 1,000-tick run (P1.1).
3. **Runner catch-up spirals.** After a long pause (laptop sleep) the runner tries to run millions of ticks. Cap catch-up at 1 real second's worth (P1.5 test).
4. **River and ford flags.** A ford tile treated as river, or a river with a gap. Path-connectivity test (P1.2).
5. **WS flooding.** More than 5 deltas per second at Max speed. Rate test (P1.5).

---

### Task P1.1: Sim core (state, events, snapshot, hash)

**Files:**
- `packages/sim/src/core/state.ts`: `WorldState`, with id counters, RNG states per stream, tick, `eventSeq`, and pending mind-request ids.
- `core/events.ts`: an emitter that assigns `seq`.
- `core/canonical.ts`: canonical stringify and FNV-1a 64-bit hash.
- `core/snapshot.ts`.
- `sim.ts`: the `Sim` class skeleton per C-SIM; methods not yet built throw `SimError('not_implemented')`.
- `index.ts` exports. Tests: `core/*.test.ts`.

**Interfaces:**
- Produces `Sim.create`, `Sim.restore`, `snapshot()`, `tick`, and `step()` (in P1 it advances time, weather and ecology).
- Produces `stateHash(sim): string` (exported from `@qh/sim/testing`).
- Produces `SimError(code)`.

- [ ] **Tests:**
  - `snapshot round-trip is byte-identical`: `restore(snapshot()).snapshot()` equals the original bytes.
  - `split run equals straight run` (multi-call): A runs 1,000 ticks. B runs 500, snapshots, restores, then runs 500 more. `stateHash(A) === stateHash(B)`.
  - `event seq strictly increases across many step() calls`: 50 calls of `step(7)` give a strictly increasing `seq` with no gaps.
  - `step(0) returns []`.
- [ ] **Implement:** Every subsystem's state lives in `WorldState`; no state may live in closures or module globals. RNG instances are rebuilt from `state.rng[stream]` and written back after each subsystem call.
- [ ] **Verify:** `npx vitest run packages/sim/src/core`.
- [ ] **Commit:** `P1.1: sim core`.

### Task P1.2: World generation

**Files:**
- `packages/sim/src/worldgen/noise.ts`, `terrain.ts` (elevation, moisture, island mask, regional biases), `biomes.ts`, `river.ts` (source, A* downhill with meander, fords, wide stretch, lake, marsh), `landmarks.ts`, `meadow.ts`, `resources.ts` (C-ECOLOGY densities), `sky.ts` (stars and the sigil constellation), `riverbed.ts` (sigil stones), `generate.ts`;
- `views/staticMap.ts`;
- tests `worldgen/*.test.ts`.

**Interfaces:**
- Produces `generateWorld(config, rng): { map: TileMap; nodes: ResourceNode[]; landmarks; meadow; peak; stars; riverbedStones; wideStretch: {x0,y0,x1,y1} }`.
- `TileMap = { size; biome: Uint8Array; elevation: Float32Array; moisture: Float32Array; riverMask: Uint8Array }`.
- Produces `views.staticMap()`.

- [ ] **Tests** (for seeds 1..20 × sizes S and M unless noted):
  - `land fraction in [0.45,0.65]`.
  - `mountain+peak ≥ 4% of land and centroid x > 0.6·size`; `desert+scrub ≥ 6%, centroid y > 0.6·size`; `forest+dense ≥ 15%, centroid y < 0.45·size`.
  - **River:** `source elevation ≥ 0.7`, `mouth adjacent to ocean`, `length ≥ 0.5·size`, `passes within 0.2·size of centre`.
  - **Connectivity:** every river tile is 8-connected to the next one from source to mouth.
  - `fords 1..3; each has walkable land on both banks; both banks are connected by a land path only through a ford`. Flood-fill land excluding fords: the two banks are in different components. Including fords: one component.
  - `wide stretch has ≥ 5 consecutive 2-wide river tiles`.
  - `riverbed stones lie inside the wide stretch's bounding box`.
  - `landmarks 3..5, always violet_tree within 8 tiles of the meadow, pairwise ≥ 12 apart`.
  - `meadow is grass ≤ 6 tiles from river, ≤ 0.25·size from centre, a ford within 20 tiles`.
  - `sigil stars === sigilVertices(spec).length, mag 1, flagged sigil:true; total stars ≥ 600`.
  - **Determinism pin:** `hash(staticMap(seed 1, M))` equals the pinned literal. Pin it after visually inspecting a rendered PNG of seed 1, produced by a small dev script `scripts/dev/render-map.mjs` that writes `evidence/P1.2/seed1.png`. Look at it before pinning.
- [ ] **Implement:** If a generated world fails a constraint, re-roll from a derived seed (`seed + attempt·0x9E3779B1`, at most 50 attempts), and record `attempt` in the state so it stays deterministic. The tests must pass **without** using attempts > 10 for seeds 1..20 (assert this too).
- [ ] **Verify:** `npx vitest run packages/sim/src/worldgen`. Save the PNG as evidence.
- [ ] **Commit:** `P1.2: worldgen`.

### Task P1.3: Weather and climate

**Files:**
- `packages/sim/src/weather/table.ts` (yearly block generator per C-WEATHER), `regime.ts`, `fronts.ts`, `river.ts` (river level), `now.ts` (`WeatherNow` with diurnal temperature and elevation lapse), `hooks.ts` (`forceWeatherRegime`; exported only from `@qh/sim/testing`);
- tests `weather/*.test.ts`.

**Interfaces:**
- Produces `weatherDay(state, dayIndex): WeatherDay`, extending the table lazily in yearly blocks.
- Produces `tileTempC(state, x, y, tick): number`, `views.weatherNow()` and `views.forecast(days)`.

- [ ] **Tests:**
  - **Seasonal means** of `(tMin+tMax)/2` over 50 years for seed 1 are within ±2 °C of 13/23/14/4.
  - **Droughts:** in 150 years, 5–25 for seed 1, and a mean of 9–20 over seeds 1–20. Every drought lasts 20–60 days. These are the calibrated ranges in C-WEATHER; `review/weather_calibration.py` reproduces them.
  - **Front rule:**
    - ≥ 75% of fronts have wind `W` on all 3 days before them (one roll per front);
    - **and** the share of `W` on non-pre-front days is ≤ 40% (the other direction).
  - **River:**
    - L < 0.25 on ≤ 6% of normal-regime days over 150 years;
    - floods (L > 0.85) on ≤ 5% of days;
    - L ≥ 0.25 through days 0–6 in ≥ 17 of seeds 1–20 (the 60-day warm-up works).
  - **Determinism:** two generations of years 1..10 give equal JSON.
  - **Forced drought:** `forceWeatherRegime(sim, 'drought', 40)` from day 0 gives river level < 0.25 by day 35, and precipitation ≈ 0.
  - **Multi-call lazy extension:** asking for day 300 and then day 100 gives the same values as asking for 100 and then 300.
  - `frontInDays` matches the actual next front start for 200 random days.
- [ ] **Commit:** `P1.3: weather`.

### Task P1.4: Ecology and animals

**Files:**
- `packages/sim/src/ecology/nodes.ts` (regrowth by season and regime, fire), `animals.ts` (herds, packs, hourly AI, births, carrying capacity, predation), `fish.ts`, `fire.ts`;
- tests.

**Interfaces:**
- Produces `ecologyDaily(state)` and `ecologyHourly(state)`, both called from `step` at day and hour boundaries.
- Produces `AnimalView = { id; kind: 'deer' | 'goat' | 'wolf'; x; y; herdId; state: 'graze' | 'walk' | 'flee' | 'drink' | 'sleep' | 'hunt' }`.

- [ ] **Tests:**
  - **20 years without humans** (seed 1, M): after year 3, the totals of deer, goats and wolves each stay within [0.5K, 1.2K] at every spring.
  - **Drought regrowth:** berry regrowth over a forced 30-day summer drought is ≤ 0.3× the regrowth over a normal summer with the same seed.
  - **Lightning fire:** forcing a lightning fire on a forest tile sets its nodes to 0, and regrowth resumes after 30 days.
  - **Hourly AI (multi-call):** across 12 ticks, a herd's position changes only at hour boundaries.
  - **Wolf predation:** with no prey reachable for 4 days, the pack is flagged hungry.
- [ ] **Commit:** `P1.4: ecology`.

### Task P1.5: World runner, world API and WebSocket

**Files:**
- `packages/server/src/world/runner.ts` (`WorldRunner`), `world/registry.ts` (loaded worlds), `world/persist.ts` (snapshots, event batches);
- `http/routes/worlds.ts` (GET/POST/DELETE worlds, GET `/:id`, `/:id/map`, POST `/:id/control`, GET `/:id/forecast`), `ws/hub.ts`;
- `features.push('worlds')`;
- `ci/smoke-features.txt` gains `worlds`;
- tests `world/*.test.ts`, `ws/*.test.ts`.

**Interfaces:**
- Produces `WorldRunner { start(); stop(); setSpeed(i: SpeedIndex); onEvents(cb); }`.
- **Pacing:** `ticksDue = elapsedRealSeconds × SPEED_TICKS_PER_SECOND[speed]`, run in chunks of at most 36 ticks, with catch-up capped at one second's worth.
- **Snapshots:** every game day at speeds ≤ 3, every 10 days at higher speeds, and on pause and SIGTERM. Keep the newest 3.
- **WS:** `hello`, `delta` (≤ 5/s), `stats` (≤ 1/s), `event`, `speed`.

- [ ] **Tests:**
  - `create world then run at speed 5 for 2 s` → tick > 0, events persisted, `GET /worlds/:id` shows the tick.
  - **Catch-up cap:** simulate a 60 s stall (fake clock) → the next run processes ≤ 2400 ticks.
  - **WS rate:** a client connected for 3 s at speed 5 receives ≤ 16 `delta` messages, and the first message is `hello` carrying `map`.
  - **Restart:** stop the server (SIGTERM, which snapshots), start it again → the world loads **paused** with `tick ≥` the snapshot tick.
  - `DELETE /worlds/:id` removes its rows from worlds, snapshots and events.
  - `GET /worlds/:id/forecast?days=7` returns 7 consecutive days starting today.
  - `smokeFeatures.test.ts` still passes with `worlds`.
- [ ] **Verify:** the server tests pass, and the local rehearsal smoke now runs the `worlds` steps (5, 6, 8) → PASS.
- [ ] **Commit:** `P1.5: runner, world API, WS`.

### Task P1.6: Client world view

**Files:**
- `packages/client/src/render/` (`Stage.ts`; `terrain.ts`: chunked RenderTextures built from `StaticMap`, with procedural painterly tiles; `water.ts`; `animals.ts`; `landmarks.ts`; `sky.ts` (stars at night); `weatherFx.ts` (rain, snow, fog, storm flash, drought sepia); `light.ts` (day/night ColorMatrix); `camera.ts` (pan, zoom, drag, follow));
- `src/ui/` (`WorldPage.tsx`, `FirmamentBar.tsx` (calendar, weather, metrics placeholders), `TimeBar.tsx` (pause and 5 speeds; Space toggles pause; keys 1–5 select speed indices 1–5), `NewWorldWizard.tsx` (C-WORLDGEN settings, a 12-glyph picker drawn from `SIGILS`, a 5×5 custom grid that validates 6–12 cells), `ForecastPanel.tsx`);
- `src/ws/client.ts` (reconnect with backoff, applies deltas);
- `e2e/world.spec.ts`.

**Interfaces:** Consumes C-WS and C-API worlds.

- [ ] **Tests:** `e2e/world.spec.ts` (after setup via the API helper `e2e/helpers/setup.ts`):
  1. Create a world with seed 1, size S. The canvas is visible, and the Firmament bar shows `Year 1 · Spring · Day 1`.
  2. Press `5` (Max). Within 15 s the day shown is ≥ 3.
  3. Press Space → paused; the day stays the same for 2 s.
  4. Open Forecast → ≥ 7 rows with sky and wind.
  5. The custom sigil grid refuses 5 cells and accepts 6.
  6. axe reports no contrast violations on the world page.
- [ ] **Commit:** `P1.6: client world view`.

### Phase 1 gate (a step, not a stop)

The standard gate procedure (START_HERE §3.4: the full suite in a fresh clone), plus these phase checks. Logs go in `evidence/GATE-P1/`.
- The production rehearsal smoke passes with features `setup` and `worlds`.
- **Performance (C-PERF, row 1 without humans):** `node scripts/dev/bench-sim.mjs --seed 1 --size M --ticks 20000` reports ≥ 2,400 ticks/s. Save the output.

Then squash into `P1: world`, push (START_HERE §4), write `PHASE_REPORT_P1.md`, and start P2.1 immediately.
