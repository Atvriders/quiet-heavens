import { DEFAULT_WORLD_CONFIG, type WorldConfig } from '@qh/contracts';
import {
  ecoAdapter,
  mockProvider,
  type Adapters,
  type RouteStatus,
} from '@qh/mind';
import { Sim, type WorldState } from '@qh/sim';
import { stateHash } from '@qh/sim/testing';
import { describe, expect, it } from 'vitest';
import { makeTestApp } from '../testHelpers.js';
import { MindService } from './mindService.js';

const flush = () => new Promise<void>((r) => setTimeout(r, 0));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Wait for the governor to go quiet before closing the database. */
async function idle(mind: MindService): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const s = mind.status();
    if (s.inFlight === 0 && s.queueDepth === 0) return;
    await sleep(10);
  }
}

function config(seed = 1): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size: 'S', name: `p3s-${seed}` };
}

function mockAdapters(mock: { adapter: Adapters['byTier']['fast'] }): Adapters {
  const ok: RouteStatus = { provider: 'anthropic', model: 'claude-mock', status: 'ok' };
  return {
    byTier: { smart: mock.adapter, fast: mock.adapter, bulk: mock.adapter },
    status: { smart: { ...ok }, fast: { ...ok }, bulk: { ...ok } },
  };
}

function ecoAdapters(): Adapters {
  const eco = ecoAdapter();
  const status = (): RouteStatus => ({ provider: 'eco', model: 'eco', status: 'eco' });
  return {
    byTier: { smart: eco, fast: eco, bulk: eco },
    status: { smart: status(), fast: status(), bulk: status() },
  };
}

function planOutput(action = 'GATHER_WOOD') {
  return {
    thought: 'Wood first.',
    intentions: [{ action, target: null, when: 'morning', why: 'the fire is low' }],
    prayer: null,
    prayerTo: null,
    idea: null,
    coin: [],
    tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] },
  };
}

interface MindLogRow {
  request_id: string;
  kind: string;
  output_json: string;
  source: string;
  created_tick: number;
  applied_tick: number | null;
}

describe('P3.5 MindService: plans through the governor', () => {
  it('applies a day-one PLAN at the next game-hour boundary and logs it', async () => {
    let now = 1_700_000_000_000;
    const mock = mockProvider({
      model: 'claude-mock',
      script: [{ kind: 'PLAN', output: planOutput('GATHER_WOOD') }],
    });
    const t = await makeTestApp({ now: () => now, adapters: () => mockAdapters(mock) });
    try {
      const runner = t.worlds.create({ seed: 1, size: 'S' });
      t.worlds.setMind(t.mind);
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
      sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true });
      runner.setSpeed(3);
      for (let i = 0; i < 3; i++) {
        now += 1000;
        runner.pump(now);
        await flush();
      }
      expect(sim.tick).toBe(144);
      // The PLAN result is here, but a request created at 144 applies at 150.
      expect(sim.views.human(a).plan).toBeNull();
      for (let i = 0; i < 2; i++) {
        now += 1000;
        runner.pump(now);
        await flush();
      }
      const plan = sim.views.human(a).plan;
      expect(plan?.source).toBe('llm');
      expect(plan?.steps[0]).toContain('GATHER_WOOD');
      const logs = t.db
        .prepare("SELECT * FROM mind_log WHERE world_id = ? AND kind = 'PLAN'")
        .all(runner.id) as unknown as MindLogRow[];
      expect(logs.length).toBeGreaterThan(0);
      expect(logs[0]!.applied_tick).toBe(150);
      const calls = t.db.prepare('SELECT model, status FROM llm_calls WHERE world_id = ?').all(runner.id) as unknown as Array<{ model: string; status: string }>;
      expect(calls.length).toBeGreaterThan(0);
      expect(calls[0]!.model).toBe('claude-mock');
      expect(JSON.stringify(logs)).not.toContain('key');
    } finally {
      await idle(t.mind);
      await t.close();
    }
  }, 20_000);

  it('never blocks the sim on a slow provider and drops a late PLAN as expired', async () => {
    let now = 1_700_000_000_000;
    const mock = mockProvider({ model: 'claude-mock', delayMs: 400, script: [{ kind: 'PLAN', output: planOutput() }] });
    const t = await makeTestApp({ now: () => now, adapters: () => mockAdapters(mock) });
    try {
      const runner = t.worlds.create({ seed: 1, size: 'S' });
      t.worlds.setMind(t.mind);
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
      sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true });
      runner.setSpeed(3);
      const started = Date.now();
      for (let i = 0; i < 3; i++) {
        now += 1000;
        runner.pump(now);
      }
      // The pump did not wait for the 400 ms provider (a sanity bound only:
      // 144 ticks of sim work on a loaded machine can take seconds).
      expect(Date.now() - started).toBeLessThan(5000);
      expect(sim.tick).toBe(144);
      expect(sim.views.human(a).plan).toBeNull();

      // A day later the PLAN is past its expiry: the result must be dropped.
      sim.step(150);
      runner.setSpeed(1);
      now += 1000;
      runner.pump(now);
      await sleep(450);
      now += 1000;
      runner.pump(now);
      await flush();
      const logs = t.db
        .prepare("SELECT * FROM mind_log WHERE world_id = ? AND kind = 'PLAN'")
        .all(runner.id) as unknown as MindLogRow[];
      expect(logs.some((r) => r.source === 'expired')).toBe(true);
      expect(sim.views.human(a).plan).toBeNull();
      expect(logs.every((r) => r.applied_tick === null)).toBe(true);
    } finally {
      await idle(t.mind);
      await t.close();
    }
  }, 20_000);

  it('falls back to the template when the model output is invalid', async () => {
    let now = 1_700_000_000_000;
    const mock = mockProvider({ model: 'claude-mock', script: [{ kind: 'PLAN', raw: 'this is not JSON at all' }] });
    const t = await makeTestApp({ now: () => now, adapters: () => mockAdapters(mock) });
    try {
      const runner = t.worlds.create({ seed: 1, size: 'S' });
      t.worlds.setMind(t.mind);
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
      sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true });
      runner.setSpeed(3);
      for (let i = 0; i < 7; i++) {
        now += 1000;
        runner.pump(now);
        await flush();
      }
      const plan = sim.views.human(a).plan;
      expect(plan?.source).toBe('template');
      const logs = t.db
        .prepare("SELECT * FROM mind_log WHERE world_id = ? AND kind = 'PLAN'")
        .all(runner.id) as unknown as MindLogRow[];
      expect(logs[0]!.source).toBe('template');
      const call = t.db
        .prepare("SELECT status FROM llm_calls WHERE world_id = ? AND kind = 'PLAN'")
        .get(runner.id) as { status: string } | undefined;
      expect(call?.status).toBe('invalid');
      expect(mock.callCount()).toBeGreaterThanOrEqual(2); // one repair attempt
    } finally {
      await t.close();
    }
  }, 20_000);
});

