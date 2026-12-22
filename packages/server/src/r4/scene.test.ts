// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21). Copy it into the repo byte-for-byte.
// C-VIEW-R4 over the WebSocket: everything once, then only what changed; and a paused page shows the world exactly as it stands.
import { DEFAULT_WORLD_CONFIG, PAGE_EVENT_TYPES, type SceneMsg, type ServerMsg } from '@qh/contracts';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

interface Page { t: TestApp; runner: WorldRunner; heard: ServerMsg[]; scenes: () => SceneMsg[]; until: (ok: () => boolean) => Promise<void>; close: () => Promise<void> }

async function page(size: 'S' | 'M' | 'L' = 'S'): Promise<Page> {
  const t = await makeTestApp();
  await t.app.listen({ port: 0, host: '127.0.0.1' });
  const cookie = await doSetup(t);
  const off = Object.fromEntries(Object.keys(t.app.qhStore.get().ui.autoPause).map((k) => [k, false]));
  t.app.qhStore.put({ ui: { autoPause: off } } as Parameters<typeof t.app.qhStore.put>[0]);
  const res = await t.app.inject({ method: 'POST', url: '/api/worlds', headers: { origin: TEST_ORIGIN, cookie }, payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 11, size, name: 'Seen isle' } } });
  const runner = t.worlds.get((res.json() as { id: string }).id) as WorldRunner;
  const [x, y] = runner.sim.state.map!.meadow;
  for (const [i, name] of ['Ash', 'Birch'].entries()) runner.sim.createHuman({ name, sex: i ? 'M' : 'F', x, y, surprise: true, ageYears: 25 });
  const address = t.app.server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const heard: ServerMsg[] = [];
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?world=${runner.id}`, { headers: { cookie, origin: `http://127.0.0.1:${port}` } });
  ws.on('message', (data) => heard.push(JSON.parse(String(data)) as ServerMsg));
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 150 && !ok(); i++) await new Promise((r) => setTimeout(r, 20));
    expect(ok()).toBe(true);
  };
  const scenes = () => heard.filter((m): m is SceneMsg => m.t === 'scene');
  await until(() => scenes().length === 1);
  return { t, runner, heard, scenes, until, close: async () => { ws.close(); await t.close(); } };
}

describe('C-VIEW-R4: the scene over the WebSocket', () => {
  it('comes whole right after hello, then only with what changed, and not at all when nothing did', async () => {
    const p = await page();
    try {
      const { runner, scenes, until } = p;
      expect(p.heard.findIndex((m) => m.t === 'hello')).toBeLessThan(p.heard.findIndex((m) => m.t === 'scene'));
      const { state } = runner.sim;
      const first = scenes()[0]!;
      expect(first).toMatchObject({ full: true, tick: runner.sim.tick });
      expect([first.nodes!.length, first.herds!.length, first.people!.length]).toEqual([state.nodes.length, state.herds.length, 2]);

      await new Promise((r) => setTimeout(r, 1000));
      runner.recordEvents([]);
      const ash = state.humans[0]!;
      ash.illUntilTick = runner.sim.tick + 500;
      const lostNode = state.nodes.splice(4, 1)[0]!;
      const event = { seq: 90_001, tick: runner.sim.tick, type: 'miracle', kind: 'calm', targetId: null } as const;
      runner.recordEvents([event]);
      await until(() => scenes().length === 2);
      expect(scenes()[1]).toEqual({ t: 'scene', tick: runner.sim.tick, full: false, people: [expect.objectContaining({ id: ash.id, ill: true, mood: expect.any(Number), parents: [null, null] })], removed: { nodes: [lostNode.id] } });

      await new Promise((r) => setTimeout(r, 1000));
      runner.recordEvents([{ ...event, seq: 90_002 }]);
      await new Promise((r) => setTimeout(r, 100));
      expect(scenes()).toHaveLength(2);

      // Land on fire has no ids: the whole list, and an empty one when the last fire has gone out.
      state.fires = [{ x: 3, y: 5, startTick: 0, endTick: 90 }, { x: 4, y: 5, startTick: 0, endTick: 90 }];
      await new Promise((r) => setTimeout(r, 1000));
      runner.recordEvents([{ ...event, seq: 90_003 }]);
      await until(() => scenes().length === 3);
      expect(scenes()[2]).toEqual({ t: 'scene', tick: runner.sim.tick, full: false, wildfires: [{ x: 3, y: 5 }, { x: 4, y: 5 }] });
      state.fires = [];
      await new Promise((r) => setTimeout(r, 1000));
      runner.recordEvents([{ ...event, seq: 90_004 }]);
      await until(() => scenes().length === 4);
      expect(scenes()[3]).toEqual({ t: 'scene', tick: runner.sim.tick, full: false, wildfires: [] });
    } finally {
      await p.close();
    }
  }, 30_000);

  it('a page that pauses at top speed shows the world exactly as it stands', async () => {
    const p = await page();
    try {
      const { runner, heard, until } = p;
      runner.setSpeed(5);
      let now = Date.now();
      for (let i = 0; i < 6; i++) runner.pump((now += 100));
      const deltas = () => heard.filter((m): m is Extract<ServerMsg, { t: 'delta' }> => m.t === 'delta');
      runner.setSpeed(0);
      await until(() => deltas().at(-1)?.tick === runner.sim.tick);
      expect(deltas().at(-1)!.humans!.map((h) => [h.id, h.x, h.y])).toEqual(runner.sim.state.humans.filter((h) => h.alive).map((h) => [h.id, h.x, h.y]));
      expect(p.scenes().at(-1)!.tick).toBe(runner.sim.tick);
      const stats = heard.filter((m): m is Extract<ServerMsg, { t: 'stats' }> => m.t === 'stats').at(-1)!;
      expect(stats.stats.tick).toBe(runner.sim.tick);
    } finally {
      await p.close();
    }
  }, 30_000);

  it('tells the page about everything worth drawing, and never about what only the server needs', async () => {
    const p = await page();
    try {
      const { runner, heard, until } = p;
      expect(PAGE_EVENT_TYPES).toEqual(expect.arrayContaining(['speech', 'prayer', 'human.born', 'human.died', 'miracle', 'structure.built', 'artifact.made', 'sign.moved', 'herald.created', 'mob.formed', 'persecution.burned', 'exodus.departed', 'kingdom.founded', 'human.bonded', 'people.founded', 'recitation']));
      runner.recordEvents([
        { seq: 90_001, tick: 0, type: 'structure.built', structureId: 5, kind: 'hut', x: 3, y: 4 },
        { seq: 90_002, tick: 0, type: 'memory.write', humanId: 1, kind: 'observation', text: 'Secret.', importance: 3, people: [], tags: [], core: false },
        { seq: 90_003, tick: 0, type: 'recitation', settlementId: 1, storyId: 1, attendeeIds: [1, 2] },
      ]);
      const types = () => heard.flatMap((m) => (m.t === 'event' ? [m.event.type] : []));
      await until(() => types().includes('recitation'));
      expect(types()).toEqual(['structure.built', 'recitation']);
    } finally {
      await p.close();
    }
  }, 30_000);

  it('stays small: under 256 KB for the largest island, once', async () => {
    const p = await page('L');
    try {
      expect(p.runner.sim.state.nodes.length).toBeGreaterThan(3000);
      expect(JSON.stringify(p.scenes()[0]).length).toBeLessThan(256 * 1024);
    } finally {
      await p.close();
    }
  }, 60_000);
});
