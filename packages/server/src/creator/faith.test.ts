import { DEFAULT_WORLD_CONFIG, TICKS_PER_YEAR } from '@qh/contracts';
import { faithDaily, worldFaith } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

/** The fixture from the plan: stances, thoughts and prayers over five days. */
interface Day {
  stances: number[];
  thoughts: number;
  prayers: number;
}

function seedDay(sim: WorldRunner['sim'], humanId: number, day: number, d: Day): void {
  const key = `${day}:${humanId}`;
  const row = {
    count: d.stances.length,
    stanceSum: d.stances.reduce((a, b) => a + b, 0),
    mentions: d.stances.length,
    thinks: d.thoughts,
    emotions: {},
    signatures: {},
  };
  sim.state.mindTagsDaily[key] = row;
  for (let i = 0; i < d.prayers; i++) {
    sim.state.prayers.push({
      id: sim.state.nextPrayerId++,
      humanId,
      // day d means tick d*144 - 36 (the day index is offset by 36 ticks)
      tick: day * 144 - 36,
      text: 'Hear me.',
      status: 'open',
      chargedThroughDay: -1,
    });
  }
}

function closeTo(actual: number, expected: number) {
  expect(Math.abs(actual - expected)).toBeLessThan(1e-9);
}

describe('P4.4 faith', () => {
  it('reproduces the hand-computed five-day fixture exactly', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const res = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 5, size: 'S', name: 'Faith isle' } },
      });
      const id = (res.json() as { id: string }).id;
      const runner = t.worlds.get(id) as WorldRunner;
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
      const h = sim.state.humans.find((x) => x.id === a)!;
      h.belief.heardVoice = true;
      h.belief.firstHeardTick = 0;

      seedDay(sim, a, 0, { stances: [1, 0.5], thoughts: 4, prayers: 1 });
      seedDay(sim, a, 1, { stances: [], thoughts: 0, prayers: 0 });
      seedDay(sim, a, 2, { stances: [-1], thoughts: 0, prayers: 0 });
      seedDay(sim, a, 3, { stances: [], thoughts: 0, prayers: 0 });
      seedDay(sim, a, 4, { stances: [], thoughts: 0, prayers: 0 });

      // Day 0: T = (0.75+1)/2 = 0.875 (mean stance 0.75), A = min(1, 5/3) = 1,
      // X = min(1, 1) = 1. All three warm-start at α = 1.
      faithDaily(sim.state, 0);
            closeTo(h.belief.components.T, 0.875);
      closeTo(h.belief.components.A, 1);
      closeTo(h.belief.components.X, 1);
      closeTo(h.belief.faith, 100 * (0.35 * 0.875 + 0.3 + 0.35));
      expect(h.belief.counts).toEqual({ T: 1, A: 1, X: 1 });

      // Day 1: no utterances (T untouched) and nothing at all (A and X fall).
      faithDaily(sim.state, 1);
      closeTo(h.belief.components.T, 0.875);
      closeTo(h.belief.components.A, 1 - 0.5 * (1 - 0)); // α = max(1/2, 0.07)
      closeTo(h.belief.components.X, 1 - 0.5 * (1 - 0));
      expect(h.belief.counts).toEqual({ T: 1, A: 2, X: 2 });

      // Day 2: one utterance at stance −1 → talk = 0. The second real update of
      // T uses α = 1/2 (the warm start counts updates, not days).
      faithDaily(sim.state, 2);
      closeTo(h.belief.components.T, 0.4375);
      // Days 3 and 4 keep pulling A down: 1 → ½ → ⅓ → ¼ → ⅕.
      faithDaily(sim.state, 3);
      faithDaily(sim.state, 4);
      closeTo(h.belief.components.A, 0.2);
      // T moved once more on day 2 and never again (no mentions after it).
      closeTo(h.belief.components.T, 0.4375);
      expect(h.belief.counts).toEqual({ T: 2, A: 5, X: 5 });
      // faith = 100·(0.35·0.4375 + 0.30·0.2 + 0.35·0.2) = 28.3125
      closeTo(h.belief.faith, 28.3125);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('fades attention at α_min once the warm start is over', async () => {
    const t = await makeTestApp();
    try {
      const world = await makeWorld(t);
      const h = world.human;
      h.belief.heardVoice = true;
      h.belief.firstHeardTick = 0;
      h.belief.components = { T: 0, A: 1, X: 0 };
      h.belief.counts = { T: 1, A: 15, X: 1 };
      for (let day = 0; day < 30; day++) faithDaily(world.sim.state, day);
      // 30 days at α = 0.07 from 1 toward 0: (1 − 0.07)^30.
      closeTo(h.belief.components.A, Math.pow(0.93, 30));
    } finally {
      await t.close();
    }
  }, 20_000);

  it('keeps someone who never heard of the voice at zero', async () => {
    const t = await makeTestApp();
    try {
      const world = await makeWorld(t);
      const h = world.human;
      sim(world).mindTagsDaily[`0:${h.id}`] = {
        count: 1,
        stanceSum: 1,
        mentions: 1,
        thinks: 1,
        emotions: {},
        signatures: {},
      };
      h.belief.components = { T: 0, A: 0, X: 0 };
      h.belief.counts = { T: 0, A: 0, X: 0 };
      faithDaily(world.sim.state, 0);
      expect(h.belief.faith).toBe(0);
      expect(h.belief.components).toEqual({ T: 0, A: 0, X: 0 });
    } finally {
      await t.close();
    }
  }, 20_000);

  it('earns nothing from merely knowing a rule', async () => {
    const t = await makeTestApp();
    try {
      const world = await makeWorld(t);
      const h = world.human;
      h.belief.heardVoice = true;
      h.belief.firstHeardTick = 0;
      world.sim.state.rules.push({
        id: 1,
        messageId: 0,
        mode: 'FORBID',
        action: 'EAT_FROM',
        target: { kind: 'landmark', id: 'violet_tree' },
        text: 'Do not eat the fruit of the Violet Tree',
        checkable: true,
        compiledBy: 'template',
        confidence: 0.7,
      });
      h.belief.knownRules = [{ ruleId: 1, fidelity: 1 }];
      for (let day = 0; day < 10; day++) faithDaily(world.sim.state, day);
      // No covenant test fired and no practice act happened: X stays 0 and the
      // last day's action value is 0 (not 1 for passive obedience).
      expect(h.belief.components.X).toBe(0);
      const last = world.sim.state.faithLedger.at(-1)!;
      expect(last.action).toBe(0);
      expect(h.belief.faith).toBe(0);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('averages world faith over the living aged five and up, and leaves a trail', async () => {
    const t = await makeTestApp();
    try {
      const world = await makeWorld(t);
      const h = world.human;
      h.belief.heardVoice = true;
      h.belief.firstHeardTick = 0;
      h.belief.components = { T: 1, A: 1, X: 1 };
      h.belief.counts = { T: 1, A: 1, X: 1 };
      h.belief.faith = 60;
      // A child of three must not drag the world mean down.
      const [mx, my] = world.sim.state.map!.meadow;
      const child = world.sim.createHuman({
        name: 'Little Fern',
        sex: 'F',
        x: mx + 2,
        y: my,
        surprise: true,
        ageYears: 16,
      }).humanId;
      const c = world.sim.state.humans.find((x) => x.id === child)!;
      c.birthTick = world.sim.state.tick - 3 * TICKS_PER_YEAR;
      c.belief.faith = 0;
      expect(worldFaith(world.sim.state)).toBeCloseTo(60, 9);
      faithDaily(world.sim.state, 0);
      const row = world.sim.state.faithLedger.at(-1)!;
      expect(row).toHaveProperty('talk');
      expect(row).toHaveProperty('attention');
      expect(row).toHaveProperty('action');

      // And the row reaches the database at the next midnight, with its parts.
      world.runner.setSpeed(1);
      const now = { ms: 1_700_002_000_000 };
      for (let i = 0; i < 80; i++) {
        now.ms += 1000;
        world.runner.pump(now.ms);
      }
      const dbRow = t.db
        .prepare("SELECT * FROM stats WHERE world_id = ? AND scope = ? ORDER BY day_index LIMIT 1")
        .get(world.id, `human:${h.id}`) as { extra_json: string } | undefined;
      expect(dbRow).toBeDefined();
      const extra = JSON.parse(dbRow!.extra_json) as { talk: number | null; attention: number; action: number };
      expect(extra).toHaveProperty('talk');
      expect(extra).toHaveProperty('attention');
      expect(extra).toHaveProperty('action');
    } finally {
      await t.close();
    }
  }, 30_000);
});

interface Booted {
  id: string;
  cookie: string;
  runner: WorldRunner;
  sim: WorldRunner['sim'];
  human: WorldRunner['sim']['state']['humans'][number];
}

function sim(world: Booted): WorldRunner['sim']['state'] {
  return world.sim.state;
}

async function makeWorld(t: TestApp): Promise<Booted> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 9, size: 'S', name: 'Faith isle' } },
  });
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const [mx, my] = runner.sim.state.map!.meadow;
  const humanId = runner.sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
  return {
    id,
    cookie,
    runner,
    sim: runner.sim,
    human: runner.sim.state.humans.find((x) => x.id === humanId)!,
  };
}
