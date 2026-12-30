// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). Copy it into the repo byte-for-byte.
// C-TALK-PAGE over HTTP: what the page shows beside a conversation, in a world the server really runs, without any AI.
import { DEFAULT_WORLD_CONFIG, type MessageView, type TalkView, type ThreadView } from '@qh/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { TEST_ORIGIN, doSetup, makeTestApp, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

let t: TestApp;
afterEach(() => t.close());

async function boot() {
  t = await makeTestApp();
  const cookie = await doSetup(t);
  const headers = { origin: TEST_ORIGIN, cookie };
  const { id } = (await t.app.inject({ method: 'POST', url: '/api/worlds', headers, payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 22, size: 'S', name: 'Round seven' } } })).json() as { id: string };
  const runner = t.worlds.get(id) as WorldRunner;
  const [x, y] = runner.sim.state.map!.meadow;
  const [ash, birch] = ['Ash', 'Birch'].map((name, i) => runner.sim.createHuman({ name, sex: i ? 'M' : 'F', x: x + i, y, surprise: true, ageYears: 25 }).humanId) as [number, number];
  const get = async <T>(path: string): Promise<T> => (await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/${path}`, headers: { cookie } })).json() as T;
  const view = (who: number) => get<TalkView>(`humans/${who}/talk`);
  /** Says it to one person and waits for the answer; the world stands still, and they answer all the same. */
  const say = async (who: number, text: string): Promise<{ thread: number; answer: MessageView }> => {
    const thread = (await t.app.inject({ method: 'POST', url: `/api/worlds/${id}/threads`, headers, payload: { humanIds: [who] } })).json() as { id: number };
    const before = (await get<MessageView[]>(`threads/${thread.id}/messages`)).length;
    expect((await t.app.inject({ method: 'POST', url: `/api/worlds/${id}/threads/${thread.id}/messages`, headers, payload: { text, kind: 'speech' } })).statusCode).toBe(200);
    for (let i = 0; i < 400; i++) {
      runner.pump();
      const rows = await get<MessageView[]>(`threads/${thread.id}/messages`);
      if (rows.length >= before + 2) return { thread: thread.id, answer: rows.at(-1)! };
      await new Promise((r) => setTimeout(r, 5));
    }
    throw new Error(`no answer to "${text}"`);
  };
  /** Until the ways to ask have been read in the background. */
  const ready = async (who: number): Promise<TalkView> => {
    for (let i = 0; i < 1000; i++) {
      const v = await view(who);
      if (v.ask.length) return v;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error('nothing was ever offered');
  };
  return { id, runner, ash, birch, get, view, say, ready, cookie };
}

describe('C-TALK-PAGE', () => {
  it('offers a few things worth saying, and other ones after they were said', async () => {
    const { ash, birch, say, ready, view, runner } = await boot();
    const tick = runner.sim.tick;
    const first = await ready(ash);
    expect(first).toMatchObject({ humanId: ash, errand: null, waits: false, open: [] });
    expect(first.ask.length).toBeGreaterThanOrEqual(3);
    expect(first.ask.length).toBeLessThanOrEqual(5);
    expect(new Set(first.ask).size).toBe(first.ask.length);
    for (const text of first.ask) expect(text).toMatch(/^[A-Z][^<>]{3,60}[.!?]$/);
    const world = JSON.stringify([runner.sim.state.humans, runner.sim.state.counters]);
    expect((await view(ash)).ask, 'the same while nothing new was said').toEqual(first.ask);
    expect(JSON.stringify([runner.sim.state.humans, runner.sim.state.counters]) === world, 'looking changes nobody').toBe(true);
    await say(ash, 'What do you want most in the world?');
    const second = (await view(ash)).ask;
    expect(second).not.toEqual(first.ask);
    expect(second).toContain('Why?');
    expect((await view(birch)).ask).not.toContain('Why?');
    expect(runner.sim.tick).toBe(tick);
  }, 60_000);

  it('shows what somebody does for you until it is done, and the thread carries what they came back with', async () => {
    const { ash, birch, say, view, get, runner } = await boot();
    let doing: { who: number; thread: number; answer: MessageView } | null = null;
    for (const who of [ash, birch, ash, birch]) {
      for (const text of ['Please go and gather some wood.', 'Go and look for food, please.']) {
        const { thread, answer } = await say(who, text);
        const errand = (await view(who)).errand;
        if (errand) {
          expect(errand.text).toMatch(/^[a-z][a-z ]+$/);
          doing ??= { who, thread, answer };
        }
        if (doing) break;
      }
      if (doing) break;
    }
    expect(doing, 'nobody agreed to anything').not.toBeNull();
    const { who, thread, answer } = doing!;
    // Two seconds of the page's clock at a time, for at most two of the world's days.
    const start = runner.sim.tick;
    for (let now = Date.now(); runner.sim.tick < start + 288 && (await view(who)).errand; ) {
      runner.setSpeed(2);
      runner.pump((now += 2000));
    }
    runner.setSpeed(0);
    expect((await view(who)).errand).toBeNull();
    const mine = (await get<ThreadView[]>('threads')).find((x) => x.id === thread)!;
    expect(mine.lastReply!.id, 'they say how it went without being asked').toBeGreaterThan(answer.id);
    expect(mine.lastReply).toMatchObject({ humanId: who, text: expect.stringMatching(/\S{2,}/) as string });
  }, 60_000);

  it('knows what is still open between you, and whether they wait for an answer', async () => {
    const { ash, say, view } = await boot();
    const { thread } = await say(ash, 'I promise I will send you rain.');
    expect((await view(ash)).open).toEqual([{ kind: 'promise', text: expect.stringContaining('rain') as string, sinceTick: expect.any(Number) as number }]);
    const newest = t.db.prepare('SELECT MAX(id) AS id FROM messages WHERE thread_id = ?').get(thread) as { id: number };
    t.db.prepare('UPDATE messages SET text = ? WHERE id = ?').run('Do you ever sleep?', newest.id);
    expect((await view(ash)).waits).toBe(true);
    t.db.prepare('UPDATE messages SET text = ? WHERE id = ?').run('I will wait for it.', newest.id);
    expect((await view(ash)).waits).toBe(false);
  }, 60_000);

  it('says nothing about the dead, and refuses strangers', async () => {
    const { id, ash, runner, cookie, ready } = await boot();
    await ready(ash);
    const ask = (path: string, headers: Record<string, string> = { cookie }) => t.app.inject({ method: 'GET', url: `/api/worlds/${path}`, headers });
    expect((await ask(`${id}/humans/${ash}/talk`, {})).statusCode).toBe(401);
    expect((await ask(`${id}/humans/999999/talk`)).statusCode).toBe(404);
    expect((await ask(`nowhere/humans/${ash}/talk`)).statusCode).toBe(404);
    runner.sim.state.humans.find((h) => h.id === ash)!.alive = false;
    expect((await ask(`${id}/humans/${ash}/talk`)).json()).toEqual({ humanId: ash, errand: null, waits: false, ask: [], open: [] });
  }, 60_000);
});