describe('P3.5 MindService: boundaries and expiry', () => {
  it('applies an Eco result at exactly the next hour boundary and records applied_tick', async () => {
    let now = 1_700_000_000_000;
    const t = await makeTestApp({ now: () => now, adapters: () => ecoAdapters() });
    try {
      const runner = t.worlds.create({ seed: 1, size: 'S' });
      t.worlds.setMind(t.mind);
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
      sim.step(100);
      const req = createRequest(sim, a);
      expect(req.createdTick).toBe(100);
      t.mind.submit(runner.id, [sim.drainMindRequests().find((r) => r.id === req.id) ?? req]);
      await flush();
      runner.setSpeed(1);
      // first pump reaches the 102 boundary, the second applies there
      now += 1000;
      runner.pump(now);
      now += 1000;
      runner.pump(now);
      await flush();
      const row = t.db
        .prepare('SELECT * FROM mind_log WHERE world_id = ? AND request_id = ?')
        .get(runner.id, req.id) as MindLogRow | undefined;
      expect(row?.applied_tick).toBe(102);
    } finally {
      await idle(t.mind);
      await t.close();
    }
  });

  it('logs an expired request with source expired and never applies it', async () => {
    let now = 1_700_000_000_000;
    const t = await makeTestApp({ now: () => now, adapters: () => ecoAdapters() });
    try {
      const runner = t.worlds.create({ seed: 1, size: 'S' });
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true });
      sim.step(144); // one PLAN request stays in the sim, undrained
      sim.step(150); // past the PLAN's day
      runner.setSpeed(1);
      now += 1000;
      runner.pump(now);
      await flush();
      const rows = t.db
        .prepare("SELECT * FROM mind_log WHERE world_id = ? AND source = 'expired'")
        .all(runner.id) as unknown as MindLogRow[];
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((r) => r.applied_tick === null)).toBe(true);
    } finally {
      await idle(t.mind);
      await t.close();
    }
  }, 20_000);
});

function createRequest(sim: Sim, humanId: number) {
  const req = {
    id: `${sim.state.worldId}:manual`,
    worldId: sim.state.worldId,
    kind: 'REACT' as const,
    tier: 'fast' as const,
    priority: 2 as const,
    createdTick: sim.tick,
    expiresTick: sim.tick + 288,
    subjects: [humanId],
    persons: [],
    situation: null,
    payload: { eventText: 'A bird fell.' },
    memoryQuery: 'bird',
  };
  sim.state.mindRequests.push(req);
  return req;
}

