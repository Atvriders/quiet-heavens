import type { FastifyInstance } from 'fastify';
import websocket from '@fastify/websocket';
import type { ServerMsg } from '@qh/contracts';
import { originAllowed } from '../auth/origin.js';
import { sessionFromRequest } from '../http/security.js';

/** /ws?world=<id>: hello, deltas (≤5/s), stats (≤1/s), events, speed and chat relays. */
export async function registerWsHub(app: FastifyInstance): Promise<void> {
  await app.register(websocket);
  const deps = app.qhDeps;
  const registry = app.qhWorlds;

  app.get('/ws', { websocket: true }, (socket, req) => {
    const store = app.qhStore;
    if (!originAllowed(req, { allowedOrigins: store.get().network.allowedOrigins })) {
      socket.send(JSON.stringify({ t: 'error', code: 'bad_origin', message: 'Cross-origin request refused.' }));
      socket.close();
      return;
    }
    if (!sessionFromRequest(deps, req)) {
      socket.send(JSON.stringify({ t: 'error', code: 'unauthorized', message: 'Sign in first.' }));
      socket.close();
      return;
    }
    const url = new URL(req.url ?? '/ws', 'http://localhost');
    const worldId = url.searchParams.get('world') ?? '';
    const runner = registry.get(worldId);
    if (!runner) {
      socket.send(JSON.stringify({ t: 'error', code: 'not_found', message: 'No such world.' }));
      socket.close();
      return;
    }
    const send = (msg: ServerMsg) => {
      if (socket.readyState === 1) socket.send(JSON.stringify(msg));
    };
    send({
      t: 'hello',
      protocol: 1,
      world: runner.summary(),
      map: runner.sim.views.staticMap(),
      dyn: runner.sim.views.dynamicSnapshot(),
      stats: runner.sim.views.stats(),
    });
    if (runner.mind) send({ t: 'ai', status: runner.mind.status() });

    let lastDelta = 0;
    let lastStats = 0;
    let lastWeatherSent = '';
    let lastAiSent = 0;
    let lastAiJson = '';
    const unsubscribe = runner.onEvents((events) => {
      const now = Date.now();
      if (now - lastDelta >= 200) {
        lastDelta = now;
        const dyn = runner.sim.views.dynamicSnapshot();
        const weatherKey = JSON.stringify(dyn.weather);
        send({
          t: 'delta',
          tick: runner.sim.tick,
          humans: dyn.humans,
          animals: dyn.animals,
          structures: dyn.structures,
          ...(weatherKey !== lastWeatherSent ? { weather: dyn.weather } : {}),
        });
        lastWeatherSent = weatherKey;
      }
      if (now - lastStats >= 1000) {
        lastStats = now;
        send({ t: 'stats', stats: runner.sim.views.stats() });
      }
      // AI status on change, at most once a second (C-WS).
      if (runner.mind && now - lastAiSent >= 1000) {
        const ai = runner.mind.status();
        const json = JSON.stringify(ai);
        if (json !== lastAiJson) {
          lastAiSent = now;
          lastAiJson = json;
          send({ t: 'ai', status: ai });
        }
      }
      for (const ev of events) {
        if (
          ev.type === 'speech' ||
          ev.type === 'thought' ||
          ev.type === 'whisper' ||
          ev.type === 'prayer' ||
          ev.type === 'human.born' ||
          ev.type === 'human.died' ||
          ev.type === 'human.discovered' ||
          ev.type === 'autopause'
        ) {
          send({ t: 'event', event: ev });
        }
      }
    });
    socket.on('message', (raw: unknown) => {
      try {
        const msg = JSON.parse(String(raw)) as { t?: string; followedId?: number | null; selectedId?: number | null };
        if (msg.t === 'focus') runner.sim.setFocus(msg.followedId ?? null, msg.selectedId ?? null, []);
      } catch {
        /* ignore malformed client messages */
      }
    });
    socket.on('close', () => unsubscribe());
  });
}
