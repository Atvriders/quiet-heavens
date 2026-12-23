#!/usr/bin/env node
// R5.12 autonomous gameplay validation matrix.
// Usage: node packages/server/src/round5/gameplayMatrix.mjs --root <repo> --out <json> [--quick]
// Imports the built packages of <repo>, runs ordinary live simulation + Eco minds
// through the real server runner and reports measured outcomes without forcing
// any discovery, structure, birth, death or belief.

import { pathToFileURL } from 'node:url';
import { join, resolve } from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';

const argv = process.argv.slice(2);
const arg = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};
const ROOT = resolve(arg('root', process.cwd()));
const OUT = arg('out', null);
const QUICK = argv.includes('--quick');

const contracts = await import(pathToFileURL(join(ROOT, 'packages/contracts/dist/index.js')).href);
const simMod = await import(pathToFileURL(join(ROOT, 'packages/sim/dist/index.js')).href);
const serverHelpers = await import(pathToFileURL(join(ROOT, 'packages/server/dist/testHelpers.js')).href);
const serverRegistry = await import(pathToFileURL(join(ROOT, 'packages/server/dist/world/registry.js')).href);

const { BIOMES, DEFAULT_SETTINGS, DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, calendarAt } = contracts;
const { ensureWeatherThrough } = simMod;
const { makeTestApp, doSetup, TEST_ORIGIN } = serverHelpers;
const { WorldRegistry } = serverRegistry;

const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);
const NAMES = ['Ash', 'Cedar', 'Rowan', 'Tam', 'Wren', 'Birch', 'Ivy', 'Heath', 'Juniper', 'Moss'];

function spawnFounders(runner, count) {
  const sim = runner.sim;
  const map = sim.state.map;
  const [mx, my] = map.meadow;
  const ids = [];
  for (let r = 0; r <= 12 && ids.length < count; r++) {
    for (let dy = -r; dy <= r && ids.length < count; dy++) {
      for (let dx = -r; dx <= r && ids.length < count; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (WATER.has(BIOMES[map.biome[y * map.size + x]] ?? 'ocean')) continue;
        const i = ids.length;
        try {
          const res = sim.createHuman({
            name: NAMES[i % NAMES.length],
            sex: i % 2 === 0 ? 'F' : 'M',
            x,
            y,
            surprise: true,
            ageYears: 24,
          });
          ids.push(res.humanId);
          runner.recordEvents(res.events);
        } catch {
          // try the next tile
        }
      }
    }
  }
  if (ids.length < count) throw new Error(`only placed ${ids.length}/${count} founders`);
  return ids;
}

function sumActions(state) {
  const totals = {};
  for (const h of state.humans) {
    for (const [kind, count] of Object.entries(h.actionCounts ?? {})) {
      if (typeof count === 'number') totals[kind] = (totals[kind] ?? 0) + count;
    }
  }
  return totals;
}

function eventCounts(events) {
  const counts = {};
  for (const e of events) counts[e.type] = (counts[e.type] ?? 0) + 1;
  return counts;
}

