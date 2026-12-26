import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { afterAll, describe, expect, it } from 'vitest';
import { WorldRegistry } from './registry.js';
import { openDb, type Db } from '../db/db.js';
import { migrate } from '../db/migrate.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const cleanups: Array<() => void> = [];
afterAll(() => {
  for (const close of cleanups.splice(0)) close();
});

function host(now: () => number = Date.now) {
  const dir = mkdtempSync(join(tmpdir(), 'qh-worlds-'));
  const db: Db = openDb(join(dir, 'x.db'));
  migrate(db);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    try {
      db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  cleanups.push(close);
  return { dir, db, now, close };
}

describe('world runner', () => {
  it('runs at speed 5 and persists events', () => {
    const h = host();
    try {
      const reg = new WorldRegistry({ db: h.db, now: h.now });
      const runner = reg.create({ seed: 1, size: 'S' });
      runner.setSpeed(5);
      const start = h.now();
      runner.pump(start + 2000);
      expect(runner.sim.tick).toBeGreaterThan(0);
      expect(runner.sim.tick).toBeLessThanOrEqual(2 * 2400);
      const n = h.db.prepare('SELECT COUNT(*) AS n FROM events WHERE world_id = ?').get(runner.id) as { n: number };
      expect(n.n).toBeGreaterThan(0);
      const snap = h.db.prepare('SELECT COUNT(*) AS n FROM snapshots WHERE world_id = ?').get(runner.id) as { n: number };
      expect(snap.n).toBeGreaterThan(0);
    } finally {
      h.close();
    }
  });

  it('caps catch-up at one second worth of ticks after a 60 s stall', () => {
    const h = host();
    try {
      const reg = new WorldRegistry({ db: h.db, now: h.now });
      const runner = reg.create({ seed: 1, size: 'S' });
      runner.setSpeed(5);
      const start = h.now();
      const ticks = runner.pump(start + 60_000);
      expect(ticks).toBeLessThanOrEqual(2400);
      expect(runner.sim.tick).toBeLessThanOrEqual(2400);
    } finally {
      h.close();
    }
  });

  it('keeps the newest three snapshots', () => {
    const h = host();
    try {
      const reg = new WorldRegistry({ db: h.db, now: h.now });
      const runner = reg.create({ seed: 1, size: 'S' });
      for (let i = 0; i < 5; i++) {
        runner.sim.step(10);
        runner.snapshot('test');
      }
      const rows = h.db.prepare('SELECT tick FROM snapshots WHERE world_id = ? ORDER BY tick').all(runner.id) as Array<{ tick: number }>;
      expect(rows.length).toBe(3);
    } finally {
      h.close();
    }
  });

  it('a restarted registry loads the world paused at the snapshot tick', () => {
    const h = host();
    let reg = new WorldRegistry({ db: h.db, now: h.now });
    const runner = reg.create({ seed: 1, size: 'S' });
    runner.setSpeed(5);
    runner.pump(Date.now() + 1500);
    runner.setSpeed(0); // pause snapshots
    const tickAtStop = runner.sim.tick;
    expect(tickAtStop).toBeGreaterThan(0);
    reg.closeAll();
    reg = new WorldRegistry({ db: h.db, now: h.now });
    reg.loadAll();
    const reloaded = reg.get(runner.id);
    expect(reloaded).not.toBeNull();
    expect(reloaded!.speed).toBe(0);
    expect(reloaded!.sim.tick).toBeGreaterThanOrEqual(tickAtStop);
  });

  it('deleting a world removes its rows', () => {
    const h = host();
    try {
      const reg = new WorldRegistry({ db: h.db, now: h.now });
      const runner = reg.create({ ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' });
      runner.sim.step(200);
      runner.snapshot('test');
      expect(reg.delete(runner.id)).toBe(true);
      for (const table of ['worlds', 'snapshots', 'events']) {
        const row = h.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${table === 'worlds' ? 'id' : 'world_id'} = ?`).get(runner.id) as { n: number };
        expect(row.n, table).toBe(0);
      }
      expect(reg.delete('w_doesnotexist')).toBe(false);
    } finally {
      h.close();
    }
  });

  it('world ids match the contract shape', () => {
    const h = host();
    try {
      const reg = new WorldRegistry({ db: h.db, now: h.now });
      const runner = reg.create({ seed: 3, size: 'S' });
      expect(runner.id).toMatch(/^w_[a-z2-7]{12}$/);
    } finally {
      h.close();
    }
  });
});
