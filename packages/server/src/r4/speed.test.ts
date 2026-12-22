// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-SPEED. In v1.2.0 every thought, sentence and event was its own commit, each one waiting for the disk, and one turn of
// the timer took on up to a second's worth of ticks whatever they cost. After a time skip the world crawled, the server
// stopped answering for up to 22 seconds at a time, and Pause took up to 39 seconds to land.
import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { ecoAdapter, type Adapters, type RouteStatus } from '@qh/mind';
import { describe, expect, it, vi } from 'vitest';
import { makeTestApp, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

function ecoAdapters(): Adapters {
  const eco = ecoAdapter();
  const status = (): RouteStatus => ({ provider: 'eco', model: 'eco', status: 'eco' });
  return { byTier: { smart: eco, fast: eco, bulk: eco }, status: { smart: status(), fast: status(), bulk: status() } };
}

const START = 1_700_000_000_000;

/** A village of twelve with Eco minds, one game day old, so the written lines are loaded and the first snapshots are done. */
async function village(now?: () => number): Promise<{ t: TestApp; runner: WorldRunner }> {
  const t = await makeTestApp({ adapters: () => ecoAdapters(), ...(now ? { now } : {}) });
  t.app.qhStore.put({ ui: { autoPause: { ...t.app.qhStore.get().ui.autoPause, prayer: false, death: false, discovery: false, whisper: false, split: false, follower: false, awareness: false, birth: false } } });
  const runner = t.worlds.create({ ...DEFAULT_WORLD_CONFIG, seed: 1, size: 'M' });
  const [x, y] = runner.sim.state.map!.meadow;
  for (let i = 0; i < 12; i++) {
    runner.recordEvents(runner.sim.createHuman({ name: `V${String.fromCharCode(97 + i)}lo`, sex: i % 2 ? 'M' : 'F', x: x + (i % 4), y: y + Math.floor(i / 4), surprise: true }).events);
  }
  return { t, runner };
}

describe('C-SPEED: time runs fast and the server keeps answering', () => {
  it('writes everything one turn does in one commit', async () => {
    let now = START;
    const { t, runner } = await village(() => now);
    try {
      runner.setSpeed(4);
      for (let i = 0; i < 2; i++) runner.pump((now += 1000));
      const exec = vi.spyOn(t.db.raw, 'exec');
      const ticks = runner.pump((now += 1000));
      const commits = exec.mock.calls.filter(([sql]) => sql === 'COMMIT').length;
      exec.mockRestore();
      expect(ticks).toBe(240);
      // v1.2.0: one or more for each of the 40 game hours.
      expect(commits).toBeLessThanOrEqual(2);
    } finally {
      await t.close();
    }
  }, 60_000);

  it('does not wait for the disk at every commit', async () => {
    const t = await makeTestApp();
    try {
      expect(t.db.raw.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' });
      expect(t.db.raw.prepare('PRAGMA synchronous').get()).toEqual({ synchronous: 1 });
    } finally {
      await t.close();
    }
  });

  it('a turn that is out of time does one game hour, and the rest waits for the next turn', async () => {
    let now = START;
    const { t, runner } = await village(() => now);
    try {
      runner.setSpeed(3);
      expect(runner.pump((now += 1000), 0)).toBe(6);
      // 42 of this second's 48 ticks are still due; no time has passed, and none of them are lost.
      expect(runner.pump(now)).toBe(42);
      expect(runner.sim.tick).toBe(48);
      // But what is left over never grows past one second's worth.
      for (let i = 0; i < 5; i++) runner.pump((now += 1000), 0);
      expect(runner.pump(now)).toBeLessThanOrEqual(48);
    } finally {
      await t.close();
    }
  }, 60_000);

  it('at top speed the server answers within half a second, and Pause lands at once', async () => {
    const { t, runner } = await village();
    try {
      runner.setSpeed(4);
      runner.pump(Date.now() + 1000);
      runner.setSpeed(5);
      runner.start();
      let last = performance.now();
      let longest = 0;
      const watch = setInterval(() => {
        const at = performance.now();
        longest = Math.max(longest, at - last);
        last = at;
      }, 10);
      const from = runner.sim.tick;
      await new Promise((r) => setTimeout(r, 3000));
      clearInterval(watch);
      expect(runner.sim.tick - from).toBeGreaterThan(144);
      expect(longest).toBeLessThan(500);
      runner.setSpeed(0);
      const at = runner.sim.tick;
      await new Promise((r) => setTimeout(r, 250));
      expect(runner.sim.tick).toBe(at);
    } finally {
      await t.close();
    }
  }, 120_000);
});