describe('P3.5 determinism and replay', () => {
  it('answers each copy of the same save once, even with matching request IDs', async () => {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const original = t.worlds.create({ seed: 6, size: 'S' });
      const copy = t.worlds.create({ seed: 6, size: 'S' });
      // Imports keep the simulation id and sequence of the source snapshot.
      const req = createRequest(original.sim, 1);
      for (const world of [original, copy]) {
        t.mind.submit(world.id, [req, req]);
        expect(t.mind.drainResults(world.id)).toMatchObject([
          { worldId: world.id, requestId: req.id },
        ]);
      }
    } finally {
      await t.close();
    }
  });

  async function ecoLoop(steps: number[]): Promise<string> {
    const t = await makeTestApp({ adapters: () => ecoAdapters() });
    try {
      const db = t.db;
      const worldId = 'w_ecoloop0000000';
      const sim = Sim.create({ worldId, config: config(3) });
      const [mx, my] = sim.state.map!.meadow;
      const a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
      const b = sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true }).humanId;
      sim.setMindRuntime({ maxFocal: 6, maxActive: 18 });
      void db;
      const mind = new MindService({
        db,
        settings: () => t.app.qhStore.get(),
        decryptKey: () => null,
        adapters: () => ecoAdapters(),
      });
      let stepIndex = 0;
      while (sim.tick < 3 * 144) {
        if (sim.tick % 6 === 0) {
          for (const r of mind.drainResults(worldId)) sim.applyMindResult(r);
          sim.expireMindRequests();
          const reqs = sim.drainMindRequests();
          if (reqs.length > 0) {
            mind.submit(worldId, reqs);
            await flush();
          }
        }
        const desired = steps[stepIndex % steps.length]!;
        // every schedule still stops at game-hour boundaries (C-SIM)
        sim.step(Math.min(desired, 6 - (sim.tick % 6)));
        stepIndex += 1;
      }
      void a;
      void b;
      return stateHash(sim);
    } finally {
      await idle(t.mind);
      await t.close();
    }
  }

  it('is independent of the pumping chunk size in Eco', async () => {
    const one = await ecoLoop([1]);
    const seven = await ecoLoop([7]);
    expect(one).toBe(seven);
  });

  it('replays a Creator message and logged results to the same state', async () => {
    const runA = await replayRun();
    const runB = await replayRun(runA);
    expect(runB.hash).toBe(runA.hash);
  });
});

interface Recorded {
  snap: Uint8Array;
  message: { threadId: number; messageId: number; toIds: number[]; text: string; kind: 'speech'; factId: null };
  applied: Array<{ tick: number; result: unknown }>;
  hash: string;
}

async function replayRun(previous?: Recorded): Promise<Recorded> {
  const t = await makeTestApp({ adapters: () => ecoAdapters() });
  try {
    const worldId = 'w_replay000000000';
    const sim = previous ? Sim.restore(previous.snap) : Sim.create({ worldId, config: config(5) });
    (sim.state as WorldState).worldId = worldId;
    const [mx, my] = sim.state.map!.meadow;
    let a: number;
    let b: number;
    if (previous) {
      a = 1;
      b = 2;
    } else {
      a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
      b = sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true }).humanId;
      sim.setMindRuntime({ maxFocal: 6, maxActive: 18 });
      sim.step(144);
    }
    const snap = sim.snapshot();
    const message = {
      threadId: 1,
      messageId: 1,
      toIds: [a, b],
      text: 'Do not take from the river at night.',
      kind: 'speech' as const,
      factId: null,
    };
    if (previous) {
      // Replay: the input at its recorded tick, then the logged results at the
      // boundaries run A applied them; triggers rerun but their requests are
      // never submitted again (run A's log is the only source of results).
      const applied = previous.applied as Array<{ tick: number; result: Parameters<Sim['applyMindResult']>[0] }>;
      sim.deliverCreatorMessage(message);
      let idx = 0;
      while (sim.tick < 2 * 144) {
        if (sim.tick % 6 === 0) {
          while (idx < applied.length && applied[idx]!.tick === sim.tick) {
            sim.applyMindResult(applied[idx]!.result);
            idx += 1;
          }
          sim.drainMindRequests();
          sim.expireMindRequests();
        }
        sim.step(1);
      }
      return { ...previous, hash: stateHash(sim) };
    }
    sim.deliverCreatorMessage(message);
    const mind = new MindService({
      db: t.db,
      settings: () => t.app.qhStore.get(),
      decryptKey: () => null,
      adapters: () => ecoAdapters(),
    });
    const applied: Array<{ tick: number; result: unknown }> = [];
    while (sim.tick < 2 * 144) {
      if (sim.tick % 6 === 0) {
        for (const r of mind.drainResults(worldId)) {
          applied.push({ tick: sim.tick, result: r });
          sim.applyMindResult(r);
        }
        sim.expireMindRequests();
        const reqs = sim.drainMindRequests();
        if (reqs.length > 0) {
          mind.submit(worldId, reqs);
          await flush();
        }
      }
      sim.step(1);
    }
    return { snap, message, applied, hash: stateHash(sim) };
  } finally {
    await sleep(20);
    await t.close();
  }
}
