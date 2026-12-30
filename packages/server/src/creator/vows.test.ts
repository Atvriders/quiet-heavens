import { DEFAULT_WORLD_CONFIG, WONDERS, calendarAt } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

interface World {
  id: string;
  cookie: string;
  runner: WorldRunner;
  a: number;
  b: number;
}

async function boot(t: TestApp, vows: { noWonders: boolean } = { noWonders: true }): Promise<World> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: {
      config: {
        ...DEFAULT_WORLD_CONFIG,
        seed: 21,
        size: 'S',
        name: 'Vow isle',
        vows: { noWonders: vows.noWonders, addressMode: 'anyone' },
      },
    },
  });
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const [mx, my] = runner.sim.state.map!.meadow;
  const a = runner.sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
  const b = runner.sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true }).humanId;
  return { id, cookie, runner, a, b };
}

describe('P4.7 vows, miracles and the Ledger', () => {
  it('refuses a miracle while the no-wonders vow holds', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t, { noWonders: true });
      const res = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/miracles`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { kind: 'rain' },
      });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toMatchObject({ error: 'vow_no_wonders' });
    } finally {
      await t.close();
    }
  }, 20_000);

  it('makes it rain tomorrow, leaves the Ledger row and asks the witnesses to react', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t, { noWonders: false });
      const sim = world.runner.sim;
      const res = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/miracles`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { kind: 'rain', targetId: world.a },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ kind: 'miracle' });

      const dayIndex = calendarAt(sim.state.tick).dayIndex;
      const tomorrow = sim.views
        .forecast(2)
        .find((d: { dayIndex: number }) => d.dayIndex === dayIndex + 1)! as {
        override?: string;
        precipMm: number;
      };
      expect(tomorrow.override).toBe('miracle_rain');
      expect(tomorrow.precipMm).toBe(15);

      // ext: r6 C-WONDERS §3: people speak of the rain when it rains, not when the button is pressed.
      const reacts = () => sim.state.mindRequests.concat(sim.state.newMindRequests).filter((r) => r.kind === 'REACT' && r.payload.eventText === WONDERS.rain.event);
      expect(reacts()).toEqual([]);
      sim.step(300);
      expect(reacts().length).toBeGreaterThanOrEqual(1); // both founders stood together
      expect((reacts()[0]!.payload as { salience?: number }).salience).toBe(9);

      const ledger = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}/ledger`,
        headers: { cookie: world.cookie },
      });
      const entries = ledger.json() as Array<{ kind: string; summary: string }>;
      expect(entries.some((e) => e.kind === 'miracle' && e.summary === 'Rain, for Ash.')).toBe(true);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('records an address-mode change as a vow event and a Ledger row', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const res = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/address-mode`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { mode: 'messenger' },
      });
      expect(res.statusCode).toBe(200);
      expect(world.runner.sim.state.config.vows.addressMode).toBe('messenger');
      const rows = t.db
        .prepare("SELECT kind, summary FROM ledger WHERE world_id = ? AND kind = 'vow.changed'")
        .all(world.id) as unknown as Array<{ kind: string; summary: string }>;
      expect(rows).toHaveLength(1);
      expect(rows[0]!.summary).toContain('anyone → messenger');

      // Choosing a living person works; choosing nobody is refused.
      const chosen = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/messenger`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { humanId: world.b },
      });
      expect(chosen.statusCode).toBe(200);
      expect((chosen.json() as { messengerId: number }).messengerId).toBe(world.b);
      const refused = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/messenger`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { humanId: 999 },
      });
      expect(refused.statusCode).toBe(409);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('lets no route put words, deeds or beliefs into a person', () => {
    const dir = join(__dirname, '..', 'http', 'routes');
    const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    // Only creation may name traits (C-API HumanCreateInput); nothing may set
    // what an existing person does, feels or remembers.
    const FORBIDDEN = ['needs', 'action', 'belief', 'beliefs', 'memories', 'faith', 'awareness', 'lod'];
    const offenders: string[] = [];
    const routes: string[] = [];
    for (const file of files) {
      const text = readFileSync(join(dir, file), 'utf8');
      for (const m of text.matchAll(/app\.(get|post|put|delete)(?:<[^(]*>)?\(\s*'([^']+)'/g)) {
        const path = m[2]!;
        if (path.startsWith('/api/test/')) continue; // test-only routes never ship
        routes.push(`${m[1]!.toUpperCase()} ${path}`);
      }
      // every field read out of a request body
      for (const m of text.matchAll(/(?:req\.body as [^|]*\|\s*null\)?\?\.|body\??\.)([A-Za-z_]+)/g)) {
        const field = m[1]!;
        if (field === 'traits' && file === 'humans.ts') continue; // creation only
        if (FORBIDDEN.includes(field) || field === 'traits') offenders.push(`${file}: ${field}`);
      }
    }
    expect(offenders).toEqual([]);
    // The allow-list is fixed here on purpose: a new route fails until reviewed.
    expect(routes.sort()).toEqual(
      [
        'GET /api/worlds/:id/humans/:hid/memories',
        'GET /api/worlds/:id/export',
        'POST /api/worlds/import',
        'GET /api/worlds/:id/ledger',
        'GET /api/worlds/:id/chronicle',
        'GET /api/worlds/:id/prayers',
        'GET /api/worlds/:id/covenant',
        'GET /api/worlds/:id/deities',
        'GET /api/worlds/:id/diagnostics',
        'GET /api/worlds/:id/history',
        'POST /api/worlds/:id/recover',
        'GET /api/worlds/:id/stats/series',
        'POST /api/worlds/:id/miracles',
        // ext: r6 C-COUNTER / C-FLOOD — read-only: what was done, and what a flood would cover.
        'GET /api/worlds/:id/interventions',
        'GET /api/worlds/:id/flood/estimate',
        // ext: r3 C-INTERVENTIONS — switches noWonders / worldNotPeople (logged as vow.changed).
        'POST /api/worlds/:id/vows',
        'POST /api/worlds/:id/address-mode',
        'POST /api/worlds/:id/messenger',
        'POST /api/worlds/:id/prayers/:pid/dismiss',
        'POST /api/worlds/:id/threads',
        'POST /api/worlds/:id/threads/:tid/messages',
        'POST /api/worlds/:id/humans',
        'GET /api/worlds/:id/humans/:hid',
        'GET /api/worlds/:id/humans',
        // ext: r7 C-TALK-PAGE — read-only: what is open between the player and one person, and what is worth saying.
        'GET /api/worlds/:id/humans/:hid/talk',
        'GET /api/worlds/:id/threads',
        'GET /api/worlds/:id/threads/:tid/messages',
        'GET /api/worlds/:id/objects/:kind/:oid/facts',
        'GET /api/worlds/:id/stories',
        'GET /api/worlds/:id/pins',
        // ext: r3 C-SIGNS — list movable objects and move one.
        'GET /api/worlds/:id/signs',
        'POST /api/worlds/:id/signs',
        'GET /api/worlds/:id/herald',
        'POST /api/worlds/:id/herald',
        // ext: r3 C-KINGDOM — read-only hunt state for the Messenger panel.
        'GET /api/worlds/:id/hunts',
        'GET /api/worlds/:id/peoples',
        'GET /api/worlds/:id/murmur',
        'GET /api/worlds/:id',
        'DELETE /api/worlds/:id',
        'GET /api/worlds',
        'POST /api/worlds',
        'GET /api/worlds/:id/map',
        'POST /api/worlds/:id/control',
        'GET /api/worlds/:id/forecast',
        'GET /api/settings',
        'PUT /api/settings',
        'POST /api/settings/test-provider',
        'GET /api/setup/state',
        'POST /api/setup',
        'POST /api/auth/login',
        'POST /api/auth/logout',
        'GET /api/status',
      ].sort(),
    );
  });
});