function buildMetricSnapshot(t, runner, events, elapsedMs, startPop, startMemories, startTick) {
  const state = runner.sim.state;
  const alive = state.humans.filter((h) => h.alive);
  const actions = sumActions(state);
  const counts = eventCounts(events);
  const deathsByCause = {};
  let born = 0;
  let discoveredEvents = 0;
  let taughtEvents = 0;
  let prayerEvents = 0;
  let convertedEvents = 0;
  let tradedEvents = 0;
  let disputedEvents = 0;
  let cultureEvents = 0;
  let labourEvents = 0;
  let migrationEvents = 0;
  let exodusEvents = 0;
  let peopleFoundedEvents = 0;
  let bondedEvents = 0;
  let speechEvents = 0;
  let creatorReplyEvents = 0;
  let structureBuiltEvents = 0;
  let artifactMadeEvents = 0;
  let huntedMeat = 0;
  let fishedQty = 0;
  let storedFoodQty = 0;
  let withdrawnFoodQty = 0;
  let spoiledFoodQty = 0;
  for (const e of events) {
    switch (e.type) {
      case 'human.born': born += 1; break;
      case 'human.died': deathsByCause[e.cause] = (deathsByCause[e.cause] ?? 0) + 1; break;
      case 'human.discovered': discoveredEvents += 1; break;
      case 'human.taught':
      case 'family.taught': taughtEvents += 1; break;
      case 'prayer': prayerEvents += 1; break;
      case 'deity.converted': convertedEvents += 1; break;
      case 'trade.exchange': tradedEvents += 1; break;
      case 'territory.dispute': disputedEvents += 1; break;
      case 'culture.identity': cultureEvents += 1; break;
      case 'labour.changed': labourEvents += 1; break;
      case 'human.migrated': migrationEvents += 1; break;
      case 'exodus.departed': exodusEvents += 1; break;
      case 'people.founded': peopleFoundedEvents += 1; break;
      case 'human.bonded': bondedEvents += 1; break;
      case 'speech': speechEvents += 1; break;
      case 'creator.reply': creatorReplyEvents += 1; break;
      case 'structure.built': structureBuiltEvents += 1; break;
      case 'artifact.made':
      case 'inscription.made': artifactMadeEvents += 1; break;
      case 'human.hunted': huntedMeat += Number(e.meat ?? 0); break;
      case 'human.fished': fishedQty += Number(e.qty ?? 0); break;
      case 'food.stored': storedFoodQty += Number(e.qty ?? 0); break;
      case 'food.withdrawn': withdrawnFoodQty += Number(e.qty ?? 0); break;
      case 'food.spoiled': spoiledFoodQty += Number(e.qty ?? 0); break;
      default: break;
    }
  }
  const finalDiscoveries = [...new Set(state.humans.flatMap((h) => h.knowledge))].sort();
  const builtStructures = state.structures.filter((s) => s.builtTick !== null);
  const builtByKind = {};
  for (const s of builtStructures) builtByKind[s.kind] = (builtByKind[s.kind] ?? 0) + 1;
  let mindCounts = {};
  let memories = 0;
  let memoryBytes = 0;
  try {
    const rows = t.db
      .prepare('SELECT kind, COUNT(*) AS n FROM mind_log WHERE world_id = ? GROUP BY kind')
      .all(runner.id);
    for (const row of rows) mindCounts[row.kind] = Number(row.n);
    memories = Number(
      (t.db.prepare('SELECT COUNT(*) AS n FROM memories WHERE world_id = ?').get(runner.id) ?? { n: 0 }).n,
    );
    memoryBytes = Number(
      (t.db
        .prepare('SELECT COALESCE(SUM(LENGTH(text) + LENGTH(tags_json) + LENGTH(people_json)), 0) AS n FROM memories WHERE world_id = ?')
        .get(runner.id) ?? { n: 0 }).n,
    );
  } catch {
    mindCounts = {};
  }
  const identities = state.people.map((p) => p.identity).filter(Boolean);
  const languageWords = state.people.reduce((sum, p) => sum + Object.keys(p.lexicon ?? {}).length, 0);
  const specializations = state.people.reduce((sum, p) => sum + (p.specializations?.length ?? 0), 0);
  const householdSizes = state.households.map((hh) => hh.memberIds.length);
  return {
    initial: { population: startPop, memories: startMemories, tick: startTick },
    final: {
      population: alive.length,
      people: state.people.length,
      settlements: state.settlements.length,
      households: state.households.length,
      averageHouseholdSize: householdSizes.length
        ? Math.round((householdSizes.reduce((a, b) => a + b, 0) / householdSizes.length) * 100) / 100
        : 0,
      structures: builtStructures.length,
      structuresByKind: builtByKind,
      discoveries: finalDiscoveries.length,
      discoveryList: finalDiscoveries,
      deities: state.deities.length,
      prayers: state.prayers.length,
      prophecies: state.prophecies.length,
      heardVoice: alive.filter((h) => h.belief.heardVoice).length,
      averageFaith: alive.length
        ? Math.round((alive.reduce((s, h) => s + h.belief.faith, 0) / alive.length) * 100) / 100
        : 0,
      familyTraditions: state.familyTraditions?.length ?? 0,
      identities: identities.length,
      languageWords,
      specializationKinds: specializations,
      historyEvents: state.history?.length ?? 0,
      memories,
      memoryBytes,
      tick: state.tick,
      dayIndex: calendarAt(state.tick).dayIndex,
    },
    gameplay: {
      births: born,
      deaths: Object.values(deathsByCause).reduce((a, b) => a + b, 0),
      deathsByCause,
      discoveriesAcquiredEvents: discoveredEvents,
      teachingEvents: taughtEvents,
      structuresBuiltEvents: structureBuiltEvents,
      artifactsMadeEvents: artifactMadeEvents,
      hunting: { actions: actions.HUNT ?? 0, meat: huntedMeat },
      fishing: { actions: actions.FISH ?? 0, fish: fishedQty },
      farming: { actions: (actions.PLANT ?? 0) + (actions.TEND ?? 0) + (actions.HARVEST ?? 0), plant: actions.PLANT ?? 0, tend: actions.TEND ?? 0, harvest: actions.HARVEST ?? 0 },
      gathering: {
        actions:
          (actions.GATHER_WOOD ?? 0) + (actions.GATHER_STONE ?? 0) + (actions.GATHER_REEDS ?? 0) + (actions.GATHER_CLAY ?? 0),
        wood: actions.GATHER_WOOD ?? 0,
        stone: actions.GATHER_STONE ?? 0,
        reeds: actions.GATHER_REEDS ?? 0,
        clay: actions.GATHER_CLAY ?? 0,
      },
      crafting: { actions: actions.CRAFT ?? 0, building: actions.BUILD ?? 0, repair: actions.REPAIR ?? 0 },
      food: {
        stored: storedFoodQty,
        withdrawn: withdrawnFoodQty,
        spoiled: spoiledFoodQty,
        eatenActions: actions.EAT ?? 0,
        cooked: actions.COOK ?? 0,
      },
      householdFormation: { households: state.households.length, bondedEvents },
      conversations: {
        speechEvents,
        creatorReplyEvents,
        converseSceneRequests: mindCounts.CONVERSE_SCENE ?? 0,
        converseTurnRequests: mindCounts.CONVERSE_TURN ?? 0,
        replyRequests: mindCounts.REPLY ?? 0,
      },
      teaching: { teachingEvents: taughtEvents, teachActions: actions.TEACH ?? 0 },
      religion: {
        prayerEvents,
        conversionEvents: convertedEvents,
        deityBornEvents: counts['deity.born'] ?? 0,
        prophecyClaimedEvents: counts['prophecy.claimed'] ?? 0,
        finalDeities: state.deities.length,
      },
      migration: {
        migratedEvents: migrationEvents,
        exodusEvents,
        peopleFoundedEvents,
        finalPeoples: state.people.length,
        finalSettlements: state.settlements.length,
      },
      culture: {
        identityEvents: cultureEvents,
        labourEvents,
        identities: identities.length,
        languageWords,
        specializationKinds: specializations,
      },
      trade: { exchangeEvents: tradedEvents, territorialDisputeEvents: disputedEvents },
      mindRequests: mindCounts,
      actions,
    },
    performance: {
      elapsedMs: Math.round(elapsedMs),
      ticks: state.tick - startTick,
      ticksPerSecond: elapsedMs > 0 ? Math.round(((state.tick - startTick) / elapsedMs) * 100000) / 100 : 0,
    },
    failure: runner.fault
      ? { code: runner.fault.code, message: runner.fault.message, tick: runner.fault.tick }
      : null,
  };
}

