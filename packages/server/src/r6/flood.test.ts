import {
  BIOMES,
  DEFAULT_WORLD_CONFIG,
  PAGE_EVENT_TYPES,
  TICKS_PER_YEAR,
  WONDERS,
  WONDER_IDS,
  type ServerMsg,
} from '@qh/contracts';
import { stateHash } from '@qh/sim/testing';
import { chooseMessenger, endAge, type Human } from '@qh/sim';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { TEST_ORIGIN, doSetup, makeTestApp, type TestApp } from '../testHelpers.js';
import { WorldRegistry, type WorldRunner } from '../world/registry.js';

type Json = { statusCode: number; json: () => unknown; body: string };

let t: TestApp | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

interface Booted {
  app: TestApp;
  id: string;
  runner: WorldRunner;
  cookie: string;
  headers: { origin: string; cookie: string };
  now: { at: number };
  act: (payload: object) => Promise<Json>;
  control: (payload: object) => Promise<Json>;
  get: <T>(path: string, worldId?: string) => Promise<T>;
  raw: (method: 'GET' | 'POST', url: string, payload?: object) => Promise<Json>;
}

async function boot(opts: { seed?: number; size?: 'S' | 'M'; humans?: boolean; autoPauseFlood?: boolean } = {}): Promise<Booted> {
  const now = { at: 1_700_000_000_000 };
  const app = await makeTestApp({ now: () => now.at });
  t = app;
  const cookie = await doSetup(app);
  const headers = { origin: TEST_ORIGIN, cookie };
  const request = app.app;
  await request.inject({
    method: 'PUT', url: '/api/settings', headers,
    payload: { ui: { autoPause: {
      flood: opts.autoPauseFlood ?? false, birth: false, death: false, discovery: false,
      whisper: false, prayer: false, split: false, follower: false, awareness: false,
    } } },
  });
  const config = {
    ...DEFAULT_WORLD_CONFIG, seed: opts.seed ?? 22, size: opts.size ?? 'S', name: 'Flood test',
    vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false, worldNotPeople: false, addressMode: 'anyone' },
  };
  const created = await request.inject({ method: 'POST', url: '/api/worlds', headers, payload: { config } });
  expect(created.statusCode).toBe(201);
  const id = (created.json() as { id: string }).id;
  const runner = app.worlds.get(id) as WorldRunner;
  if (opts.humans !== false) {
    const [x, y] = runner.sim.state.map!.meadow;
    runner.sim.createHuman({ name: 'Ash', sex: 'F', x, y, surprise: true, ageYears: 25 });
    runner.sim.createHuman({ name: 'Cedar', sex: 'M', x: x + 1, y, surprise: true, ageYears: 25 });
  }
  const raw = async (method: 'GET' | 'POST', url: string, payload?: object): Promise<Json> => {
    const res = await request.inject({
      method, url, headers,
      ...(payload === undefined ? {} : { payload }),
    });
    return res as unknown as Json;
  };
  const worldUrl = (path: string): string => `/api/worlds/${id}/${path}`;
  return {
    app, id, runner, cookie, headers, now, raw,
    act: (payload) => raw('POST', worldUrl('miracles'), payload),
    control: (payload) => raw('POST', worldUrl('control'), payload),
    get: async <T>(path: string, worldId = id) =>
      (await request.inject({ method: 'GET', url: `/api/worlds/${worldId}/${path}`, headers: { cookie } })).json() as T,
  };
}

/** Run the world to a tick (or until it pauses itself). */
function pumpTo(b: Booted, tick: number, maxRounds = 120): void {
  b.runner.setSpeed(5);
  for (let i = 0; i < maxRounds && b.runner.sim.tick < tick; i++) {
    b.now.at += 100;
    b.runner.pump(b.now.at);
    if (b.runner.speed === 0) break;
  }
}

function pumpRunner(runner: WorldRunner, now: { at: number }, until: () => boolean, maxRounds = 120): void {
  runner.setSpeed(5);
  for (let i = 0; i < maxRounds && !until(); i++) {
    now.at += 100;
    runner.pump(now.at);
    if (runner.speed === 0) runner.setSpeed(5);
  }
}

function eventCounts(b: Booted, type: string): number {
  return Number(
    (b.app.db.prepare('SELECT COUNT(*) AS n FROM events WHERE world_id = ? AND type = ?').get(b.id, type) as { n: number }).n,
  );
}

