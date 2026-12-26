// LOCKED FILE (Quiet Heavens round 6, written by Claude 2026-12-26). Copy it into the repo byte-for-byte.
// C-WONDERS §1, §2 and §7, C-COUNTER §3 and §4, C-FLOOD §1 over HTTP, on a world the server really runs.
import { DEFAULT_WORLD_CONFIG, INTERVENTION_ACTS, WONDER_REFUSALS, type FloodEstimate, type InterventionsView, type ServerMsg } from '@qh/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { TEST_ORIGIN, doSetup, makeTestApp, type TestApp } from '../testHelpers.js';
import { WorldRegistry, type WorldRunner } from '../world/registry.js';

let t: TestApp;
afterEach(() => t.close());

async function boot(vows = {}): Promise<{ id: string; runner: WorldRunner; ash: number; cookie: string; act: (body: object) => Promise<{ statusCode: number; json: () => unknown }>; get: <T>(path: string) => Promise<T>; free: [number, number] }> {
  t = await makeTestApp();
  const cookie = await doSetup(t);
  const headers = { origin: TEST_ORIGIN, cookie };
  const config = { ...DEFAULT_WORLD_CONFIG, seed: 22, size: 'S', name: 'Round six', vows: { noWonders: false, worldNotPeople: false, addressMode: 'anyone', ...vows } };
  const { id } = (await t.app.inject({ method: 'POST', url: '/api/worlds', headers, payload: { config } })).json() as { id: string };
  const runner = t.worlds.get(id) as WorldRunner;
  const [x, y] = runner.sim.state.map!.meadow;
  const ash = runner.sim.createHuman({ name: 'Ash', sex: 'F', x, y, surprise: true, ageYears: 25 }).humanId;
  runner.sim.createHuman({ name: 'Cedar', sex: 'M', x: x + 1, y, surprise: true, ageYears: 25 });
  const taken = new Set([...runner.sim.state.nodes, ...runner.sim.state.structures].map((o) => `${o.x},${o.y}`));
  const free = [[2, 0], [0, 2], [2, 2], [-2, 0], [0, -2], [3, 1], [1, 3], [-2, 2], [3, 3], [-3, 0]].map(([dx, dy]): [number, number] => [x + dx!, y + dy!]).find(([a, b]) => !taken.has(`${a},${b}`))!;
  return {
    id, runner, ash, free, cookie,
    act: async (payload) => t.app.inject({ method: 'POST', url: `/api/worlds/${id}/miracles`, headers, payload }),
    get: async (path) => (await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/${path}`, headers: { cookie } })).json(),
  };
}

describe('C-WONDERS over HTTP', () => {
  it('does a wonder at a place and one for a person, and says so in the Ledger', async () => {
    const { act, get, ash, free: [x, y], runner } = await boot();
    const spring = await act({ kind: 'spring', x, y });
    expect(spring.statusCode).toBe(200);
    expect(spring.json()).toMatchObject({ kind: 'miracle', summary: `Spring, at ${x}, ${y}.` });
    expect((await act({ kind: 'shield', targetId: ash })).json()).toMatchObject({ summary: 'Shield, for Ash.' });
    expect((await act({ kind: 'rain' })).json()).toMatchObject({ summary: 'Rain.' });
    expect(runner.sim.state.nodes.some((n) => n.kind === 'spring' && n.x === x && n.y === y)).toBe(true);
    const entries = await get<Array<{ kind: string; summary: string }>>('ledger');
    expect(entries.filter((e) => e.kind === 'miracle').map((e) => e.summary)).toEqual(['Rain.', 'Shield, for Ash.', `Spring, at ${x}, ${y}.`]);
  }, 20_000);

  it('refuses with the status and the sentence of the contract, and counts nothing', async () => {
    const { act, runner, ash } = await boot();
    const refused = async (body: object, code: keyof typeof WONDER_REFUSALS) => {
      const res = await act(body);
      expect([body, res.statusCode, res.json()]).toEqual([body, WONDER_REFUSALS[code].status, { error: code, message: WONDER_REFUSALS[code].message }]);
    };
    await refused({ kind: 'fire' }, 'bad_kind');
    await refused({}, 'bad_kind');
    await refused({ kind: 'spring' }, 'needs_place');
    await refused({ kind: 'spring', x: '4', y: 4 }, 'needs_place');
    await refused({ kind: 'spring', x: -1, y: 4 }, 'needs_place');
    await refused({ kind: 'dream', picture: 'ship' }, 'needs_person');
    await refused({ kind: 'dream', picture: 'gold', targetId: ash }, 'bad_choice');
    await refused({ kind: 'high_water', size: 'great', waitDays: 1 }, 'bad_choice');
    await refused({ kind: 'low_water' }, 'no_flood');
    expect(runner.sim.state.interventions ?? 0).toBe(0);
  }, 20_000);

  it('keeps the vows', async () => {
    const { act, ash } = await boot({ worldNotPeople: true });
    expect((await act({ kind: 'heal', targetId: ash })).statusCode).toBe(409);
    expect((await act({ kind: 'dream', targetId: ash, picture: 'peace' })).json()).toMatchObject({ error: 'vow_world_not_people' });
    expect((await act({ kind: 'rainbow' })).statusCode).toBe(200);
    await t.close();
    const strict = await boot({ noWonders: true });
    expect((await strict.act({ kind: 'rainbow' })).json()).toMatchObject({ error: 'vow_no_wonders' });
  }, 30_000);
});

describe('C-COUNTER over HTTP', () => {
  it('counts by kind and lists what came of it, newest first, page by page', async () => {
    const { act, get, ash, runner, id } = await boot();
    for (const body of [{ kind: 'rain' }, { kind: 'rainbow' }, { kind: 'shield', targetId: ash }, { kind: 'rain' }]) expect((await act(body)).statusCode).toBe(200);
    const view = await get<InterventionsView>('interventions');
    expect(view.tally).toMatchObject({ total: 4, uncounted: 0 });
    expect(view.tally.acts.map((a) => a.act)).toEqual([...INTERVENTION_ACTS]);
    expect(Object.fromEntries(view.tally.acts.filter((a) => a.count > 0).map((a) => [a.act, a.count]))).toEqual({ rain: 2, rainbow: 1, shield: 1 });
    expect(view.rows.map((r) => [r.act, r.summary])).toEqual([['rain', 'Rain.'], ['shield', 'Shield, for Ash.'], ['rainbow', 'Rainbow.'], ['rain', 'Rain.']]);
    expect(view.rows[1]!.target).toEqual({ id: ash, name: 'Ash', alive: true });
    expect(view.rows.every((r) => r.faithAfter10d === null && typeof r.faithBefore === 'number')).toBe(true);
    const seqs = t.db.prepare("SELECT seq FROM ledger WHERE world_id = ? AND kind = 'intervention.counted' ORDER BY seq DESC").all(id) as Array<{ seq: number }>;
    expect(view.rows.map((r) => r.seq)).toEqual(seqs.map((s) => s.seq));
    const first = await get<InterventionsView>('interventions?limit=3');
    expect([first.rows.length, first.more]).toEqual([3, true]);
    const rest = await get<InterventionsView>(`interventions?limit=3&before=${first.rows[2]!.seq}`);
    expect([rest.rows.map((r) => r.act), rest.more]).toEqual([['rain'], false]);
    expect((await get<{ interventions: number }>('')).interventions ?? runner.sim.state.interventions).toBe(4);
  }, 20_000);

  it('counts a world from before version 2.1 once, from its Ledger; the total stays', async () => {
    const { id, runner } = await boot();
    const st = runner.sim.state;
    st.interventions = 6; // one more than the Ledger knows
    delete st.interventionTally;
    delete st.acts;
    const old: Array<[string, object]> = [
      ['miracle', { kind: 'rain', targetId: null }], ['intervention.counted', { kind: 'miracle', refId: 0 }],
      ['miracle', { kind: 'heal', targetId: 1 }], ['intervention.counted', { kind: 'miracle', refId: 1 }],
      ['sign.moved', {}], ['intervention.counted', { kind: 'sign', refId: 7 }],
      ['miracle', { kind: 'rain', targetId: null }], ['intervention.counted', { kind: 'miracle', refId: 0 }],
      ['herald.created', {}], ['intervention.counted', { kind: 'herald', refId: 0 }],
    ];
    old.forEach(([kind, details], i) => t.db.prepare('INSERT INTO ledger (world_id, seq, tick, kind, summary, details_json) VALUES (?, ?, 0, ?, ?, ?)').run(id, 1000 + i, kind, 'old', JSON.stringify(details)));
    runner.snapshot('manual');
    const again = new WorldRegistry({ db: t.db, now: Date.now });
    again.loadAll();
    const { tally, acts } = again.get(id)!.sim.views.interventions();
    expect(tally).toMatchObject({ total: 6, uncounted: 1 });
    expect(Object.fromEntries(tally.acts.filter((a) => a.count > 0).map((a) => [a.act, a.count]))).toEqual({ rain: 2, heal: 1, sign: 1, herald: 1 });
    expect(acts).toEqual([]);
  }, 20_000);
});

describe('C-FLOOD over HTTP', () => {
  it('tells before the call what would go under, and changes nothing', async () => {
    const { get, runner, cookie } = await boot();
    const before = JSON.stringify(runner.sim.state.rng);
    const [shores, great] = await Promise.all(['shores', 'great'].map((size) => get<FloodEstimate>(`flood/estimate?size=${size}`)));
    expect(great).toMatchObject({ size: 'great', days: { rise: 5, high: 12, fall: 6 }, people: 2, warned: 0, places: { ships: 0, houses: 0 } });
    expect(shores!.dryTiles).toBeGreaterThan(great!.dryTiles * 5);
    expect(great!.dryTiles).toBeGreaterThan(20);
    expect(JSON.stringify(runner.sim.state.rng)).toBe(before);
    expect(runner.sim.state.flood).toBeUndefined();
    expect((await t.app.inject({ method: 'GET', url: `/api/worlds/${runner.id}/flood/estimate?size=huge`, headers: { cookie } })).statusCode).toBe(400);
  }, 20_000);

  it('no time skip while the great water is called', async () => {
    const { act, runner, cookie } = await boot();
    expect((await act({ kind: 'high_water', size: 'shores', waitDays: 10 })).statusCode).toBe(200);
    const res = await t.app.inject({ method: 'POST', url: `/api/worlds/${runner.id}/control`, headers: { origin: TEST_ORIGIN, cookie }, payload: { fastForwardYears: 20 } });
    expect([res.statusCode, (res.json() as { error: string }).error]).toEqual([409, 'flood_running']);
  }, 20_000);
});

describe('what the page hears', () => {
  it('the water and the lights go out when they change, and null when the water is gone', async () => {
    const { act, id, cookie, free: [x, y] } = await boot();
    await t.app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = t.app.server.address() as { port: number };
    const said: ServerMsg[] = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?world=${id}`, { headers: { cookie, origin: `http://127.0.0.1:${port}` } });
    ws.on('message', (data) => said.push(JSON.parse(String(data)) as ServerMsg));
    const deltas = () => said.filter((m) => m.t === 'delta');
    const heard = (what: () => boolean) => vi.waitFor(() => expect(what()).toBe(true), { timeout: 5000, interval: 20 });
    try {
      await heard(() => said[0]?.t === 'hello');
      expect((said[0] as Extract<ServerMsg, { t: 'hello' }>).dyn.flood ?? null).toBeNull();
      await act({ kind: 'high_water', size: 'great', waitDays: 10 });
      await heard(() => deltas().some((m) => m.flood?.phase === 'waiting' && m.flood.level === -1));
      await act({ kind: 'guiding_light', x, y });
      await heard(() => deltas().some((m) => m.lights?.length === 1 && m.lights[0]!.x === x));
      expect(deltas().filter((m) => 'flood' in m)).toHaveLength(1);
      await act({ kind: 'low_water' });
      await heard(() => deltas().some((m) => m.flood === null));
      expect(deltas().filter((m) => 'lights' in m)).toHaveLength(1);
    } finally {
      ws.close();
    }
  }, 20_000);
});
