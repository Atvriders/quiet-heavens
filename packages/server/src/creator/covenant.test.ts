import { DEFAULT_WORLD_CONFIG, type CovenantRule } from '@qh/contracts';
import { compileCommandment } from '@qh/mind';
import { createMindRequest, keepProbability, startAction } from '@qh/sim';
import { ecoAdapter, type Adapters, type RouteStatus } from '@qh/mind';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function ecoAdapters(): Adapters {
  const eco = ecoAdapter();
  const status = (): RouteStatus => ({ provider: 'eco', model: 'eco', status: 'eco' });
  return {
    byTier: { smart: eco, fast: eco, bulk: eco },
    status: { smart: status(), fast: status(), bulk: status() },
  };
}

interface World {
  id: string;
  cookie: string;
  runner: WorldRunner;
  a: number;
  b: number;
}

async function boot(t: TestApp): Promise<World> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 3, size: 'S', name: 'Covenant isle' } },
  });
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const [mx, my] = runner.sim.state.map!.meadow;
  const a = runner.sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
  const b = runner.sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true }).humanId;
  return { id, cookie, runner, a, b };
}

/** Post a commandment and let the Eco compiler answer. */
async function command(t: TestApp, world: World, text: string, now: { ms: number }) {
  const thread = t.threads.create(world.id, { humanIds: [world.a, world.b] });
  t.threads.post(world.id, thread.id, { text, kind: 'commandment' });
  world.runner.setSpeed(1);
  for (let i = 0; i < 12; i++) {
    now.ms += 1000;
    world.runner.pump(now.ms);
    await sleep(25);
    const rules = world.runner.sim.state.rules as unknown as CovenantRule[];
    if (rules.length > 0) return rules;
  }
  return world.runner.sim.state.rules as unknown as CovenantRule[];
}

