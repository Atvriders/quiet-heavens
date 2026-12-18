import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { ecoAdapter, type Adapters, type RouteStatus } from '@qh/mind';
import { WebSocket } from 'ws';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';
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

interface Msg {
  t: string;
  [k: string]: unknown;
}

function collect(
  url: string,
  cookie: string,
  ms: number,
  origin: string,
  onReady?: () => void,
  until?: (msgs: Msg[]) => boolean,
): Promise<Msg[]> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { cookie, origin } });
    const messages: Msg[] = [];
    const finish = (): void => {
      clearTimeout(timer);
      ws.close();
      resolve(messages);
    };
    const timer = setTimeout(finish, ms);
    ws.on('message', (data) => {
      const msg = JSON.parse(String(data)) as Msg;
      messages.push(msg);
      if (msg.t === 'hello') onReady?.();
      if (until?.(messages)) finish();
    });
    ws.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe('P6.4 MURMUR_CHAT: the Murmur answers in its own thread', () => {
  it('posts a priority-0 MURMUR_CHAT, persists the reply with a Ledger row and signals typing', async () => {
    const now = { ms: 1_700_000_000_000 };
    const t = await makeTestApp({ now: () => now.ms, adapters: () => ecoAdapters() });
    await t.app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 7, size: 'S', name: 'Murmur isle' } },
      });
      expect(created.statusCode).toBe(201);
      const worldId = (created.json() as { id: string }).id;
      const runner = t.worlds.get(worldId) as WorldRunner;
      t.worlds.setMind(t.mind);
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true });

      const address = t.app.server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      // Wait for the WS hello before posting, so the socket is subscribed to
      // the creator.message (and its typing signal) under any load.
      let markReady: () => void = () => {};
      const ready = new Promise<void>((resolve) => {
        markReady = resolve;
      });
      const collectPromise = collect(
        `ws://127.0.0.1:${port}/ws?world=${worldId}`,
        cookie,
        8000,
        `http://127.0.0.1:${port}`,
        markReady,
        (msgs) =>
          msgs.some((m) => m.t === 'typing' && m.humanId === 'murmur' && m.on === false) &&
          msgs.some(
            (m) =>
              m.t === 'chat' &&
              (m.message as { author?: { kind?: string } } | undefined)?.author?.kind === 'murmur',
          ),
      );
      await Promise.race([ready, sleep(3000)]);

      // The Murmur thread, then one Creator message in it.
      const thread = t.threads.create(worldId, { murmur: true });
      expect(thread.kind).toBe('murmur');
      const posted = t.threads.post(worldId, thread.id, { text: 'Answer me.' });
      expect(posted.status).toBe('pending');
      const req = sim.state.mindRequests.find((r) => r.kind === 'MURMUR_CHAT');
      expect(req, 'MURMUR_CHAT request made').toBeDefined();
      expect(req!.priority).toBe(0);
      expect(req!.payload.creatorMessage).toBe('Answer me.');
      expect(req!.payload.threadId).toBe(thread.id);
      expect(req!.payload.messageId).toBe(posted.id);
      expect(String(req!.payload.chatHistory)).toContain('Maker: Answer me.');

      // The world runs: the reply is applied at the next hour boundary.
      runner.setSpeed(1);
      let replied = false;
      for (let i = 0; i < 16 && !replied; i++) {
        now.ms += 1000;
        runner.pump(now.ms);
        await sleep(30);
        const row = t.db
          .prepare("SELECT COUNT(*) AS n FROM messages WHERE world_id = ? AND author = 'murmur'")
          .get(worldId) as { n: number };
        replied = row.n > 0;
      }
      expect(replied, 'the Murmur replied').toBe(true);

      const messages = t.threads.messages(worldId, thread.id, null, 50);
      const reply = messages.find((m) => m.author.kind === 'murmur');
      expect(reply).toBeDefined();
      expect(reply!.kind).toBe('reply');
      expect(reply!.text.length).toBeGreaterThan(0);
      expect(messages.find((m) => m.id === posted.id)!.status).toBe('delivered');
      expect(t.threads.list(worldId).find((x) => x.id === thread.id)!.pending).toBe(0);
      const ledger = t.db
        .prepare("SELECT kind, summary FROM ledger WHERE world_id = ? AND kind = 'murmur.reply'")
        .all(worldId) as unknown as Array<{ kind: string; summary: string }>;
      expect(ledger).toHaveLength(1);
      expect(ledger[0]!.summary).toBe(reply!.text.slice(0, 120));

      const msgs = await collectPromise;
      const typing = msgs.filter((m) => m.t === 'typing');
      expect(typing.some((m) => m.humanId === 'murmur' && m.on === true)).toBe(true);
      expect(typing.some((m) => m.humanId === 'murmur' && m.on === false)).toBe(true);
      const chats = msgs.filter((m) => m.t === 'chat' && (m.message as { author?: { kind?: string } })?.author?.kind === 'murmur');
      expect(chats.length).toBeGreaterThanOrEqual(1);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('a human thread still posts to humans and never requests MURMUR_CHAT', async () => {
    const now = { ms: 1_700_000_000_000 };
    const t = await makeTestApp({ now: () => now.ms, adapters: () => ecoAdapters() });
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie },
        payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 7, size: 'S', name: 'Human isle' } },
      });
      const worldId = (created.json() as { id: string }).id;
      const runner = t.worlds.get(worldId) as WorldRunner;
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const a = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
      const thread = t.threads.create(worldId, { humanIds: [a] });
      t.threads.post(worldId, thread.id, { text: 'Hello Ash.' });
      expect(sim.state.mindRequests.some((r) => r.kind === 'MURMUR_CHAT')).toBe(false);
      expect(sim.state.mindRequests.some((r) => r.kind === 'REPLY')).toBe(true);
    } finally {
      await t.close();
    }
  }, 30_000);
});