let matrixSeq = 0;
function nextMatrixId() {
  matrixSeq += 1;
  return `w_matrix_${String(matrixSeq).padStart(4, '0')}`;
}

async function runScenario(t, clock, name, opts, body) {
  const started = performance.now();
  const config = {
    ...DEFAULT_WORLD_CONFIG,
    seed: opts.seed,
    size: opts.size,
    name,
    ...(opts.config ?? {}),
  };
  const worldId = nextMatrixId();
  const runner = t.worlds.adopt(worldId, config, simMod.Sim.create({ worldId, config }));
  const events = [];
  runner.onEvents((batch) => events.push(...batch));
  const before = {
    pop: 0,
    memories: Number((t.db.prepare('SELECT COUNT(*) AS n FROM memories WHERE world_id = ?').get(runner.id) ?? { n: 0 }).n),
    tick: runner.sim.tick,
  };
  try {
    const result = await body({ runner, events, clock });
    const metrics = buildMetricSnapshot(
      t,
      runner,
      events,
      performance.now() - started,
      result?.startPop ?? before.pop,
      before.memories,
      result?.startTick ?? before.tick,
    );
    return { name, config: { founders: opts.founders, size: opts.size, seed: opts.seed }, ...result, metrics };
  } catch (err) {
    return {
      name,
      config: { founders: opts.founders, size: opts.size, seed: opts.seed },
      error: err instanceof Error ? `${err.message}\n${err.stack ?? ''}`.slice(0, 1200) : String(err),
      eventsObserved: events.length,
    };
  }
}