function ledgerRows(b: Booted): Array<{ seq: number; tick: number; kind: string; summary: string; details_json: string }> {
  return b.app.db.prepare('SELECT * FROM ledger WHERE world_id = ? ORDER BY seq').all(b.id) as Array<{
    seq: number; tick: number; kind: string; summary: string; details_json: string;
  }>;
}

describe('P14.17 the server and the great water', () => {
  it('the new flood events reach the archive, Ledger and page feed once each', async () => {
    const b = await boot({ autoPauseFlood: false });
    await b.app.app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = b.app.app.server.address() as { port: number };
    const said: ServerMsg[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?world=${b.id}`, {
      headers: { cookie: b.cookie, origin: `http://127.0.0.1:${port}` },
    });
    ws.on('message', (data) => said.push(JSON.parse(String(data)) as ServerMsg));
    const heard = (what: () => boolean) => vi.waitFor(() => expect(what()).toBe(true), { timeout: 5000, interval: 20 });
    try {
      await heard(() => said[0]?.t === 'hello');
      expect(await b.act({ kind: 'high_water', size: 'shores', waitDays: 10 })).toMatchObject({ statusCode: 200 });
      const f = b.runner.sim.state.flood!;
      pumpTo(b, f.riseTick + 6);
      pumpTo(b, f.highTick + 6);
      expect(await b.act({ kind: 'low_water' })).toMatchObject({ statusCode: 200 });
      pumpTo(b, f.endTick + 12);
      await heard(() => b.runner.sim.state.flood === undefined && said.some((m) => m.t === 'event' && m.event.type === 'flood.over'));
      const feed = said
        .filter((m): m is Extract<ServerMsg, { t: 'event' }> => m.t === 'event')
        .map((m) => m.event.type);
      // Every round-6 event type is allowed on the page feed.
      for (const type of ['flood.called', 'flood.phase', 'flood.over', 'refuge.rule', 'refuge.entered', 'refuge.turned_away', 'ship.landed']) {
        expect(PAGE_EVENT_TYPES).toContain(type);
      }
      const eventMsgs = said.filter((m): m is Extract<ServerMsg, { t: 'event' }> => m.t === 'event');
      const seqs = eventMsgs.map((m) => m.event.seq);
      expect(new Set(seqs).size).toBe(seqs.length);
      for (const type of ['flood.called', 'flood.over']) {
        expect(feed.filter((x) => x === type)).toHaveLength(1);
        expect(eventCounts(b, type)).toBe(1);
      }
      expect(eventCounts(b, 'flood.phase')).toBeGreaterThanOrEqual(2);
      expect(feed.filter((x) => x === 'flood.phase')).toHaveLength(eventCounts(b, 'flood.phase'));
      const rows = ledgerRows(b);
      expect(eventCounts(b, 'flood.called')).toBe(1);
      expect(eventCounts(b, 'flood.phase')).toBe(3);
      expect(eventCounts(b, 'flood.over')).toBe(1);
      // Called and sent back are the Creator's miracles; the water's going is
      // its own Ledger row.
      expect(rows.filter((r) => r.kind === 'miracle').map((r) => r.summary)).toEqual([
        'Great water.',
        'Send the water back.',
      ]);
      const over = rows.filter((r) => r.kind === 'flood.over');
      expect(over).toHaveLength(1);
      expect(over[0]!.summary).toMatch(/^The great water has gone\./);
      // The calling itself is not written into the history; its coming and going are.
      const history = b.runner.sim.state.history ?? [];
      expect(history.some((h) => h.type === 'miracle' || h.type === 'flood.called')).toBe(false);
      expect(history.some((h) => h.type === 'flood.phase' && h.summary === 'The great water came over the land.')).toBe(true);
      expect(history.some((h) => h.type === 'flood.over' && /great water went back/.test(h.summary))).toBe(true);
    } finally {
      ws.close();
    }
  }, 40_000);

  it('pauses the world when the water begins to rise and when it is gone, with the right reason in the banner', async () => {
    const b = await boot({ autoPauseFlood: true });
    await b.app.app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = b.app.app.server.address() as { port: number };
    const said: ServerMsg[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?world=${b.id}`, {
      headers: { cookie: b.cookie, origin: `http://127.0.0.1:${port}` },
    });
    ws.on('message', (data) => said.push(JSON.parse(String(data)) as ServerMsg));
    const heard = (what: () => boolean) => vi.waitFor(() => expect(what()).toBe(true), { timeout: 5000, interval: 20 });
    try {
      await heard(() => said[0]?.t === 'hello');
      expect(await b.act({ kind: 'high_water', size: 'shores', waitDays: 10 })).toMatchObject({ statusCode: 200 });
      b.runner.setSpeed(5);
      for (let i = 0; i < 80 && !b.runner.pausedBy; i++) {
        b.now.at += 100;
        b.runner.pump(b.now.at);
      }
      expect(b.runner.speed).toBe(0);
      expect(b.runner.pausedBy).toMatchObject({
        trigger: 'flood', text: 'The sea has begun to climb over the land.', resumeSpeed: 5,
      });
      await heard(() => said.some((m) => m.t === 'speed' && m.speed === 0 && m.pausedBy?.trigger === 'flood' && m.pausedBy.text === 'The sea has begun to climb over the land.'));
      const risingSummary = (await b.raw('GET', `/api/worlds/${b.id}`)).json() as {
        pausedBy: { trigger: string; text: string } | null;
      };
      expect(risingSummary.pausedBy).toMatchObject({ trigger: 'flood', text: 'The sea has begun to climb over the land.' });

      b.runner.setSpeed(5);
      for (let i = 0; i < 120 && !b.runner.pausedBy; i++) {
        b.now.at += 100;
        b.runner.pump(b.now.at);
      }
      expect(b.runner.sim.state.flood).toBeUndefined();
      expect(b.runner.speed).toBe(0);
      expect(b.runner.pausedBy).toMatchObject({ trigger: 'flood', resumeSpeed: 5 });
      expect(b.runner.pausedBy!.text).toMatch(/^The great water has gone\./);
      const goneSummary = (await b.raw('GET', `/api/worlds/${b.id}`)).json() as {
        pausedBy: { trigger: string; text: string } | null;
      };
      expect(goneSummary.pausedBy).toMatchObject({ trigger: 'flood', text: b.runner.pausedBy!.text });
      await heard(() => said.some((m) => m.t === 'speed' && m.speed === 0 && m.pausedBy?.trigger === 'flood' && /^The great water has gone\./.test(m.pausedBy.text)));
    } finally {
      ws.close();
    }
  }, 40_000);

  it('a flood world is exported and imported, duplicated, saved as a haven, restored after a hard stop and goes on', async () => {
    const b = await boot({ autoPauseFlood: false });
    expect(await b.act({ kind: 'high_water', size: 'shores', waitDays: 10 })).toMatchObject({ statusCode: 200 });
    const f = b.runner.sim.state.flood!;
    pumpTo(b, f.riseTick + 240);
    b.runner.snapshot('mid-flood');
    const midTick = b.runner.sim.tick;
    expect(b.runner.sim.state.flood).toBeDefined();

    const exported = await b.app.app.inject({
      method: 'GET', url: `/api/worlds/${b.id}/export`, headers: { cookie: b.cookie },
    });
    expect(exported.statusCode).toBe(200);
    const bytes = exported.rawPayload;
    const imported = await b.app.app.inject({
      method: 'POST', url: '/api/worlds/import',
      headers: { ...b.headers, 'content-type': 'application/gzip' }, payload: bytes,
    });
    expect(imported.statusCode).toBe(201);
    const importedId = (imported.json() as { id: string }).id;
    const importedRunner = b.app.worlds.get(importedId) as WorldRunner;
    expect(importedRunner.sim.state.flood).toBeDefined();
    expect(stateHash(importedRunner.sim)).toBe(stateHash(b.runner.sim));

    const duplicate = await b.app.app.inject({
      method: 'POST', url: '/api/worlds/import',
      headers: { ...b.headers, 'content-type': 'application/gzip' }, payload: bytes,
    });
    expect(duplicate.statusCode).toBe(201);
    const duplicateId = (duplicate.json() as { id: string }).id;
    expect(duplicateId).not.toBe(importedId);
    const duplicateRunner = b.app.worlds.get(duplicateId) as WorldRunner;
    expect(stateHash(duplicateRunner.sim)).toBe(stateHash(b.runner.sim));
    expect(duplicateRunner.sim.state.flood).toMatchObject({ size: 'shores' });

    // The imported copy goes on to the end of the water.
    pumpRunner(importedRunner, b.now, () => importedRunner.sim.state.flood === undefined);
    expect(importedRunner.sim.state.flood).toBeUndefined();
    expect(importedRunner.sim.tick).toBeGreaterThan(midTick);
    expect(stateHash(duplicateRunner.sim)).not.toBe(stateHash(importedRunner.sim));

    // Save the mid-flood world as a haven; the haven has no flood and lives on.
    const state = b.runner.sim.state;
    const [mx, my] = state.map!.meadow;
    const messengerId = b.runner.sim.createHuman({ name: 'Moss', sex: 'F', x: mx, y: my, surprise: true, ageYears: 39 }).humanId;
    const followerId = b.runner.sim.createHuman({ name: 'Fern', sex: 'M', x: mx + 1, y: my, surprise: true, ageYears: 30 }).humanId;
    const messenger = state.humans.find((h) => h.id === messengerId) as Human;
    const follower = state.humans.find((h) => h.id === followerId) as Human;
    expect(chooseMessenger(state, messenger.id)).toBe('ok');
    follower.belief.messenger = { messengerId: messenger.id, status: 'follower' };
    for (const h of [messenger, follower]) {
      h.alive = false;
      h.deathTick = b.runner.sim.tick;
      h.deathCause = 'illness';
    }
    endAge(state, 'death');
    const granted = await b.app.app.inject({
      method: 'POST', url: `/api/worlds/${b.id}/havens`, headers: b.headers,
      payload: { humanIds: [messenger.id, follower.id] },
    });
    expect(granted.statusCode, granted.body).toBe(201);
    const havenId = (granted.json() as { havenWorldId: string }).havenWorldId;
    const haven = b.app.worlds.get(havenId) as WorldRunner;
    expect(haven.sim.state.flood).toBeUndefined();
    expect(haven.sim.state.config.kind).toBe('haven');
    expect(haven.sim.state.humans.filter((h) => h.alive).length).toBe(2);
    pumpRunner(haven, b.now, () => haven.sim.tick >= 12);
    expect(haven.sim.tick).toBeGreaterThanOrEqual(12);
    expect(haven.sim.state.flood).toBeUndefined();

    // Hard stop in the middle: a fresh registry opens the mid-flood snapshot and goes on.
    const reloaded = new WorldRegistry({ db: b.app.db, now: () => b.now.at });
    reloaded.loadAll();
    const again = reloaded.get(b.id) as WorldRunner;
    expect(again).toBeDefined();
    expect(again.sim.state.flood).toBeDefined();
    expect(again.sim.state.flood!.phase).toBe('rising');
    expect(again.sim.tick).toBe(midTick);
    pumpRunner(again, b.now, () => again.sim.state.flood === undefined);
    expect(again.sim.state.flood).toBeUndefined();
    expect(again.sim.tick).toBeGreaterThan(midTick);
  }, 60_000);

  it('refuses a time skip while the water stands and allows it right after, keeping the counter', async () => {
    const b = await boot({ autoPauseFlood: false });
    expect(await b.act({ kind: 'high_water', size: 'shores', waitDays: 10 })).toMatchObject({ statusCode: 200 });
    const refused = await b.control({ fastForwardYears: 20 });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ error: 'flood_running' });
    expect(await b.act({ kind: 'low_water' })).toMatchObject({ statusCode: 200 });
    expect(b.runner.sim.state.flood).toBeUndefined();
    const beforeTick = b.runner.sim.tick;
    const beforeTotal = b.runner.sim.state.interventions ?? 0;
    expect(beforeTotal).toBeGreaterThanOrEqual(2);
    const skipped = await b.control({ fastForwardYears: 1 });
    expect(skipped.statusCode, skipped.body).toBe(200);
    expect(b.runner.sim.tick).toBeGreaterThan(beforeTick + 17_000);
    expect(b.runner.sim.state.flood).toBeUndefined();
    const view = await b.get<{ tally: { total: number; uncounted: number } }>('interventions');
    expect(view.tally.total).toBe(beforeTotal);
    expect(view.tally.uncounted).toBe(0);
    // It really can be called again after the skipped year.
    expect(await b.act({ kind: 'high_water', size: 'shores', waitDays: 10 })).toMatchObject({ statusCode: 200 });
  }, 60_000);

  it('worlds from versions 1.0.0 to 2.0.0 open with no flood and an empty tally with the right uncounted', async () => {
    const b = await boot();
    const parsed = JSON.parse(Buffer.from(b.runner.sim.snapshot()).toString('utf8')) as {
      schema: number; state: Record<string, unknown>;
    };
    const config = JSON.stringify({
      ...DEFAULT_WORLD_CONFIG, seed: 22, size: 'S', name: 'Old world',
      vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false },
    });
    const versions: Array<[string, number]> = [['1.0.0', 0], ['1.5.0', 2], ['2.0.0', 3]];
    for (const [version, total] of versions) {
      const id = `w_old${version.replace(/\./g, '')}`;
      const state = JSON.parse(JSON.stringify(parsed.state)) as Record<string, unknown>;
      delete state.flood;
      delete state.silt;
      delete state.waterAsked;
      delete state.interventionTally;
      delete state.acts;
      if (version === '1.0.0') {
        delete state.persecutions;
        delete state.exoduses;
      }
      state.interventions = total;
      const tick = Number(state.tick ?? 0);
      const stamp = new Date(1_700_000_000_000).toISOString();
      b.app.db.prepare(
        'INSERT INTO worlds (id, name, seed, config_json, created_at, tick, speed, snapshot_tick, deleted) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 0)',
      ).run(id, `Old ${version}`, 22, config, stamp, tick, tick);
      b.app.db.prepare(
        'INSERT INTO snapshots (world_id, tick, schema, data, created_at) VALUES (?, ?, 1, ?, ?)',
      ).run(id, tick, Buffer.from(JSON.stringify({ schema: 1, state })), stamp);
    }
    b.app.worlds.loadAll();
    for (const [version, total] of versions) {
      const id = `w_old${version.replace(/\./g, '')}`;
      const res = await b.raw('GET', `/api/worlds/${id}`);
      expect(res.statusCode, res.body).toBe(200);
      expect((res.json() as { fault?: unknown }).fault ?? null).toBeNull();
      const runner = b.app.worlds.get(id) as WorldRunner;
      expect(runner.sim.state.flood).toBeUndefined();
      const view = await b.get<{ tally: { total: number; uncounted: number; acts: Array<{ count: number }> } }>('interventions', id);
      expect(view.tally.total).toBe(total);
      expect(view.tally.acts.every((a) => a.count === 0)).toBe(true);
      expect(view.tally.uncounted).toBe(total);
      const before = runner.sim.tick;
      pumpRunner(runner, b.now, () => runner.sim.tick >= before + 24, 20);
      expect(runner.sim.tick).toBeGreaterThan(before);
      expect(runner.fault).toBeNull();
    }
  }, 60_000);

  it('a message that warns works while the world is paused and people know as soon as it runs', async () => {
    const b = await boot({ autoPauseFlood: false });
    const ash = b.runner.sim.state.humans[0]!;
    expect(await b.act({ kind: 'high_water', size: 'shores', waitDays: 10 })).toMatchObject({ statusCode: 200 });
    expect(b.runner.speed).toBe(0);
    const thread = await b.raw('POST', `/api/worlds/${b.id}/threads`, { humanIds: [ash.id] });
    expect([200, 201]).toContain(thread.statusCode);
    const threadId = (thread.json() as { id: number }).id;
    const posted = await b.raw('POST', `/api/worlds/${b.id}/threads/${threadId}/messages`, {
      text: 'A great water is coming. It will cover every village.',
    });
    expect(posted.statusCode, posted.body).toBe(200);
    expect(b.runner.speed).toBe(0);
    const warned = b.runner.sim.state.flood?.warned?.[ash.id];
    expect(warned).toMatchObject({ by: 'voice', fromId: null });
    expect(warned!.sure).toBeGreaterThan(0.2);
    const tickBefore = b.runner.sim.tick;
    b.runner.setSpeed(5);
    b.now.at += 100;
    b.runner.pump(b.now.at);
    expect(b.runner.sim.tick).toBeGreaterThan(tickBefore);
    expect(b.runner.sim.state.flood?.warned?.[ash.id]).toBeDefined();
  }, 30_000);

  it('a haven, an empty world and a world of children answer every wonder without a 500', async () => {
    const b = await boot();
    const newWorld = async (name: string, seed: number): Promise<WorldRunner> => {
      const res = await b.raw('POST', '/api/worlds', {
        config: {
          ...DEFAULT_WORLD_CONFIG, seed, size: 'S', name,
          vows: { ...DEFAULT_WORLD_CONFIG.vows, noWonders: false, worldNotPeople: false, addressMode: 'anyone' },
        },
      });
      expect(res.statusCode, res.body).toBe(201);
      return b.app.worlds.get((res.json() as { id: string }).id) as WorldRunner;
    };
    const addChild = async (runner: WorldRunner, name: string, ageYears: number): Promise<number> => {
      const [mx, my] = runner.sim.state.map!.meadow;
      const id = runner.sim.createHuman({ name, sex: 'F', ageYears: 20, x: mx, y: my, surprise: true }).humanId;
      const h = runner.sim.state.humans.find((x) => x.id === id)!;
      h.birthTick = runner.sim.state.tick - ageYears * TICKS_PER_YEAR;
      return id;
    };
    const empty = await newWorld('Empty', 31);
    const children = await newWorld('Children', 32);
    await addChild(children, 'Pip', 5);
    await addChild(children, 'Kit', 8);
    const parent = await newWorld('Haven parent', 33);
    await addChild(parent, 'Ash', 25);
    await addChild(parent, 'Cedar', 26);

    // A haven from the parent world.
    const state = parent.sim.state;
    const [mx, my] = state.map!.meadow;
    const messengerId = parent.sim.createHuman({ name: 'Moss', sex: 'F', x: mx, y: my, surprise: true, ageYears: 39 }).humanId;
    const followerId = parent.sim.createHuman({ name: 'Fern', sex: 'M', x: mx + 1, y: my, surprise: true, ageYears: 30 }).humanId;
    const messenger = state.humans.find((h) => h.id === messengerId) as Human;
    const follower = state.humans.find((h) => h.id === followerId) as Human;
    expect(chooseMessenger(state, messenger.id)).toBe('ok');
    follower.belief.messenger = { messengerId: messenger.id, status: 'follower' };
    for (const h of [messenger, follower]) {
      h.alive = false;
      h.deathTick = parent.sim.tick;
      h.deathCause = 'illness';
    }
    endAge(state, 'death');
    const granted = await b.raw('POST', `/api/worlds/${parent.id}/havens`, { humanIds: [messenger.id, follower.id] });
    expect(granted.statusCode, granted.body).toBe(201);
    const haven = b.app.worlds.get((granted.json() as { havenWorldId: string }).havenWorldId) as WorldRunner;
    expect(haven).toBeDefined();

    for (const [name, runner] of [['haven', haven], ['empty', empty], ['children', children]] as const) {
      const tiles = ((): Array<[number, number]> => {
        const m = runner.sim.state.map!;
        const out: Array<[number, number]> = [];
        for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) {
          if (['ocean', 'shallows', 'lake', 'river', 'ford'].includes(BIOMES[m.biome[y * m.size + x]!]!)) continue;
          if (runner.sim.state.structures.some((s) => s.x === x && s.y === y)) continue;
          if (runner.sim.state.nodes.some((n) => n.x === x && n.y === y)) continue;
          out.push([x, y]);
        }
        return out;
      })();
      let ti = 0;
      const living = runner.sim.state.humans.filter((h) => h.alive);
      for (const kind of WONDER_IDS) {
        const def = WONDERS[kind];
        const body: Record<string, unknown> = { kind };
        if (def.target === 'person' && living[0]) body.targetId = living[0].id;
        if (def.target === 'tile') {
          const [x, y] = tiles[ti++ % tiles.length]!;
          body.x = x;
          body.y = y;
        }
        const res = await b.raw('POST', `/api/worlds/${runner.id}/miracles`, body);
        expect(res.statusCode, `${name} ${kind}: ${res.body}`).not.toBe(500);
        const json = res.json() as { summary?: unknown; error?: unknown; message?: unknown };
        if (res.statusCode === 200) {
          expect(typeof json.summary, `${name} ${kind}`).toBe('string');
          expect(String(json.summary).length, `${name} ${kind}`).toBeGreaterThan(0);
        } else {
          expect(typeof json.error, `${name} ${kind}`).toBe('string');
          expect(typeof json.message, `${name} ${kind}`).toBe('string');
          expect(String(json.message).length, `${name} ${kind}`).toBeGreaterThan(0);
        }
      }
    }
  }, 90_000);
});
