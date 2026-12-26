import { DEFAULT_WORLD_CONFIG, type InterventionsView } from '@qh/contracts';
import { chooseMessenger, endAge, type Human } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { interventionsView } from '../creator/interventions.js';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import { WorldRegistry, type WorldRunner } from '../world/registry.js';

interface Booted {
  id: string;
  runner: WorldRunner;
  cookie: string;
  headers: { origin: string; cookie: string };
  act: (body: object, worldId?: string) => Promise<{ statusCode: number; json: () => unknown }>;
  get: <T>(path: string, worldId?: string) => Promise<T>;
}

async function boot(t: TestApp, seed = 22): Promise<Booted> {
  const cookie = await doSetup(t);
  const headers = { origin: TEST_ORIGIN, cookie };
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers,
    payload: {
      config: {
        ...DEFAULT_WORLD_CONFIG,
        seed,
        size: 'S',
        name: 'Counter world',
        vows: { noWonders: false, worldNotPeople: false, addressMode: 'anyone' },
      },
    },
  });
  expect(res.statusCode).toBe(201);
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const act = async (body: object, worldId = id) =>
    t.app.inject({ method: 'POST', url: `/api/worlds/${worldId}/miracles`, headers, payload: body });
  const get = async <T>(path: string, worldId = id): Promise<T> =>
    (await t.app.inject({ method: 'GET', url: `/api/worlds/${worldId}/${path}`, headers: { cookie } })).json() as T;
  return { id, runner, cookie, headers, act, get };
}

