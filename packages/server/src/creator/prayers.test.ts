import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { createMindRequest } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

function planWithPrayer(prayer: string) {
  return {
    thought: 'The sky is closed.',
    intentions: [
      { action: 'GATHER_WOOD', target: null, when: 'morning', why: 'the fire is low' },
    ],
    prayer,
    prayerTo: 'the voice',
    idea: null,
    coin: [],
    tags: {
      mentionsCreator: true,
      stanceToCreator: 0.5,
      thinksOfCreator: true,
      signature: 'none',
      emotions: ['hope'],
    },
  };
}

interface World {
  id: string;
  cookie: string;
  runner: WorldRunner;
  a: number;
}

async function boot(t: TestApp): Promise<World> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size: 'S', name: 'Prayer isle' } },
  });
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const [mx, my] = runner.sim.state.map!.meadow;
  const a = runner.sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
  return { id, cookie, runner, a };
}

/** Apply a PLAN carrying a prayer as if the mind had returned it. */
function sayPrayer(runner: WorldRunner, humanId: number, text: string) {
  const h = runner.sim.state.humans.find((x) => x.id === humanId)!;
  const req = createMindRequest(runner.sim.state, 'PLAN', [h], {}, { priority: 0 });
  const events = runner.sim.applyMindResult({
    requestId: req.id,
    worldId: runner.id,
    kind: 'PLAN',
    ok: true,
    source: 'template',
    output: planWithPrayer(text),
    memoriesWritten: [],
  });
  runner.recordEvents(events);
  return events;
}

describe('P4.2 prayers', () => {
  it('turns a prayer into an inbox row and pauses the world when asked', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      world.runner.setSpeed(3);
      expect(t.app.qhStore.get().ui.autoPause.prayer).toBe(true);
      const events = sayPrayer(world.runner, world.a, 'Please send rain on the field.');
      const said = events.find((e) => e.type === 'prayer');
      expect(said).toBeDefined();
      expect(world.runner.speed).toBe(0); // auto-pause honouring ui.autoPause.prayer

      const rows = t.db
        .prepare('SELECT * FROM prayers WHERE world_id = ?')
        .all(world.id) as unknown as Array<{ id: number; human_id: number; status: string; text: string; context_json: string }>;
      expect(rows).toHaveLength(1);
      expect(rows[0]!.status).toBe('open');
      expect(rows[0]!.text).toContain('rain');
      const context = JSON.parse(rows[0]!.context_json) as { needsText: string; placeText: string };
      expect(context.needsText.length).toBeGreaterThan(0);
      expect(context.placeText.length).toBeGreaterThan(0);

      const inbox = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}/prayers?status=open`,
        headers: { cookie: world.cookie },
      });
      expect(inbox.statusCode).toBe(200);
      const list = inbox.json() as Array<{ humanName: string; text: string }>;
      expect(list).toHaveLength(1);
      expect(list[0]!.humanName).toBe('Ash');
    } finally {
      await t.close();
    }
  }, 20_000);

  it('charges trust 0.02 a day once a prayer has waited three days', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const sim = world.runner.sim;
      sayPrayer(world.runner, world.a, 'Are you there?');
      const h = () => sim.state.humans.find((x) => x.id === world.a)!;
      // A believer: silence costs something only if there is trust to lose.
      h().belief.trustInVoice = 0.2;
      const start = h().belief.trustInVoice;
      sim.step(144 * 2); // day 2: still patient
      expect(h().belief.trustInVoice).toBeCloseTo(start, 9);
      sim.step(144 * 3); // through days 3 and 4: two charges
      expect(h().belief.trustInVoice).toBeCloseTo(start - 0.04, 9);
      expect(sim.state.prayers[0]!.status).toBe('open');
    } finally {
      await t.close();
    }
  }, 20_000);

  it('dismisses a prayer and answers one when a thread opens', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      sayPrayer(world.runner, world.a, 'Hear me.');
      const dismiss = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/prayers/0/dismiss`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
      });
      expect(dismiss.statusCode).toBe(204);
      const row = t.db
        .prepare('SELECT status FROM prayers WHERE world_id = ? AND id = 0')
        .get(world.id) as { status: string };
      expect(row.status).toBe('dismissed');
      expect(world.runner.sim.state.prayers[0]!.status).toBe('dismissed');

      sayPrayer(world.runner, world.a, 'Again I ask.');
      expect(t.threads.list(world.id)).toHaveLength(0);
      t.threads.create(world.id, { humanIds: [world.a] });
      const answered = t.db
        .prepare("SELECT status FROM prayers WHERE world_id = ? AND status = 'answered'")
        .all(world.id) as unknown as Array<{ status: string }>;
      expect(answered.length).toBeGreaterThanOrEqual(1);
      expect(world.runner.sim.state.prayers.some((p) => p.status === 'answered')).toBe(true);
    } finally {
      await t.close();
    }
  }, 20_000);
});
