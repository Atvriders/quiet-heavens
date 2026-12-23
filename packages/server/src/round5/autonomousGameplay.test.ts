import { DEFAULT_SETTINGS, DEFAULT_WORLD_CONFIG, type SimEvent } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

const WATER = new Set(['ocean', 'shallows', 'lake', 'river']);
const NAMES = ['Ash', 'Cedar', 'Rowan', 'Tam', 'Wren', 'Birch', 'Ivy', 'Heath'];

function spawnFounders(runner: WorldRunner, count: number): number[] {
  const sim = runner.sim;
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  const biomes = ['ocean', 'shallows', 'beach', 'grass', 'forest', 'dense_forest', 'scrub', 'desert', 'hills', 'mountain', 'peak', 'river', 'ford', 'lake', 'marsh'];
  const ids: number[] = [];
  for (let r = 0; r <= 12 && ids.length < count; r++) {
    for (let dy = -r; dy <= r && ids.length < count; dy++) {
      for (let dx = -r; dx <= r && ids.length < count; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (WATER.has(biomes[map.biome[y * map.size + x]!] ?? 'ocean')) continue;
        try {
          const res = sim.createHuman({
            name: NAMES[ids.length % NAMES.length]!,
            sex: ids.length % 2 === 0 ? 'F' : 'M',
            x,
            y,
            surprise: true,
            ageYears: 24,
          });
          ids.push(res.humanId);
          runner.recordEvents(res.events);
        } catch {
          // next tile
        }
      }
    }
  }
  if (ids.length < count) throw new Error(`placed ${ids.length}/${count}`);
  return ids;
}

function advance(runner: WorldRunner, clock: { now: number }, days: number): SimEvent[] {
  const events: SimEvent[] = [];
  runner.onEvents((batch) => events.push(...batch));
  runner.setSpeed(5);
  const target = runner.sim.tick + days * 144;
  let guard = 0;
  while (runner.sim.tick < target && guard < 5000) {
    clock.now += 25;
    runner.pump(clock.now);
    guard += 1;
  }
  expect(guard).toBeLessThan(5000);
  runner.setSpeed(0);
  return events;
}

describe('R5.12 autonomous gameplay validation', () => {
  it('lets a six-founder village live autonomously for 25 days through the Eco mind without interventions', async () => {
    const clock = { now: 1_760_000_000_000 };
    const t = await makeTestApp({ now: () => clock.now });
    try {
      const cookie = await doSetup(t);
      const autoPause = Object.fromEntries(Object.keys(DEFAULT_SETTINGS.ui.autoPause).map((k) => [k, false]));
      await t.app.inject({
        method: 'PUT', url: '/api/settings', headers: { cookie, origin: TEST_ORIGIN }, payload: { ui: { autoPause } },
      });
      const runner = t.worlds.create({ ...DEFAULT_WORLD_CONFIG, seed: 3, size: 'S', name: 'Autonomous isle' });
      const founders = spawnFounders(runner, 6);
      expect(founders).toHaveLength(6);
      const events = advance(runner, clock, 25);
      const state = runner.sim.state;
      const alive = state.humans.filter((h) => h.alive);
      expect(runner.fault ?? null).toBeNull();
      expect(runner.sim.tick).toBeGreaterThanOrEqual(25 * 144);
      expect(alive.length).toBeGreaterThanOrEqual(6);
      expect(events.some((e) => e.type === 'human.discovered')).toBe(true);
      expect(events.some((e) => e.type === 'structure.built' || e.type === 'structure.planned')).toBe(true);
      expect(state.structures.length).toBeGreaterThan(0);
      expect(state.publicLog.length).toBeGreaterThan(0);
      // Ordinary actions, not just a scripted mechanic call.
      const actionKinds = new Set<string>();
      for (const h of state.humans) for (const k of Object.keys(h.actionCounts ?? {})) actionKinds.add(k);
      expect(actionKinds.size).toBeGreaterThan(2);
      expect([...actionKinds].some((k) => ['FORAGE', 'DRINK', 'EAT', 'SLEEP', 'GATHER_WOOD', 'MOVE', 'EXPLORE'].includes(k))).toBe(true);
      const mindKinds = (t.db.prepare('SELECT DISTINCT kind FROM mind_log WHERE world_id = ?').all(runner.id) as Array<{ kind: string }>).map((r) => r.kind);
      expect(mindKinds).toContain('PLAN');
      expect(mindKinds.some((k) => k === 'CONVERSE_SCENE' || k === 'REACT' || k === 'REFLECT')).toBe(true);
      const memories = Number((t.db.prepare('SELECT COUNT(*) AS n FROM memories WHERE world_id = ?').get(runner.id) as { n: number }).n);
      expect(memories).toBeGreaterThan(0);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('runs an eight-founder large world and a simultaneous peer without one stopping the other', async () => {
    const clock = { now: 1_760_000_100_000 };
    const t = await makeTestApp({ now: () => clock.now });
    try {
      const cookie = await doSetup(t);
      const autoPause = Object.fromEntries(Object.keys(DEFAULT_SETTINGS.ui.autoPause).map((k) => [k, false]));
      await t.app.inject({
        method: 'PUT', url: '/api/settings', headers: { cookie, origin: TEST_ORIGIN }, payload: { ui: { autoPause } },
      });
      const large = t.worlds.create({ ...DEFAULT_WORLD_CONFIG, seed: 7, size: 'L', name: 'Large autonomous isle' });
      const peer = t.worlds.create({ ...DEFAULT_WORLD_CONFIG, seed: 1, size: 'M', name: 'Peer isle' });
      spawnFounders(large, 8);
      spawnFounders(peer, 2);
      large.setSpeed(5);
      peer.setSpeed(5);
      const targetLarge = large.sim.tick + 3 * 144;
      const targetPeer = peer.sim.tick + 3 * 144;
      let guard = 0;
      while ((large.sim.tick < targetLarge || peer.sim.tick < targetPeer) && guard < 2000) {
        clock.now += 25;
        large.pump(clock.now);
        peer.pump(clock.now);
        guard += 1;
      }
      large.setSpeed(0);
      peer.setSpeed(0);
      expect(guard).toBeLessThan(2000);
      expect(large.fault ?? null).toBeNull();
      expect(peer.fault ?? null).toBeNull();
      expect(large.sim.tick).toBeGreaterThanOrEqual(targetLarge);
      expect(peer.sim.tick).toBeGreaterThanOrEqual(targetPeer);
      expect(large.sim.state.humans.filter((h) => h.alive).length).toBeGreaterThanOrEqual(8);
      expect(peer.sim.state.humans.filter((h) => h.alive).length).toBeGreaterThanOrEqual(2);
    } finally {
      await t.close();
    }
  }, 30_000);
});