async function advanceDays(clock, runners, days, stepMs = 25) {
  const targets = runners.map((r) => r.sim.tick + days * TICKS_PER_DAY);
  let guard = 0;
  while (runners.some((r, i) => r.sim.tick < targets[i]) && guard < 20000) {
    clock.now += stepMs;
    for (const r of runners) if (!r.fault) r.pump(clock.now);
    guard += 1;
  }
  return guard;
}

async function createLive(t, clock, name, opts, extraSetup = null) {
  return runScenario(t, clock, name, opts, async ({ runner, clock: c }) => {
    const ids = spawnFounders(runner, opts.founders);
    if (extraSetup) extraSetup(runner);
    runner.setSpeed(5);
    const startPop = runner.sim.state.humans.filter((h) => h.alive).length;
    const startTick = runner.sim.tick;
    const pumps = await advanceDays(c, [runner], opts.days ?? 12);
    runner.setSpeed(0);
    return { founders: ids, startPop, startTick, pumps, requestedDays: opts.days ?? 12 };
  });
}

async function runMatrix() {
  const clock = { now: 1_760_000_000_000 };
  const t = await makeTestApp({ now: () => clock.now });
  const token = await doSetup(t);
  // Keep worlds running for the duration of the autonomous matrix; auto-pauses
  // are a player-choice feature, not a simulation failure.
  const autoPause = Object.fromEntries(Object.keys(DEFAULT_SETTINGS.ui.autoPause).map((k) => [k, false]));
  await t.app.inject({
    method: 'PUT',
    url: '/api/settings',
    headers: { cookie: token, origin: TEST_ORIGIN },
    payload: { ui: { autoPause } },
  });
  const results = [];
  try {
    results.push(await createLive(t, clock, 'founders2-small-seed1-live', { founders: 2, size: 'S', seed: 1, days: QUICK ? 6 : 120 }, null));
    results.push(await createLive(t, clock, 'founders6-small-seed3-live', { founders: 6, size: 'S', seed: 3, days: QUICK ? 8 : 150 }, null));
    results.push(await createLive(t, clock, 'founders8-medium-seed7-live', { founders: 8, size: 'M', seed: 7, days: QUICK ? 8 : 120 }, null));
    results.push(await createLive(t, clock, 'founders8-large-seed7-live', { founders: 8, size: 'L', seed: 7, days: QUICK ? 4 : 15 }, null));
    results.push(
      await createLive(t, clock, 'drought-seasonal-seed1-live', { founders: 6, size: 'S', seed: 1, days: QUICK ? 5 : 20 }, (runner) => {
        const day = calendarAt(runner.sim.tick).dayIndex;
        if (runner.sim.state) runner.sim.state.forcedRegime = { regime: 'drought', untilDay: day + 12 };
      }),
    );
    results.push(
      await createLive(t, clock, 'winter-seed3-live', { founders: 6, size: 'S', seed: 3, days: QUICK ? 5 : 15 }, (runner) => {
        if (runner.sim.state) {
          runner.sim.state.tick = 90 * TICKS_PER_DAY;
          ensureWeatherThrough(runner.sim.state, 95);
        }
      }),
    );

    // Long time skip followed by a return to ordinary play.
    results.push(
      await runScenario(t, clock, 'era-skip-large-seed1', { founders: 6, size: 'M', seed: 1 }, async ({ runner, clock: c }) => {
        spawnFounders(runner, 6);
        const eraYears = QUICK ? 80 : 160;
        await runner.runEra(eraYears);
        const startPop = runner.sim.state.humans.filter((h) => h.alive).length;
        const startTick = runner.sim.tick;
        const remat = {
          population: startPop,
          settlements: runner.sim.state.settlements.length,
          structures: runner.sim.state.structures.length,
          discoveries: new Set(runner.sim.state.humans.flatMap((h) => h.knowledge)).size,
        };
        runner.setSpeed(5);
        const pumps = await advanceDays(c, [runner], QUICK ? 2 : 5);
        runner.setSpeed(0);
        return { eraYears, startPop, startTick, remat, pumps, requestedDays: QUICK ? 2 : 5 };
      }),
    );

    // Eco dialogue: actual Creator thread messages answered by the local Eco mind while paused.
    results.push(
      await runScenario(t, clock, 'eco-dialogue-seed7', { founders: 2, size: 'S', seed: 7 }, async ({ runner, events, clock: c }) => {
        const ids = spawnFounders(runner, 2);
        const startPop = runner.sim.state.humans.filter((h) => h.alive).length;
        const startTick = runner.sim.tick;
        const thread = t.threads.create(runner.id, { humanIds: ids });
        let now = c.now;
        t.threads.post(runner.id, thread.id, { text: 'Ash, what do you see around you today?' });
        runner.pump(now);
        t.threads.post(runner.id, thread.id, { text: 'Cedar, what do you want for the years ahead?' });
        runner.pump(now);
        const repliesWhilePaused = events.filter((e) => e.type === 'creator.reply').length;
        runner.setSpeed(5);
        const pumps = await advanceDays(c, [runner], QUICK ? 4 : 8);
        runner.setSpeed(0);
        const messages = t.db.prepare('SELECT COUNT(*) AS n FROM messages WHERE world_id = ?').get(runner.id)?.n ?? 0;
        return { founders: ids, startPop, startTick, threadId: thread.id, repliesWhilePaused, messages, pumps, requestedDays: QUICK ? 4 : 8 };
      }),
    );

    // Multiple worlds running simultaneously in one clock.
    results.push(
      await runScenario(t, clock, 'multi-world-seed1+3', { founders: 4, size: 'S', seed: 3 }, async ({ runner, clock: c }) => {
        const peerWorldId = nextMatrixId();
        const peerConfig = { ...DEFAULT_WORLD_CONFIG, seed: 1, size: 'S', name: 'multi-world-peer' };
        const second = t.worlds.adopt(peerWorldId, peerConfig, simMod.Sim.create({ worldId: peerWorldId, config: peerConfig }));
        const idsA = spawnFounders(runner, 4);
        const idsB = spawnFounders(second, 4);
        const peerEvents = [];
        second.onEvents((batch) => peerEvents.push(...batch));
        const startPop = runner.sim.state.humans.filter((h) => h.alive).length;
        const peerStartPop = second.sim.state.humans.filter((h) => h.alive).length;
        const startTick = runner.sim.tick;
        const peerStartTick = second.sim.tick;
        const startedAt = performance.now();
        runner.setSpeed(5);
        second.setSpeed(5);
        const pumps = await advanceDays(c, [runner, second], QUICK ? 4 : 8);
        const elapsed = performance.now() - startedAt;
        runner.setSpeed(0);
        second.setSpeed(0);
        return {
          founders: idsA,
          peerFounders: idsB,
          peerId: second.id,
          startPop,
          peerStartPop,
          startTick,
          peerStartTick,
          pumps,
          requestedDays: QUICK ? 4 : 8,
          peerMetrics: buildMetricSnapshot(t, second, peerEvents, elapsed, peerStartPop, 0, peerStartTick),
        };
      }),
    );

    // Save/reload (actual WorldRegistry restart), export and import through the HTTP surface.
    results.push(
      await runScenario(t, clock, 'save-reload-export-import-seed3', { founders: 6, size: 'S', seed: 3 }, async ({ runner, clock: c }) => {
        spawnFounders(runner, 6);
        const startPop = runner.sim.state.humans.filter((h) => h.alive).length;
        const startTick = runner.sim.tick;
        runner.setSpeed(5);
        await advanceDays(c, [runner], QUICK ? 3 : 6);
        runner.setSpeed(0);
        runner.snapshot('matrix');
        const snapBytes = runner.sim.snapshot();
        const restored = simMod.Sim.restore(snapBytes);
        const restoredHashMatch =
          Buffer.compare(Buffer.from(restored.snapshot()), Buffer.from(snapBytes)) === 0;
        const reloadRegistry = new WorldRegistry({ db: t.db, now: () => c.now });
        reloadRegistry.loadAll();
        const reloaded = reloadRegistry.get(runner.id);
        const registryReloadMatch = Boolean(reloaded && reloaded.sim.tick === runner.sim.tick);
        const reloadFault = reloaded?.fault ?? null;
        const exp = await t.app.inject({ method: 'GET', url: `/api/worlds/${runner.id}/export`, headers: { cookie: token } });
        let importStatus = null;
        let importedId = null;
        let importedHashMatch = null;
        let importedPopulation = null;
        if (exp.statusCode === 200) {
          const imp = await t.app.inject({
            method: 'POST',
            url: '/api/worlds/import',
            headers: { cookie: token, origin: TEST_ORIGIN, 'content-type': 'application/gzip' },
            payload: exp.rawPayload,
          });
          importStatus = imp.statusCode;
          if (imp.statusCode === 201) {
            const body = imp.json();
            importedId = body.id;
            const imported = t.worlds.get(importedId);
            if (imported) {
              importedPopulation = imported.sim.state.humans.filter((h) => h.alive).length;
              importedHashMatch = Buffer.compare(Buffer.from(imported.sim.snapshot()), Buffer.from(snapBytes)) === 0;
            }
          }
        }
        return {
          requestedDays: QUICK ? 3 : 6,
          startPop,
          startTick,
          snapshotTick: runner.sim.tick,
          snapshotBytes: snapBytes.length,
          restoredHashMatch,
          registryReloadMatch,
          reloadFault,
          exportStatus: exp.statusCode,
          importStatus,
          importedId,
          importedHashMatch,
          importedPopulation,
        };
      }),
    );
  } finally {
    await t.close();
  }
  return {
    root: ROOT,
    generatedAt: new Date().toISOString(),
    quick: QUICK,
    scenarios: results,
    errors: results.filter((r) => r.error).map((r) => ({ name: r.name, error: r.error })),
  };
}

const out = await runMatrix();
if (OUT) {
  mkdirSync(resolve(OUT, '..'), { recursive: true });
  writeFileSync(OUT, JSON.stringify(out, null, 2));
}
for (const r of out.scenarios) {
  if (r.error) {
    console.log(`ERROR ${r.name}: ${r.error.split('\n')[0]}`);
    continue;
  }
  const m = r.metrics;
  console.log(
    `${r.name}: population ${m.initial.population}→${m.final.population}, ` +
      `discoveries ${m.final.discoveries}, structures ${m.final.structures}, ` +
      `births ${m.gameplay.births}, deaths ${m.gameplay.deaths}, ` +
      `ms ${m.performance.elapsedMs}, mem ${m.final.memories}`,
  );
}
console.log(`errors=${out.errors.length}${OUT ? ` out=${OUT}` : ''}`);
process.exitCode = out.errors.length ? 1 : 0;
