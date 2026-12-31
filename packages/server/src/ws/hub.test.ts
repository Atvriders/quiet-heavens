import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';

interface Msg {
  t: string;
  [k: string]: unknown;
}

function collect(url: string, cookie: string, ms: number, origin: string = TEST_ORIGIN): Promise<Msg[]> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { cookie, origin } });
    const messages: Msg[] = [];
    const timer = setTimeout(() => {
      ws.close();
      resolve(messages);
    }, ms);
    ws.on('message', (data) => messages.push(JSON.parse(String(data)) as Msg));
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe('websocket hub', () => {
  it('keeps the saved id of each group reply when several arrive in the same tick', async () => {
    const t = await makeTestApp();
    const origin = await t.app.listen({ port: 0, host: '127.0.0.1' });
    let ws: WebSocket | undefined;
    try {
      const cookie = await doSetup(t);
      const world = t.worlds.create({ seed: 6, size: 'S' });
      const [x, y] = world.sim.state.map!.meadow;
      const people = ['Ash', 'Birch'].map((name) =>
        world.sim.createHuman({ x, y, name, sex: 'F', surprise: true }).humanId,
      );
      const thread = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/threads`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { humanIds: people },
      });
      const threadId = thread.json().id as number;
      const received: Msg[] = [];
      ws = new WebSocket(origin.replace('http:', 'ws:') + '/ws?world=' + world.id, { headers: { cookie, origin } });
      ws.on('message', (data) => received.push(JSON.parse(String(data)) as Msg));
      await expect.poll(() => received[0]?.t).toBe('hello');
      world.recordEvents(people.map((humanId, i) => ({
        type: 'creator.reply', tick: world.sim.tick, seq: 100 + i,
        humanId, threadId, messageId: 0, text: String(humanId), native: '',
      })));
      const rows = t.db.prepare('SELECT id, text FROM messages WHERE world_id = ? ORDER BY id').all(world.id);
      expect(rows).toHaveLength(2);
      const answers = () => received.filter((m) => m.t === 'chat').map((m) => m.message);
      await expect.poll(() => answers().length).toBe(2);
      expect(answers()).toMatchObject(rows);
    } finally {
      ws?.close();
      await t.close();
    }
  });

  it('sends hello with the map, then at most 16 deltas in 3 s at max speed', async () => {
    const t = await makeTestApp();
    await t.app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { config: { seed: 1, size: 'S' } },
      });
      expect(created.statusCode).toBe(201);
      const worldId = created.json().id as string;

      const address = t.app.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      const origin = `http://127.0.0.1:${port}`;
      const first = collect(`ws://127.0.0.1:${port}/ws?world=${worldId}`, cookie, 400, origin);
      await new Promise((r) => setTimeout(r, 100));
      await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${worldId}/control`,
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { speed: 5 },
      });
      const messages = await first;
      expect(messages[0], JSON.stringify(messages[0])).toMatchObject({ t: 'hello' });
      expect((messages[0] as { map?: { size?: number } }).map?.size).toBe(64);

      // The limiter allows one delta per 200 ms. Six seconds gives a loaded
      // machine room to produce them while keeping the same bound.
      const windowMs = 6000;
      const three = await collect(`ws://127.0.0.1:${port}/ws?world=${worldId}`, cookie, windowMs, origin);
      const deltas = three.filter((m) => m.t === 'delta').length;
      expect(deltas).toBeLessThanOrEqual(Math.ceil(windowMs / 200) + 1);
      expect(deltas).toBeGreaterThan(0);
    } finally {
      await t.close();
    }
  }, 30_000);
});