describe('r6 C-COUNTER over HTTP', () => {
  it('a copy keeps the counter and then counts by itself', async () => {
    const t = await makeTestApp();
    try {
      const { id, runner, cookie, headers, act, get } = await boot(t);
      const map = runner.sim.state.map!;
      const [mx, my] = map.meadow;
      const a = runner.sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true, ageYears: 25 }).humanId;
      const b = runner.sim.createHuman({ name: 'Cedar', sex: 'M', x: mx, y: my, surprise: true, ageYears: 25 }).humanId;
      const c = runner.sim.createHuman({ name: 'Birch', sex: 'F', x: mx, y: my, surprise: true, ageYears: 25 }).humanId;
      void b;
      void c;
      const humans = runner.sim.state.humans;
      humans[1]!.x = mx + 5;
      humans[1]!.y = my;
      const farX = mx + 15 < map.size ? mx + 15 : mx - 15;
      humans[2]!.x = farX;
      humans[2]!.y = my;

      expect((await act({ kind: 'rain' })).statusCode).toBe(200);
      expect((await act({ kind: 'shield', targetId: a })).statusCode).toBe(200);
      const stone = runner.sim.state.nodes.find((n) => n.kind === 'stone')!;
      runner.sim.state.facts.push({
        id: ++runner.sim.state.counters.fact!,
        object: { kind: 'node', id: stone.id },
        kind: 'flaw',
        text: 'a crack runs through it',
        revealBy: 'BREAK',
        revealed: false,
        revealedTick: null,
      });
      const move = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/signs`,
        headers,
        payload: { objectId: stone.id, x: mx, y: my, kind: 'node' },
      });
      expect(move.statusCode, move.body).toBe(201);
      const before = await get<InterventionsView>('interventions');
      const signRow = before.rows.find((r) => r.act === 'sign')!;
      expect(signRow).toMatchObject({ place: { x: mx, y: my }, witnesses: 2, summary: `Moved a sign, at ${mx}, ${my}.` });
      expect(before.tally).toMatchObject({ total: 3, uncounted: 0 });

      runner.snapshot('counter-copy');
      const exported = await t.app.inject({ method: 'GET', url: `/api/worlds/${id}/export`, headers: { cookie } });
      expect(exported.statusCode).toBe(200);
      const imported = await t.app.inject({
        method: 'POST',
        url: '/api/worlds/import',
        headers: { cookie, origin: TEST_ORIGIN, 'content-type': 'application/gzip' },
        payload: exported.rawPayload,
      });
      expect(imported.statusCode, imported.body).toBe(201);
      const copyId = (imported.json() as { id: string }).id;
      const copied = await get<InterventionsView>('interventions', copyId);
      expect(copied.tally).toEqual(before.tally);
      expect(copied.rows).toEqual(before.rows);

      expect((await act({ kind: 'rainbow' }, copyId)).statusCode).toBe(200);
      const copyAfter = await get<InterventionsView>('interventions', copyId);
      const originalAfter = await get<InterventionsView>('interventions');
      expect(copyAfter.tally.total).toBe(before.tally.total + 1);
      expect(originalAfter.tally.total).toBe(before.tally.total);
      expect(copyAfter.rows[0]!.act).toBe('rainbow');
      expect(originalAfter.rows[0]!.act).toBe('sign');
    } finally {
      await t.close();
    }
  }, 30_000);

  it('a haven starts at 0', async () => {
    const t = await makeTestApp();
    try {
      const { id, runner, headers, act, get } = await boot(t, 11);
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const messengerId = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true, ageYears: 39 }).humanId;
      const followerId = sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true, ageYears: 30 }).humanId;
      const messenger: Human = sim.state.humans.find((h) => h.id === messengerId)!;
      const follower: Human = sim.state.humans.find((h) => h.id === followerId)!;
      expect(chooseMessenger(sim.state, messenger.id)).toBe('ok');
      sim.state.eventBuffer.splice(0);
      follower.belief.messenger = { messengerId: messenger.id, status: 'follower' };
      for (const h of [messenger, follower]) {
        h.alive = false;
        h.deathTick = sim.tick;
        h.deathCause = 'illness';
      }
      endAge(sim.state, 'death');
      expect((await act({ kind: 'rain' })).statusCode).toBe(200);
      const parent = await get<InterventionsView>('interventions');
      expect(parent.tally.total).toBe(1);
      const granted = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${id}/havens`,
        headers,
        payload: { humanIds: [messenger.id, follower.id] },
      });
      expect(granted.statusCode, granted.body).toBe(201);
      const havenId = (granted.json() as { havenWorldId: string }).havenWorldId;
      const haven = await get<InterventionsView>('interventions', havenId);
      expect(haven.tally.total).toBe(0);
      expect(haven.tally.uncounted).toBe(0);
      expect(haven.tally.acts.every((row) => row.count === 0)).toBe(true);
      expect(haven.rows).toEqual([]);
      expect((await get<InterventionsView>('interventions')).tally.total).toBe(1);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('the list pages through 120 acts, newest first, without a gap and without a double, and survives a restart', async () => {
    const t = await makeTestApp();
    try {
      const { id, runner, act, get } = await boot(t);
      for (let i = 0; i < 120; i++) expect((await act({ kind: 'rain' })).statusCode).toBe(200);
      runner.snapshot('counter-pages');
      const seqs = (t.db.prepare("SELECT seq FROM ledger WHERE world_id = ? AND kind = 'intervention.counted' ORDER BY seq DESC").all(id) as Array<{ seq: number }>).map((r) => r.seq);
      expect(seqs).toHaveLength(120);
      const collected: number[] = [];
      let before: number | undefined;
      for (let page = 0; page < 10; page++) {
        const view = await get<InterventionsView>(`interventions?limit=50${before === undefined ? '' : `&before=${before}`}`, id);
        collected.push(...view.rows.map((r) => r.seq));
        if (!view.more) break;
        before = view.rows.at(-1)!.seq;
      }
      expect(collected).toEqual(seqs);
      expect(new Set(collected).size).toBe(120);

      const restarted = new WorldRegistry({ db: t.db, now: Date.now });
      restarted.loadAll();
      try {
        const loaded = restarted.get(id)!;
        const first = interventionsView(t.db, id, loaded.sim, null, 50);
        expect(first.tally.total).toBe(120);
        expect(first.rows.map((r) => r.seq)).toEqual(seqs.slice(0, 50));
        expect(first.more).toBe(true);
        const second = interventionsView(t.db, id, loaded.sim, first.rows.at(-1)!.seq, 50);
        expect(second.rows.map((r) => r.seq)).toEqual(seqs.slice(50, 100));
        const third = interventionsView(t.db, id, loaded.sim, second.rows.at(-1)!.seq, 50);
        expect(third.rows.map((r) => r.seq)).toEqual(seqs.slice(100));
        expect(third.more).toBe(false);
      } finally {
        restarted.closeAll();
      }
    } finally {
      await t.close();
    }
  }, 60_000);
});
