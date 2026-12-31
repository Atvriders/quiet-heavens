import type { FastifyInstance } from 'fastify';
import { FORETOLD, TICKS_PER_DAY, WONDERS, thingText, type TalkFacts, type TalkView } from '@qh/contracts';
import { doingText } from '@qh/mind';
import { canReach, talkFacts } from '@qh/sim';
import { requireSession } from '../security.js';

/** What stands between the two: a promise in the voice's own words, a deal as "rain for building", an announcement as "the rain". */
const openBetween = ({ voice, deal }: TalkFacts): TalkView['open'] => {
  const promised = voice.promises.filter((p) => p.status === 'open');
  // One word that is both a promise and an announcement stands once: as the promise.
  const promisedAt = new Set(promised.map((p) => p.tick));
  return [
    ...promised.map((p) => ({ kind: 'promise' as const, text: p.text, sinceTick: p.tick })),
    ...(deal ? [{ kind: 'deal' as const, text: `${WONDERS[deal.wonder as keyof typeof WONDERS]?.noun ?? deal.wonder} for ${doingText({ act: deal.act, who: deal.who })}`, sinceTick: deal.tick }] : []),
    ...voice.foretold.filter((f) => f.status === 'open' && !promisedAt.has(f.tick)).map((f) => ({ kind: 'foretold' as const, text: f.who ? `${f.what === 'birth' ? 'a child for' : 'the death of'} ${f.who.name}` : FORETOLD[f.what].thing, sinceTick: f.tick })),
  ];
};

/** r7 C-TALK-PAGE: what the page shows beside a conversation. It is asked for when a conversation opens and after each message. */
export async function registerTalkRoutes(app: FastifyInstance): Promise<void> {
  const deps = app.qhDeps;

  app.get<{ Params: { id: string; hid: string } }>(
    '/api/worlds/:id/humans/:hid/talk',
    { preHandler: requireSession(deps) },
    async (req, reply) => {
      const runner = app.qhWorlds.get(req.params.id);
      if (!runner) return reply.status(404).send({ error: 'not_found', message: 'No such world.' });
      const { state } = runner.sim;
      const h = state.humans.find((x) => x.id === Number(req.params.hid));
      if (!h) return reply.status(404).send({ error: 'not_found', message: 'No such person.' });
      const view: TalkView = { humanId: h.id, errand: null, waits: false, ask: [], open: [] };
      if (!h.alive) return view;
      const talk = talkFacts(state, h, '');
      const last = app.qhThreads?.lastWith(runner.id, h.id) ?? null;
      if (talk.errand) view.errand = { act: talk.errand.act, text: talk.errand.thing ? `building ${thingText(talk.errand.thing)}` : doingText(talk.errand), later: (h.errand?.fromTick ?? 0) > state.tick };
      view.waits = last !== null && !last.mine && last.text.trim().endsWith('?') && state.tick - last.tick < TICKS_PER_DAY;
      view.open = openBetween(talk);
      if (canReach(state, h.id) === 'ok') view.ask = app.qhMind?.suggest(talk, { id: h.id, name: h.name }, state.worldSeed + (last?.id ?? 0) * 31 + h.id) ?? [];
      return view;
    },
  );
}
