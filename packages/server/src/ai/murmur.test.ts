import { DEFAULT_WORLD_CONFIG, Rng, type RngState } from '@qh/contracts';
import { mockProvider, type Adapters, type RouteStatus } from '@qh/mind';
import {
  createMindRequest, deliverCreatorMessage, placeWhispers, PROXY_IDEA_HINT, queueMurmurPlan, wakeMurmur, type Human,
} from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { makeTestApp } from '../testHelpers.js';
import type { MindService } from './mindService.js';

const flush = () => new Promise<void>((r) => setTimeout(r, 0));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function idle(mind: MindService): Promise<void> {
  for (let i = 0; i < 100; i++) {
    const s = mind.status();
    if (s.inFlight === 0 && s.queueDepth === 0) return;
    await sleep(10);
  }
}

function mockAdapters(mock: { adapter: Adapters['byTier']['fast'] }): Adapters {
  const ok: RouteStatus = { provider: 'anthropic', model: 'claude-mock', status: 'ok' };
  return {
    byTier: { smart: mock.adapter, fast: mock.adapter, bulk: mock.adapter },
    status: { smart: { ...ok }, fast: { ...ok }, bulk: { ...ok } },
  };
}

/** A murmur-stream state whose successive draws satisfy the predicates. */
function rngStateMatching(preds: Array<(v: number) => boolean>): RngState {
  for (let seed = 1; seed < 500_000; seed++) {
    const base = Rng.fromSeed(seed, 'murmur-prompt-test');
    const probe = new Rng([...base.s] as [number, number, number, number]);
    let ok = true;
    for (const pred of preds) if (!pred(probe.next())) ok = false;
    if (ok) return [...base.s] as RngState;
  }
  throw new Error('no rng seed found');
}

describe('P6.1 P-CONTEXT intrusive thought', () => {
  it('a perceived whisper appears as "A thought rises in you" in the next prompt; a dissolved one never does', async () => {
    const now = 1_700_000_000_000;
    const mock = mockProvider({ model: 'claude-mock' });
    const t = await makeTestApp({ now: () => now, adapters: () => mockAdapters(mock) });
    try {
      const runner = t.worlds.create({
        ...DEFAULT_WORLD_CONFIG,
        seed: 5,
        size: 'S',
        name: 'p61-prompt',
      });
      t.worlds.setMind(t.mind);
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const humanId = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
      const ash = sim.state.humans.find((h) => h.id === humanId) as Human;
      ash.belief.faith = 20;
      ash.traits.anxiety = 0.8;
      ash.traits.diligence = 0.1;
      ash.needs.satiety = 20;
      wakeMurmur(sim.state);

      // Perceived: first draw below the chance.
      sim.state.rng.murmur = rngStateMatching([(v) => v < 0.5]);
      queueMurmurPlan(sim.state, {
        whispers: [{ target: 'Ash', text: 'They whisper behind your back.', tactic: 'grievance', rationale: 'test' }],
      });
      const placed = placeWhispers(sim.state);
      expect(placed).toHaveLength(1);
      expect(placed[0]!.perceived).toBe(true);

      createMindRequest(sim.state, 'PLAN', [ash]);
      t.mind.submit(runner.id, sim.drainMindRequests());
      for (let i = 0; i < 100 && mock.prompts.length === 0; i++) await sleep(10);
      expect(mock.prompts.length).toBeGreaterThan(0);
      const planPrompt = mock.prompts.find((p) => p.kind === 'PLAN');
      expect(planPrompt).toBeDefined();
      expect(planPrompt!.user).toContain('A thought rises in you: "They whisper behind your back."');
      // Humans never learn the source: no human-facing prompt names the Murmur.
      for (const p of mock.prompts) {
        expect(p.user.toLowerCase()).not.toContain('the murmur');
        expect(p.system.persona?.toLowerCase() ?? '').not.toContain('the murmur');
      }
      await flush();

      // Dissolved: draw above the chance.
      const before = mock.prompts.length;
      sim.state.rng.murmur = rngStateMatching([(v) => v > 0.99]);
      queueMurmurPlan(sim.state, {
        whispers: [{ target: 'Ash', text: 'DISSOLVED-THOUGHT never arrives.', tactic: 'fear', rationale: 'test' }],
      });
      const dissolved = placeWhispers(sim.state);
      expect(dissolved).toHaveLength(1);
      expect(dissolved[0]!.perceived).toBe(false);
      createMindRequest(sim.state, 'PLAN', [ash]);
      t.mind.submit(runner.id, sim.drainMindRequests());
      for (let i = 0; i < 100 && mock.prompts.length <= before; i++) await sleep(10);
      expect(mock.prompts.length).toBeGreaterThan(before);
      for (const p of mock.prompts) {
        expect(p.user).not.toContain('DISSOLVED-THOUGHT');
        expect(p.user).not.toContain('never arrives');
      }
      await flush();
    } finally {
      await idle(t.mind);
      await t.close();
    }
  }, 30_000);
});

