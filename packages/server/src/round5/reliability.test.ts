import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openDb, type Db } from '../db/db.js';
import { migrate } from '../db/migrate.js';
import { WorldRegistry } from '../world/registry.js';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';

function dbHost(now: () => number = Date.now): {
  dir: string;
  db: Db;
  now: () => number;
  close: () => void;
} {
  const dir = mkdtempSync(join(tmpdir(), 'qh-rel-'));
  const db = openDb(join(dir, 'x.db'));
  migrate(db);
  return {
    dir,
    db,
    now,
    close: () => {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function count(db: Db, sql: string, ...params: unknown[]): number {
  return Number((db.prepare(sql).get(...params) as { n: number }).n);
}

describe('R5.11 server reliability', () => {
  it('isolates a failing world, keeps other worlds running, ignores bad listeners and recovers from its snapshot', () => {
    const now = 1_700_000_000_000;
    const h = dbHost(() => now);
    try {
      const registry = new WorldRegistry({ db: h.db, now: h.now });
      const bad = registry.create({ seed: 1, size: 'S', name: 'Bad world' });
      const good = registry.create({ seed: 2, size: 'S', name: 'Good world' });
      bad.setSpeed(5);
      good.setSpeed(5);
      const failingStep = () => {
        throw new Error('sim exploded');
      };
      (bad.sim as unknown as { step: (n: number) => unknown }).step = failingStep;

      expect(() => bad.pump(now + 1000)).not.toThrow();
      expect(bad.fault).toMatchObject({ code: 'pump_error', message: 'sim exploded', count: 1 });
      expect(bad.speed).toBe(0);
      expect(bad.pump(now + 2000)).toBe(0);
      expect(bad.diagnostics()).toMatchObject({
        fault: expect.objectContaining({ code: 'pump_error', message: 'sim exploded' }),
        snapshotValid: true,
        events: 0,
      });
      // The summary/list endpoints can still describe the faulted world.
      const summaries = registry.list().map((r) => r.summary());
      expect(summaries.find((s) => s.id === bad.id)!.fault).toMatchObject({ code: 'pump_error' });
      expect(summaries.find((s) => s.id === good.id)!.fault).toBeNull();

      // The healthy world still advances while the broken one is paused.
      const goodBefore = good.sim.tick;
      expect(good.pump(now + 1000)).toBeGreaterThan(0);
      expect(good.sim.tick).toBeGreaterThan(goodBefore);
      expect(good.fault).toBeNull();

      // A throwing WebSocket/subscriber must not fault or stop the world.
      good.onEvents(() => {
        throw new Error('bad subscriber');
      });
      good.setSpeed(5);
      const tickBeforeListener = good.sim.tick;
      expect(() => good.pump(now + 2000)).not.toThrow();
      expect(good.sim.tick).toBeGreaterThan(tickBeforeListener);
      expect(good.fault).toBeNull();

      // Recovery restores the last valid snapshot, clears the fault and allows stepping again.
      expect(bad.recover()).toBe(true);
      expect(bad.fault).toBeNull();
      const restored = bad.sim;
      expect(restored.tick).toBe(0);
      bad.setSpeed(5);
      expect(bad.pump(now + 4000)).toBeGreaterThan(0);
      expect(bad.fault).toBeNull();
    } finally {
      h.close();
    }
  });

  it('keeps the real timer loop alive when one world throws', async () => {
    const h = dbHost();
    try {
      const registry = new WorldRegistry({ db: h.db, now: h.now });
      const bad = registry.create({ seed: 8, size: 'S', name: 'Timer bad' });
      const good = registry.create({ seed: 9, size: 'S', name: 'Timer good' });
      bad.setSpeed(5);
      good.setSpeed(5);
      (bad.sim as unknown as { step: (n: number) => unknown }).step = () => {
        throw new Error('timer explosion');
      };
      bad.start();
      good.start();
      await new Promise((resolve) => setTimeout(resolve, 180));
      bad.stop();
      good.stop();
      expect(bad.fault).toMatchObject({ code: 'pump_error', message: 'timer explosion' });
      expect(bad.speed).toBe(0);
      expect(good.fault).toBeNull();
      expect(good.sim.tick).toBeGreaterThan(0);
    } finally {
      h.close();
    }
  });

  it('rolls back a tick transaction on persistence failure and prevents duplicate events after recovery', () => {
    const now = 1_700_000_000_000;
    const h = dbHost(() => now);
    try {
      const registry = new WorldRegistry({ db: h.db, now: h.now });
      const runner = registry.create({ seed: 3, size: 'S', name: 'Disk trouble' });
      runner.setSpeed(5);
      const broken = runner as unknown as { persistEvents: (events: unknown[]) => void };
      const original = runner['persistEvents'];
      broken.persistEvents = () => {
        throw new Error('database unavailable');
      };
      expect(() => runner.pump(now + 1000)).not.toThrow();
      expect(runner.fault).toMatchObject({ code: 'pump_error', message: 'database unavailable' });
      expect(runner.sim.tick).toBe(0);
      expect(count(h.db, 'SELECT COUNT(*) AS n FROM events WHERE world_id = ?', runner.id)).toBe(0);
      expect(count(h.db, 'SELECT COUNT(*) AS n FROM snapshots WHERE world_id = ?', runner.id)).toBe(1);

      // Restore the method, recover from the snapshot and continue; events have unique seq rows.
      delete (runner as unknown as { persistEvents?: unknown }).persistEvents;
      expect(runner['persistEvents']).toBe(original);
      expect(runner.recover()).toBe(true);
      runner.setSpeed(5);
      expect(runner.pump(now + 2000)).toBeGreaterThan(0);
      const dupes = h.db
        .prepare('SELECT COUNT(*) AS n FROM (SELECT seq FROM events WHERE world_id = ? GROUP BY seq HAVING COUNT(*) > 1)')
        .get(runner.id) as { n: number };
      expect(dupes.n).toBe(0);
      expect(count(h.db, 'SELECT COUNT(*) AS n FROM events WHERE world_id = ?', runner.id)).toBeGreaterThan(0);
      expect(runner.fault).toBeNull();
    } finally {
      h.close();
    }
  });

  it('loads the newest valid snapshot when a newer snapshot is corrupt, and isolates an all-corrupt world', () => {
    const now = 1_700_000_000_000;
    const h = dbHost(() => now);
    try {
      const first = new WorldRegistry({ db: h.db, now: h.now });
      const fallback = first.create({ seed: 4, size: 'S', name: 'Fallback world' });
      const unusable = first.create({ seed: 5, size: 'S', name: 'Unusable world' });
      const iso = new Date(now).toISOString();
      // A corrupt newer snapshot for the fallback world; its tick 0 snapshot is still valid.
      h.db
        .prepare('INSERT INTO snapshots (world_id, tick, schema, data, created_at) VALUES (?, 50, 1, ?, ?)')
        .run(fallback.id, Buffer.from('corrupt snapshot bytes'), iso);
      // Every snapshot for the second world is corrupt.
      h.db.prepare('DELETE FROM snapshots WHERE world_id = ?').run(unusable.id);
      h.db
        .prepare('INSERT INTO snapshots (world_id, tick, schema, data, created_at) VALUES (?, 7, 1, ?, ?)')
        .run(unusable.id, Buffer.from('{"schema":1,"state":{}}'), iso);

      const second = new WorldRegistry({ db: h.db, now: h.now });
      expect(() => second.loadAll()).not.toThrow();
      const recovered = second.get(fallback.id)!;
      expect(recovered.fault).toMatchObject({ code: 'snapshot_fallback' });
      expect(recovered.sim.tick).toBe(0);
      expect(recovered.diagnostics().snapshotValid).toBe(false);
      expect(recovered.diagnostics().snapshotIssues.join('\n')).toContain('corrupt');
      expect(recovered.recover()).toBe(true);
      expect(recovered.fault).toBeNull();
      expect(recovered.diagnostics().snapshotValid).toBe(true);
      expect(recovered.diagnostics().snapshotTick).toBe(0);

      const broken = second.get(unusable.id)!;
      expect(broken.fault).toMatchObject({ code: 'snapshot_invalid' });
      expect(broken.diagnostics().snapshotValid).toBe(false);
      expect(broken.speed).toBe(0);
      expect(broken.recover()).toBe(false);
      expect(broken.fault).not.toBeNull();
      // The other world remains available and listable.
      expect(second.list().map((r) => r.id)).toEqual([fallback.id, unusable.id]);
      expect(second.list().every((r) => r.summary().id.length > 0)).toBe(true);
    } finally {
      h.close();
    }
  });

  it('serves diagnostics and recovery over HTTP without affecting unrelated worlds', async () => {
    const t: TestApp = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 6, size: 'S', name: 'Reliability isle' } },
      });
      expect(created.statusCode).toBe(201);
      const id = (created.json() as { id: string }).id;
      const runner = t.worlds.get(id)!;
      const other = t.worlds.create({ ...DEFAULT_WORLD_CONFIG, seed: 7, size: 'S', name: 'Other isle' });
      const now = Date.now();
      runner.setSpeed(5);
      (runner.sim as unknown as { step: (n: number) => unknown }).step = () => {
        throw new Error('forced failure');
      };
      runner.pump(now + 1000);
      expect(runner.fault).toMatchObject({ code: 'pump_error', message: 'forced failure' });

      const diag = await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/diagnostics`, headers: { cookie } });
      expect(diag.statusCode).toBe(200);
      expect(diag.json()).toMatchObject({
        worldId: id,
        speed: 0,
        fault: expect.objectContaining({ code: 'pump_error', message: 'forced failure' }),
        snapshotValid: true,
      });
      const list = await t.app.inject({ method: 'GET', url: '/api/worlds', headers: { cookie } });
      expect(list.statusCode).toBe(200);
      const rows = list.json() as Array<{ id: string; fault: { code: string } | null }>;
      expect(rows.find((r) => r.id === id)!.fault?.code).toBe('pump_error');
      expect(rows.find((r) => r.id === other.id)!.fault).toBeNull();
      const otherControl = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${other.id}/control`,
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { speed: 5 },
      });
      expect(otherControl.statusCode).toBe(200);
      expect((otherControl.json() as { speed: number }).speed).toBe(5);

      const rec = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/recover`,
        headers: { origin: TEST_ORIGIN, cookie },
      });
      expect(rec.statusCode).toBe(200);
      expect(rec.json()).toMatchObject({ id, fault: null, speed: 0 });
      const after = await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/diagnostics`, headers: { cookie } });
      expect(after.json()).toMatchObject({ fault: null, snapshotValid: true });
    } finally {
      await t.close();
    }
  });
});