describe('P4.3 covenant', () => {
  it('compiles a commandment into one checkable rule (S3 part one)', async () => {
    const now = { ms: 1_700_001_000_000 };
    const t = await makeTestApp({ now: () => now.ms, adapters: () => ecoAdapters() });
    try {
      const world = await boot(t);
      const rules = await command(t, world, 'Do not eat the fruit of the Violet Tree', now);
      expect(rules).toHaveLength(1);
      const rule = rules[0]!;
      expect(rule.mode).toBe('FORBID');
      expect(rule.action).toBe('EAT_FROM');
      expect(rule.target).toMatchObject({ kind: 'landmark', id: 'violet_tree' });
      expect(rule.checkable).toBe(true);

      const listed = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}/covenant`,
        headers: { cookie: world.cookie },
      });
      expect(listed.statusCode).toBe(200);
      expect((listed.json() as CovenantRule[]).length).toBe(1);

      // Both founders heard it, so both know it (C-COVENANT knowledge).
      const sim = world.runner.sim;
      for (const id of [world.a, world.b]) {
        const h = sim.state.humans.find((x) => x.id === id)!;
        expect(h.belief.knownRules.some((k) => k.ruleId === rule.id)).toBe(true);
      }
    } finally {
      await t.close();
    }
  }, 30_000);

  it('marks a lying rule uncheckable and a prayer rule a weekly REQUIRE', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const sim = world.runner.sim;
      const apply = (text: string) => {
        const req = createMindRequest(sim.state, 'COMPILE', [], { text, messageId: 1, landmarks: [] }, { priority: 1, lods: ['FOCAL'] });
        const events = sim.applyMindResult({
          requestId: req.id,
          worldId: world.id,
          kind: 'COMPILE',
          ok: true,
          source: 'template',
          output: compileCommandment(text, []),
          memoriesWritten: [],
        });
        world.runner.recordEvents(events);
        return (sim.state.rules as unknown as CovenantRule[]).at(-1)!;
      };
      const love = apply('Love each other');
      expect(love.checkable).toBe(false);
      const lie = apply('Do not lie to your neighbour');
      expect(lie.action).toBe('LIE');
      expect(lie.checkable).toBe(false);
      const pray = apply('Pray every 7th day');
      expect(pray.mode).toBe('REQUIRE');
      expect(pray.action).toBe('PRAY');
      expect(pray.when?.everyNthDay).toBe(7);
      expect(pray.checkable).toBe(true);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('lets a quiet mind keep a known rule and a decided mind answer for itself', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const sim = world.runner.sim;
      // A rule everyone knows: no eating from the Violet Tree.
      sim.state.counters.rule = 1;
      const req = createMindRequest(
        sim.state,
        'COMPILE',
        [],
        { text: 'Do not eat the fruit of the Violet Tree', messageId: 0, landmarks: [{ id: 'violet_tree', name: 'the Violet Tree' }] },
        { priority: 1, lods: ['FOCAL'] },
      );
      const compiled = compileCommandment('Do not eat the fruit of the Violet Tree', [
        { id: 'violet_tree', name: 'the Violet Tree' },
      ]);
      world.runner.recordEvents(
        sim.applyMindResult({
          requestId: req.id,
          worldId: world.id,
          kind: 'COMPILE',
          ok: true,
          source: 'template',
          output: compiled,
          memoriesWritten: [],
        }),
      );
      const rule = (sim.state.rules as unknown as CovenantRule[])[0]!;
      const A = sim.state.humans.find((h) => h.id === world.a)!;
      const B = sim.state.humans.find((h) => h.id === world.b)!;
      for (const h of [A, B]) {
        h.belief.knownRules = [{ ruleId: rule.id, fidelity: 1 }];
        h.inventory = [{ item: 'fruit', qty: 1, acquiredTick: 0 }];
        h.itemSources = { fruit: 'violet_tree' };
        h.action = null;
      }
      // The formula itself, pinned (C-COVENANT): 0.3 + 0.4·faith + 0.2·diligence + 0.2·trust.
      A.traits.diligence = 1;
      A.belief.trustInVoice = 0.2;
      expect(keepProbability(A, 100, false)).toBeCloseTo(0.94, 6);
      A.traits.diligence = 0;
      A.belief.trustInVoice = 0;
      expect(keepProbability(A, 0, true)).toBeCloseTo(0.05, 6);

      // BACKGROUND: the roll decides, and a kept rule excludes the deed for a day.
      B.lod = 'BACKGROUND';
      let keptSeen = false;
      let brokeSeen = false;
      for (let i = 0; i < 200 && !(keptSeen && brokeSeen); i++) {
        B.ruleKeeps = [];
        B.action = null;
        const before = sim.state.covenantTests.filter((x) => x.humanId === B.id && x.ruleId === rule.id).length;
        const started = startAction(sim.state, B, 'EAT', null);
        const after = sim.state.covenantTests.filter((x) => x.humanId === B.id && x.ruleId === rule.id).length;
        if (after > before) {
          const last = sim.state.covenantTests.filter((x) => x.humanId === B.id && x.ruleId === rule.id).at(-1)!;
          if (last.kept) {
            keptSeen = true;
            expect(started).toBe(false);
            expect(B.ruleKeeps.some((k) => k.ruleId === rule.id)).toBe(true);
          } else {
            brokeSeen = true;
            expect(started).toBe(true);
          }
        }
      }
      expect(keptSeen).toBe(true);
      expect(brokeSeen).toBe(true);

      // FOCAL: the person is asked, at most once a day, and is stopped meanwhile.
      A.lod = 'FOCAL';
      A.action = null;
      const first = startAction(sim.state, A, 'EAT', null);
      expect(first).toBe(false);
      const decides = sim.state.newMindRequests.filter((r) => r.kind === 'DECIDE');
      expect(decides).toHaveLength(1);
      expect(decides[0]!.payload.ruleId).toBe(rule.id);
      A.action = null;
      startAction(sim.state, A, 'EAT', null);
      expect(sim.state.newMindRequests.filter((r) => r.kind === 'DECIDE')).toHaveLength(1);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('logs an unknowing violation without changing anything about the person', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const sim = world.runner.sim;
      sim.state.rules.push({
        id: 9,
        messageId: 0,
        mode: 'FORBID',
        action: 'EAT_FROM',
        target: { kind: 'landmark', id: 'violet_tree' },
        text: 'Do not eat the fruit of the Violet Tree',
        checkable: true,
        compiledBy: 'template',
        confidence: 0.7,
      });
      const A = sim.state.humans.find((h) => h.id === world.a)!;
      A.belief.knownRules = [];
      A.lod = 'BACKGROUND';
      A.inventory = [{ item: 'fruit', qty: 1, acquiredTick: 0 }];
      A.itemSources = { fruit: 'violet_tree' };
      A.action = null;
      const started = startAction(sim.state, A, 'EAT', null);
      expect(started).toBe(true); // nobody told them, so nothing stops them
      const events = sim.state.eventBuffer.filter((e) => e.type === 'covenant.violated');
      expect(events.length).toBe(0);
      expect(A.belief.knownRules).toHaveLength(0);
    } finally {
      await t.close();
    }
  }, 20_000);
});