describe('P6.2 MURMUR_PLAN prompt privacy', () => {
  it('renders public knowledge only and exactly 7 forecast days', async () => {
    const now = 1_700_000_000_000;
    const mock = mockProvider({
      model: 'claude-mock',
      script: [{ kind: 'MURMUR_PLAN', output: { assessment: 'test', whispers: [], notes: 'none' } }],
    });
    const t = await makeTestApp({ now: () => now, adapters: () => mockAdapters(mock) });
    try {
      const runner = t.worlds.create({
        ...DEFAULT_WORLD_CONFIG,
        seed: 7,
        size: 'S',
        name: 'p62-digest',
      });
      t.worlds.setMind(t.mind);
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const humanId = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
      const ash = sim.state.humans.find((h) => h.id === humanId) as Human;
      // Private material that must never reach the Murmur's digest.
      ash.lifeSummary = 'PRIVATE-REFLECT-TOKEN in my own heart.';
      ash.recentMoments = ['You thought: PRIVATE-THOUGHT-TOKEN about the river'];
      ash.recentLines = ['The river is high today.'];
      sim.step(5);
      deliverCreatorMessage(sim.state, {
        threadId: 1, messageId: 1, toIds: [ash.id], text: 'PRIVATE-THREAD-TOKEN spoken in a thread', kind: 'speech', factId: null,
      });
      sim.step(1);
      const reqs = sim.drainMindRequests();
      const plan = reqs.find((r) => r.kind === 'MURMUR_PLAN');
      expect(plan, 'MURMUR_PLAN request created once awake').toBeDefined();
      expect(plan!.tier).toBe('smart');
      t.mind.submit(runner.id, [plan!]);
      for (let i = 0; i < 100 && !mock.prompts.some((p) => p.kind === 'MURMUR_PLAN'); i++) await sleep(10);
      const prompt = mock.prompts.find((p) => p.kind === 'MURMUR_PLAN');
      expect(prompt).toBeDefined();
      const user = prompt!.user;
      expect(user).not.toContain('PRIVATE-REFLECT-TOKEN');
      expect(user).not.toContain('PRIVATE-THREAD-TOKEN');
      expect(user).not.toContain('PRIVATE-THOUGHT-TOKEN');
      expect(user).toContain('The river is high today.');
      const forecastLines = user.match(/(?:^|\s)(today|day \+[1-6]): /g) ?? [];
      expect(forecastLines).toHaveLength(7);
      await flush();
    } finally {
      await idle(t.mind);
      await t.close();
    }
  }, 30_000);
});

describe('P6.3 proxy idea hint in the PLAN prompt', () => {
  it('an eligible priest sees the idea hint after a weather whisper; an ineligible person does not', async () => {
    const now = 1_700_000_000_000;
    const mock = mockProvider({ model: 'claude-mock' });
    const t = await makeTestApp({ now: () => now, adapters: () => mockAdapters(mock) });
    try {
      const runner = t.worlds.create({ ...DEFAULT_WORLD_CONFIG, seed: 9, size: 'S', name: 'p63-hint' });
      t.worlds.setMind(t.mind);
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const priestId = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
      const lowId = sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true, ageYears: 30 }).humanId;
      const priest = sim.state.humans.find((h) => h.id === priestId) as Human;
      const low = sim.state.humans.find((h) => h.id === lowId) as Human;
      priest.roles = ['priest'];
      priest.traits.pride = 0.8;
      priest.influence = 0.1;
      low.roles = [];
      low.traits.pride = 0.3;
      low.influence = 0.1;
      wakeMurmur(sim.state);
      sim.state.rng.murmur = rngStateMatching([(v) => v < 0.05, (v) => v < 0.05]);
      queueMurmurPlan(sim.state, {
        whispers: [
          { target: 'Ash', text: 'A hard sky is coming within days.', tactic: 'weather', rationale: 'test' },
          { target: 'Cedar', text: 'A hard sky is coming within days.', tactic: 'weather', rationale: 'test' },
        ],
      });
      const placed = placeWhispers(sim.state);
      expect(placed).toHaveLength(2);
      expect(placed.every((w) => w.perceived)).toBe(true);

      const planA = createMindRequest(sim.state, 'PLAN', [priest]);
      const planB = createMindRequest(sim.state, 'PLAN', [low]);
      expect(planA.persons[0]!.ideaHint).toBe(PROXY_IDEA_HINT);
      expect(planB.persons[0]!.ideaHint).toBeNull();
      t.mind.submit(runner.id, sim.drainMindRequests());
      for (let i = 0; i < 100 && mock.prompts.length < 2; i++) await sleep(10);
      const promptA = mock.prompts.find((p) => p.kind === 'PLAN' && (p.system.persona ?? '').includes('You are Ash.'));
      const promptB = mock.prompts.find((p) => p.kind === 'PLAN' && (p.system.persona ?? '').includes('You are Cedar.'));
      expect(promptA, 'Ash PLAN prompt recorded').toBeDefined();
      expect(promptB, 'Cedar PLAN prompt recorded').toBeDefined();
      expect(promptA!.user).toContain('An idea keeps returning:');
      expect(promptA!.user).toContain(PROXY_IDEA_HINT);
      expect(promptB!.user).not.toContain('An idea keeps returning:');
      expect(promptB!.user).not.toContain(PROXY_IDEA_HINT);
      await flush();
    } finally {
      await idle(t.mind);
      await t.close();
    }
  }, 30_000);
});
