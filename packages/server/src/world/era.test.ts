import { BIOMES, DEFAULT_WORLD_CONFIG, TICKS_PER_YEAR, calendarAt } from '@qh/contracts';
import { ecoAdapter, type Adapters, type RouteStatus } from '@qh/mind';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../db/db.js';
import { migrate } from '../db/migrate.js';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import { WorldRegistry, type WorldRunner } from './registry.js';

const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);

function spawnOnLand(runner: WorldRunner, n: number): number[] {
  const map = runner.sim.state.map!;
  const [mx, my] = map.meadow;
  const ids: number[] = [];
  for (let r = 0; r <= 10 && ids.length < n; r++) {
    for (let dy = -r; dy <= r && ids.length < n; dy++) {
      for (let dx = -r; dx <= r && ids.length < n; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (WATER.has(BIOMES[map.biome[y * map.size + x]!] ?? 'ocean')) continue;
        const i = ids.length;
        ids.push(
          runner.sim.createHuman({
            name: ['Ash', 'Cedar', 'Rowan', 'Tam', 'Wren', 'Birch'][i % 6]!,
            sex: i % 2 === 0 ? 'F' : 'M',
            x,
            y,
            surprise: true,
            ageYears: 24,
          }).humanId,
        );
      }
    }
  }
  if (ids.length < n) throw new Error('no land near meadow');
  return ids;
}

function ecoAdapters(): Adapters {
  const eco = ecoAdapter();
  const status = (): RouteStatus => ({ provider: 'eco', model: 'eco', status: 'eco' });
  return { byTier: { smart: eco, fast: eco, bulk: eco }, status: { smart: status(), fast: status(), bulk: status() } };
}

describe('P7.2 era runner and control route', () => {
  it('runEra: pauses the world, reports progress, advances whole years, ledgers and snapshots the era', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qh-era-'));
    const db: Db = openDb(join(dir, 'x.db'));
    migrate(db);
    try {
      const reg = new WorldRegistry({ db, now: Date.now });
      const runner = reg.create({ ...DEFAULT_WORLD_CONFIG, seed: 1, size: 'S', name: 'era' });
      spawnOnLand(runner, 6);
      runner.setSpeed(2);
      expect(runner.summary().running).toBe(true);

      const progress: Array<{ fraction: number; year: number }> = [];
      const unsub = runner.onEra((fraction, year) => progress.push({ fraction, year }));
      const summary = await runner.runEra(10);
      unsub();

      expect(runner.eraRunning).toBe(false);
      expect(summary.running).toBe(false);
      expect(summary.eraRunning).toBe(false);
      expect(summary.year).toBe(11);
      expect(runner.sim.tick).toBe(10 * TICKS_PER_YEAR);
      expect(calendarAt(runner.sim.tick).year).toBe(11);
      expect(progress).toHaveLength(10);
      for (let i = 1; i < progress.length; i++) {
        expect(progress[i]!.fraction).toBeGreaterThan(progress[i - 1]!.fraction);
      }
      expect(progress.at(-1)!.fraction).toBe(1);
      expect(progress.at(-1)!.year).toBe(10);
      expect(runner.sim.state.eraModel).not.toBeNull();
      expect(runner.sim.state.eraModel!.aggregates.length).toBeGreaterThanOrEqual(1);

      const ledger = db
        .prepare("SELECT kind, summary FROM ledger WHERE world_id = ? AND kind LIKE 'era.%' ORDER BY seq")
        .all(runner.id) as unknown as Array<{ kind: string; summary: string }>;
      expect(ledger.map((r) => r.kind)).toEqual(['era.started', 'era.finished']);
      expect(ledger[0]!.summary).toBe('Era: Year 1–10');
      expect(ledger[1]!.summary).toMatch(/^Era ended: \d+ people$/);
      const events = db
        .prepare("SELECT type FROM events WHERE world_id = ? AND type LIKE 'era.%' ORDER BY seq")
        .all(runner.id) as unknown as Array<{ type: string }>;
      expect(events.map((e) => e.type)).toEqual(['era.started', 'era.finished']);

      // a second era starts where the first ended
      const second = await runner.runEra(5);
      expect(second.year).toBe(16);
      expect(runner.sim.tick).toBe(15 * TICKS_PER_YEAR);

      await expect(runner.runEra(0)).rejects.toThrow('invalid_input');
      await expect(runner.runEra(1001)).rejects.toThrow('invalid_input');
    } finally {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('HTTP: fastForwardYears runs an era and pauses the world; Creator actions return 409 era_running during one', async () => {
    const t: TestApp = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const cookie = await doSetup(t);
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S', name: 'Era isle' } },
      });
      expect(res.statusCode).toBe(201);
      const id = (res.json() as { id: string }).id;
      const runner = t.worlds.get(id) as WorldRunner;
      const ids = spawnOnLand(runner, 4);
      const thread = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/threads`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { humanIds: [ids[0]] },
      });
      expect(thread.statusCode).toBe(200);
      const tid = (thread.json() as { id: number }).id;

      // run the world first: the era pauses it
      const run = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/control`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { speed: 1 },
      });
      expect(run.statusCode).toBe(200);
      expect((run.json() as { running: boolean }).running).toBe(true);

      // during an era every Creator action is refused
      runner.eraRunning = true;
      const msg = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/threads/${tid}/messages`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { text: 'hello', kind: 'speech' },
      });
      expect(msg.statusCode).toBe(409);
      expect(msg.json()).toMatchObject({ error: 'era_running' });
      const newThread = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/threads`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { humanIds: [ids[1]] },
      });
      expect(newThread.statusCode).toBe(409);
      expect(newThread.json()).toMatchObject({ error: 'era_running' });
      const miracle = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/miracles`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { kind: 'rain' },
      });
      expect(miracle.statusCode).toBe(409);
      expect(miracle.json()).toMatchObject({ error: 'era_running' });
      runner.eraRunning = false;

      const bad = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/control`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { fastForwardYears: 1001 },
      });
      expect(bad.statusCode).toBe(400);

      const ff = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/control`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { fastForwardYears: 10 },
      });
      expect(ff.statusCode).toBe(200);
      const summary = ff.json() as { year: number; running: boolean; eraRunning: boolean };
      expect(summary.year).toBe(11);
      expect(summary.running).toBe(false);
      expect(summary.eraRunning).toBe(false);
      const world = await t.app.inject({ method: 'GET', url: `/api/worlds/${id}`, headers: { cookie } });
      expect(world.statusCode).toBe(200);
      expect(world.json()).toMatchObject({ year: 11, running: false, eraRunning: false });
      // rematerialization replaced the people: a new thread with a living person works again
      const living = runner.sim.state.humans.find((h) => h.alive)!;
      expect(living).toBeDefined();
      const freshThread = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/threads`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { humanIds: [living.id] },
      });
      expect(freshThread.statusCode).toBe(200);
      const after = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/threads/${(freshThread.json() as { id: number }).id}/messages`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { text: 'still there?', kind: 'speech' },
      });
      expect(after.statusCode).toBe(200);
    } finally {
      await t.close();
    }
  }, 60_000);
});
