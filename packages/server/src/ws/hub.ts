import type { FastifyInstance } from 'fastify';
import websocket from '@fastify/websocket';
import { PAGE_EVENT_TYPES, type ServerMsg } from '@qh/contracts';
import { originAllowed } from '../auth/origin.js';
import { sessionFromRequest } from '../http/security.js';
import { atMost } from './atMost.js';
import { SceneFeed } from './sceneFeed.js';

const PAGE_EVENTS: ReadonlySet<string> = new Set(PAGE_EVENT_TYPES);

/** /ws?world=<id>: hello, deltas (≤5/s), stats and scene (≤1/s), events, speed and chat relays. */
export async function registerWsHub(app: FastifyInstance): Promise<void> {
  await app.register(websocket);
  const deps = app.qhDeps;
  const registry = app.qhWorlds;
  const store = app.qhStore;

  app.get(
    '/ws',
    {
      websocket: true,
      // P8.1: origin and session are checked before the upgrade, so a
      // cross-origin or cookie-less client is refused at the HTTP layer.
      preValidation: async (req, reply) => {
        if (!originAllowed(req, { allowedOrigins: store.get().network.allowedOrigins })) {
          return reply.code(403).send({ error: 'bad_origin', message: 'Cross-origin request refused.' });
        }
        if (!sessionFromRequest(deps, req)) {
          return reply.code(401).send({ error: 'unauthorized', message: 'Sign in first.' });
        }
      },
    },
    (socket, req) => {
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
    const first = runner.sim.views.dynamicSnapshot();
    send({
      t: 'hello',
      protocol: 1,
      world: runner.summary(),
      map: runner.sim.views.staticMap(),
      dyn: first,
      stats: runner.sim.views.stats(),
    });
    if (runner.mind) send({ t: 'ai', status: runner.mind.status() });

    // The page's picture of the world. Each part has its own pace, and the last one sent is always the true one.
    let lastWeatherSent = '';
    // C-FLOOD, C-WONDERS: the water and the lights go out when they change.
    let lastFlood = JSON.stringify(first.flood ?? null);
    let lastSilt = JSON.stringify(first.silt ?? null);
    let lastLights = JSON.stringify(first.lights ?? []);
    let lastAiJson = '';
    const delta = atMost(200, () => {
      const dyn = runner.sim.views.dynamicSnapshot();
      const weatherKey = JSON.stringify(dyn.weather);
      const flood = JSON.stringify(dyn.flood ?? null);
      const silt = JSON.stringify(dyn.silt ?? null);
      const lights = JSON.stringify(dyn.lights ?? []);
      send({
        t: 'delta',
        tick: runner.sim.tick,
        humans: dyn.humans,
        animals: dyn.animals,
        structures: dyn.structures,
        pressure: dyn.pressure,
        ...(weatherKey !== lastWeatherSent ? { weather: dyn.weather } : {}),
        ...(flood !== lastFlood ? { flood: dyn.flood ?? null } : {}),
        ...(silt !== lastSilt ? { silt: dyn.silt ?? null } : {}),
        ...(lights !== lastLights ? { lights: dyn.lights ?? [] } : {}),
      });
      lastWeatherSent = weatherKey;
      lastFlood = flood;
      lastSilt = silt;
      lastLights = lights;
    });
    const stats = atMost(1000, () => send({ t: 'stats', stats: runner.sim.views.stats() }));
    // C-VIEW-R4: whole after hello, then only what changed.
    const feed = new SceneFeed();
    const scene = atMost(1000, () => {
      const msg = feed.next(runner.sim.tick, runner.sim.views.scene());
      if (msg) send(msg);
    });
    scene.now();
    // AI status on change (C-WS).
    const ai = atMost(1000, () => {
      if (!runner.mind) return;
      const status = runner.mind.status();
      const json = JSON.stringify(status);
      if (json === lastAiJson) return;
      lastAiJson = json;
      send({ t: 'ai', status });
    });

    const unsubscribeEra = runner.onEra((fraction, year) => {
      send({ t: 'era', fraction, year });
    });
    // C-AUTOPAUSE: the page hears about every change of speed, and why when the world paused itself.
    const unsubscribeSpeed = runner.onSpeed((speed, pausedBy) => {
      send({ t: 'speed', speed, pausedBy });
      // A game hour passes in 2.5 ms at top speed: when the world has come to rest, show it as it stands.
      if (speed === 0) setImmediate(() => [delta, stats, scene].forEach((part) => part.now()));
    });
    const unsubscribe = runner.onEvents((events) => {
      for (const part of [delta, stats, scene, ai]) part.soon();
      for (const ev of events) {
        // P7.7: choosing a messenger changes StatsView.followers (null -> count)
        // even while the world is paused, so push stats right away. The same
        // goes for the P12.1 Interventions counter.
        if (ev.type === 'messenger.chosen' || ev.type === 'intervention.counted') {
          stats.now();
        }
        if (PAGE_EVENTS.has(ev.type)) send({ t: 'event', event: ev });
        // C-WS chat: the Creator's words and the answers they get.
        // C-WS prayer: the inbox hears about it the moment it is written.
        if (ev.type === 'prayer' && ev.to === 'creator' && typeof ev.prayerId === 'number') {
          const row = app.qhDeps.db
            .prepare('SELECT * FROM prayers WHERE world_id = ? AND id = ?')
            .get(runner.id, ev.prayerId) as
            | { id: number; human_id: number; tick: number; text: string; status: string; context_json: string }
            | undefined;
          if (row) {
            const human = runner.sim.state.humans.find((h) => h.id === row.human_id);
            send({
              t: 'prayer',
              prayer: {
                id: row.id,
                humanId: row.human_id,
                humanName: human?.name ?? 'someone',
                tick: row.tick,
                text: row.text,
                status: row.status as 'open' | 'answered' | 'dismissed',
                context: JSON.parse(row.context_json) as {
                  needsText: string;
                  placeText: string;
                  eventText: string | null;
                },
              },
            });
          }
        }
        if (ev.type === 'creator.message') {
          send({
            t: 'chat',
            threadId: ev.threadId,
            message: {
              id: ev.messageId,
              threadId: ev.threadId,
              tick: ev.tick,
              author: { kind: 'creator' },
              kind: ev.kind,
              text: ev.text,
              native: null,
              status: 'pending',
              factId: ev.factId,
            },
          });
          for (const id of ev.toIds) send({ t: 'typing', threadId: ev.threadId, humanId: id, on: true });
          if (ev.toIds.length === 0) {
            const thread = app.qhDeps.db
              .prepare('SELECT kind FROM threads WHERE world_id = ? AND id = ?')
              .get(runner.id, ev.threadId) as { kind: string } | undefined;
            if (thread?.kind === 'murmur') {
              send({ t: 'typing', threadId: ev.threadId, humanId: 'murmur', on: true });
            }
          }
        }
        if (ev.type === 'murmur.reply') {
          send({ t: 'typing', threadId: ev.threadId, humanId: 'murmur', on: false });
          const row = app.qhDeps.db
            .prepare('SELECT id FROM messages WHERE world_id = ? AND thread_id = ? ORDER BY id DESC LIMIT 1')
            .get(runner.id, ev.threadId) as { id: number } | undefined;
          send({
            t: 'chat',
            threadId: ev.threadId,
            message: {
              id: row?.id ?? 0,
              threadId: ev.threadId,
              tick: ev.tick,
              author: { kind: 'murmur' },
              kind: 'reply',
              text: ev.text,
              native: null,
              status: 'delivered',
              factId: null,
            },
          });
        }
        if (ev.type === 'creator.reply') {
          const human = runner.sim.state.humans.find((h) => h.id === ev.humanId);
          send({ t: 'typing', threadId: ev.threadId, humanId: ev.humanId, on: false });
          // The runner wrote the row before it called us; send its real id.
          const row = app.qhDeps.db
            .prepare('SELECT id FROM messages WHERE world_id = ? AND thread_id = ? ORDER BY id DESC LIMIT 1')
            .get(runner.id, ev.threadId) as { id: number } | undefined;
          send({
            t: 'chat',
            threadId: ev.threadId,
            message: {
              id: row?.id ?? 0,
              threadId: ev.threadId,
              tick: ev.tick,
              author: { kind: 'human', humanId: ev.humanId, name: human?.name ?? 'someone' },
              kind: 'reply',
              text: ev.text,
              native: ev.native,
              status: 'delivered',
              factId: null,
            },
          });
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
    socket.on('close', () => {
      unsubscribe();
      unsubscribeEra();
      unsubscribeSpeed();
      for (const part of [delta, stats, scene, ai]) part.stop();
    });
    },
  );
}
