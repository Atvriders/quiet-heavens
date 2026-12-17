import { DEFAULT_WORLD_CONFIG, type SimEvent, type WorldConfig } from '@qh/contracts';
import { ecoAdapter, type Adapters, type RouteStatus } from '@qh/mind';
import { Sim } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { makeTestApp } from '../testHelpers.js';
import { MindService } from './mindService.js';

const flush = () => new Promise<void>((r) => setTimeout(r, 0));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function config(seed: number): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size: 'S', name: 'S1 island' };
}

function ecoAdapters(): Adapters {
  const eco = ecoAdapter();
  const status = (): RouteStatus => ({ provider: 'eco', model: 'eco', status: 'eco' });
  return {
    byTier: { smart: eco, fast: eco, bulk: eco },
    status: { smart: status(), fast: status(), bulk: status() },
  };
}

/** S1: the world feels alive on Eco alone. */
describe('S1: an Eco world lives', () => {
  it('two founders eat, drink, sleep, talk and coin words over three days', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const worldId = 'w_s1eco000000000';
      const sim = Sim.create({ worldId, config: config(1) });
      const [mx, my] = sim.state.map!.meadow;
      const a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
      const b = sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true }).humanId;
      sim.setMindRuntime({ maxFocal: 6, maxActive: 18 });
      const mind = new MindService({
        db: t.db,
        settings: () => t.app.qhStore.get(),
        decryptKey: () => null,
        adapters: () => ecoAdapters(),
      });

      const events: SimEvent[] = [];
      while (sim.tick < 3 * 144) {
        if (sim.tick % 6 === 0) {
          for (const r of mind.drainResults(worldId)) events.push(...sim.applyMindResult(r));
          sim.expireMindRequests();
          const reqs = sim.drainMindRequests();
          if (reqs.length > 0) {
            mind.submit(worldId, reqs);
            await flush();
          }
        }
        events.push(...sim.step(1));
      }

      for (const id of [a, b]) {
        const h = sim.state.humans.find((x) => x.id === id)!;
        expect(h.alive).toBe(true);
        expect(h.actionCounts.DRINK ?? 0, `${h.name} drank`).toBeGreaterThan(0);
        expect(h.actionCounts.EAT ?? 0, `${h.name} ate`).toBeGreaterThan(0);
        expect(h.actionCounts.SLEEP ?? 0, `${h.name} slept`).toBeGreaterThan(0);
        expect(h.actionCounts.EXPLORE ?? 0, `${h.name} explored`).toBeGreaterThan(0);
      }

      const speech = events.filter((e) => e.type === 'speech');
      expect(speech.length, 'a conversation happened').toBeGreaterThan(0);

      const coined = events.filter((e) => e.type === 'words.coined');
      const concepts = new Set(coined.map((e) => (e as { concept: string }).concept));
      expect(concepts.size, 'at least three shared words coined').toBeGreaterThanOrEqual(3);
      const shared = Object.keys(sim.state.householdLexicons['h:1'] ?? {});
      expect(shared.length).toBeGreaterThanOrEqual(3);

      expect(sim.views.stats().population).toBe(2);
      await sleep(20);
    } finally {
      await t.close();
    }
  }, 20_000); // wall-clock simulation under a loaded parallel runner; the assertions are unchanged
});
