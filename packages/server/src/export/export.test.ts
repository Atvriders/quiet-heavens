import { gzipSync, gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { stateHash } from '@qh/sim/testing';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';
import { TABLE_SPECS, WORLD_FILE_FORMAT, type WorldFilePayload } from './export.js';

const TABLE_KEYS = TABLE_SPECS.map((s) => s.key);

async function makeWorld(t: Awaited<ReturnType<typeof makeTestApp>>, cookie: string, name = 'Export isle') {
  const created = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: { config: { ...DEFAULT_WORLD_CONFIG, seed: 9, size: 'S', name } },
  });
  expect(created.statusCode).toBe(201);
  return (created.json() as { id: string }).id;
}

async function getExport(t: Awaited<ReturnType<typeof makeTestApp>>, cookie: string, id: string) {
  const res = await t.app.inject({
    method: 'GET',
    url: `/api/worlds/${id}/export`,
    headers: { cookie },
  });
  expect(res.statusCode).toBe(200);
  return res;
}

/** A world with at least one row in every exported table. */
async function populate(t: Awaited<ReturnType<typeof makeTestApp>>, cookie: string, worldId: string) {
  const runner = t.worlds.get(worldId) as WorldRunner;
  const [mx, my] = runner.sim.state.map!.meadow;
  const humanRes = await t.app.inject({
    method: 'POST',
    url: `/api/worlds/${worldId}/humans`,
    headers: { origin: TEST_ORIGIN, cookie },
    payload: { name: 'Ash', sex: 'F', x: mx, y: my, surprise: true },
  });
  expect(humanRes.statusCode, humanRes.body).toBe(201);
  const humanId = (humanRes.json() as { humanId: number }).humanId;
  // a step and a snapshot so the state is not the empty world
  const events = runner.sim.step(12);
  runner.recordEvents(events);
  t.mind.store(worldId).add({
    humanId,
    tick: runner.sim.tick,
    kind: 'observation',
    text: 'The river sounded loud this morning.',
    importance: 4,
    people: [],
    tags: ['test'],
    core: false,
  });
  const thread = t.threads.create(worldId, { humanIds: [humanId] });
  t.threads.post(worldId, thread.id, { text: 'Hello from the Maker.' });
  t.db
    .prepare('INSERT INTO inputs (world_id, seq, tick, kind, payload_json) VALUES (?, 1, 0, ?, ?)')
    .run(worldId, 'control', JSON.stringify({ speed: 0 }));
  t.db
    .prepare(
      'INSERT INTO prayers (world_id, id, human_id, tick, text, status, context_json) VALUES (?, 1, ?, 0, ?, ?, ?)',
    )
    .run(worldId, humanId, 'Hear me.', 'open', JSON.stringify({ needsText: '', placeText: '', eventText: null }));
  t.db
    .prepare(
      'INSERT INTO covenant_rules (world_id, id, message_id, rule_json, created_tick) VALUES (?, 1, 1, ?, 0)',
    )
    .run(worldId, JSON.stringify({ kind: 'no_wonders' }));
  const nextLedgerSeq = (
    t.db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM ledger WHERE world_id = ?').get(worldId) as { n: number }
  ).n;
  t.db
    .prepare('INSERT INTO ledger (world_id, seq, tick, kind, summary, details_json) VALUES (?, ?, 0, ?, ?, ?)')
    .run(worldId, nextLedgerSeq, 'era.finished', 'Era ended: 12 people', JSON.stringify({ population: 12 }));
  t.db
    .prepare(
      'INSERT INTO chronicle (world_id, id, tick_from, tick_to, scope, people_id, text, source) VALUES (?, 1, 0, 12, ?, NULL, ?, ?)',
    )
    .run(worldId, 'world', 'Years 1–1\nThe people kept the ford.', 'template');
  t.db
    .prepare(
      'INSERT INTO stats (world_id, day_index, scope, faith, awareness, population, extra_json) VALUES (?, 0, ?, 50, 1, 1, ?)',
    )
    .run(worldId, 'world', JSON.stringify({ source: 'faith' }));
  runner.snapshot('test');
  return { runner, humanId };
}

function tableCount(t: Awaited<ReturnType<typeof makeTestApp>>, table: string, worldId?: string): number {
  const row = (
    worldId === undefined
      ? t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()
      : t.db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE world_id = ?`).get(worldId)
  ) as { n: number };
  return row.n;
}

function corrupt(file: WorldFilePayload, mutate: (f: WorldFilePayload) => void): Buffer {
  const copy = JSON.parse(JSON.stringify(file)) as WorldFilePayload;
  mutate(copy);
  return gzipSync(Buffer.from(JSON.stringify(copy)));
}

describe('P7.5 export and import', () => {
  it('exports a gzipped world file and imports it as a new world with the same state hash and rows', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const worldId = await makeWorld(t, cookie);
      const { runner } = await populate(t, cookie, worldId);

      const res = await getExport(t, cookie, worldId);
      expect(String(res.headers['content-type'])).toContain('application/gzip');
      expect(String(res.headers['content-disposition'])).toContain('attachment; filename="Export_isle.qhworld.json.gz"');
      const bytes = res.rawPayload;
      const file = JSON.parse(gunzipSync(bytes).toString('utf8')) as WorldFilePayload;
      expect(file.format).toBe(WORLD_FILE_FORMAT);
      expect(file.version).toBe(1);
      expect(file.world.id).toBe(worldId);
      expect(file.snapshot?.tick).toBe(runner.sim.tick);
      for (const key of TABLE_KEYS) {
        expect(Array.isArray(file[key]), key).toBe(true);
        expect((file[key] as unknown[]).length, `${key} rows`).toBeGreaterThan(0);
      }

      const imp = await t.app.inject({
        method: 'POST',
        url: '/api/worlds/import',
        headers: { cookie, origin: TEST_ORIGIN, 'content-type': 'application/gzip' },
        payload: bytes,
      });
      expect(imp.statusCode, imp.body).toBe(201);
      const summary = imp.json() as { id: string; name: string };
      expect(summary.id).not.toBe(worldId);
      expect(summary.name).toBe('Export isle');
      const imported = t.worlds.get(summary.id) as WorldRunner;
      expect(imported).toBeDefined();
      // same snapshot bytes → same state hash
      expect(stateHash(imported.sim)).toBe(stateHash(runner.sim));
      for (const key of TABLE_KEYS) {
        expect(tableCount(t, key, summary.id), `${key} copied`).toBe(tableCount(t, key, worldId));
      }
      expect(tableCount(t, 'memories', summary.id)).toBeGreaterThan(0);
      // only the latest snapshot travels
      expect(tableCount(t, 'snapshots', summary.id)).toBe(1);
      expect(tableCount(t, 'snapshots', worldId)).toBeGreaterThanOrEqual(1);
      // the original is untouched and both worlds are listed
      expect(tableCount(t, 'events', worldId)).toBe(tableCount(t, 'events', summary.id));
      expect(t.worlds.list().map((r) => r.id).sort()).toEqual([worldId, summary.id].sort());
    } finally {
      await t.close();
    }
  }, 30_000);

  it('never writes secrets, passphrase hashes, session ids or the server key into an export', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const plantedKey = 'sk-planted-deepseek-key-0123456789abcdef';
      t.app.qhStore.setKey('deepseek', plantedKey);
      const authJson = (t.db.prepare("SELECT value_json FROM settings WHERE key = 'auth'").get() as { value_json: string })
        .value_json;
      expect(authJson).toContain('scrypt$');
      const cookieValue = cookie.slice('qh_session='.length);
      const sessionRow = t.db.prepare('SELECT id FROM sessions LIMIT 1').get() as { id: string };
      const keyBytes = readFileSync(join(t.dir, 'secret.key'));
      const worldId = await makeWorld(t, cookie);
      await populate(t, cookie, worldId);
      const res = await getExport(t, cookie, worldId);
      const rawBuf = gunzipSync(res.rawPayload);
      const text = rawBuf.toString('utf8');
      expect(rawBuf.includes(Buffer.from(plantedKey))).toBe(false);
      expect(text).not.toContain(plantedKey);
      expect(text).not.toContain('scrypt$');
      expect(text).not.toContain(authJson);
      expect(text).not.toContain(cookieValue);
      expect(text).not.toContain(sessionRow.id);
      expect(rawBuf.includes(keyBytes)).toBe(false);
      expect(text).not.toContain(keyBytes.toString('base64'));
      expect(text).not.toContain(keyBytes.toString('hex'));
      const file = JSON.parse(text) as Record<string, unknown>;
      expect(Object.keys(file).sort()).toEqual(
        [
          'chronicle',
          'covenant_rules',
          'events',
          'exportedAt',
          'format',
          'inputs',
          'ledger',
          'memories',
          'messages',
          'prayers',
          'snapshot',
          'stats',
          'threads',
          'version',
          'world',
        ].sort(),
      );
      expect(text).not.toContain('"settings"');
      expect(text).not.toContain('"secrets"');
      expect(text).not.toContain('"sessions"');
    } finally {
      await t.close();
    }
  }, 30_000);

  it('rejects a corrupt import with 400 bad_world_file and leaves no partial rows', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const worldId = await makeWorld(t, cookie);
      await populate(t, cookie, worldId);
      const good = (await getExport(t, cookie, worldId)).rawPayload;
      const file = JSON.parse(gunzipSync(good).toString('utf8')) as WorldFilePayload;

      const before = {
        worlds: tableCount(t, 'worlds'),
        list: t.worlds.list().length,
        tables: Object.fromEntries(
          ['worlds', 'snapshots', ...TABLE_SPECS.map((s) => s.table)].map((name) => [name, tableCount(t, name)]),
        ),
      };
      const bad: Array<{ label: string; body: Buffer }> = [
        { label: 'not gzip', body: Buffer.from('plain text, not gzip') },
        { label: 'not json', body: gzipSync(Buffer.from('definitely not json')) },
        { label: 'wrong format', body: gzipSync(Buffer.from(JSON.stringify({ format: 'other', version: 1 }))) },
        { label: 'wrong version', body: corrupt(file, (f) => ((f as { version: number }).version = 2)) },
        {
          label: 'bad snapshot json',
          body: corrupt(file, (f) => {
            f.snapshot!.data = Buffer.from('not a snapshot').toString('base64');
          }),
        },
        {
          label: 'unsupported snapshot schema',
          body: corrupt(file, (f) => {
            f.snapshot!.data = Buffer.from(JSON.stringify({ schema: 999, state: {} })).toString('base64');
          }),
        },
        {
          label: 'missing events table',
          body: (() => {
            const copy = JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
            delete copy.events;
            return gzipSync(Buffer.from(JSON.stringify(copy)));
          })(),
        },
        {
          label: 'events not an array',
          body: corrupt(file, (f) => ((f as unknown as Record<string, unknown>).events = 'nope')),
        },
        {
          label: 'event row missing columns',
          body: corrupt(file, (f) => ((f as unknown as Record<string, unknown>).events = [{ seq: 1 }])),
        },
        {
          label: 'duplicate primary key mid-insert',
          body: corrupt(file, (f) => {
            const row = { ...(file.events[0] as Record<string, unknown>) };
            (f as unknown as Record<string, unknown>).events = [row, row];
          }),
        },
      ];
      for (const c of bad) {
        const res = await t.app.inject({
          method: 'POST',
          url: '/api/worlds/import',
          headers: { cookie, origin: TEST_ORIGIN, 'content-type': 'application/gzip' },
          payload: c.body,
        });
        expect(res.statusCode, c.label).toBe(400);
        expect(res.json(), c.label).toMatchObject({ error: 'bad_world_file' });
      }
      // nothing was written by any failed import
      expect(tableCount(t, 'worlds')).toBe(before.worlds);
      expect(t.worlds.list().length).toBe(before.list);
      for (const [name, n] of Object.entries(before.tables)) {
        expect(tableCount(t, name), name).toBe(n);
      }
      // and a good file still imports afterwards
      const ok = await t.app.inject({
        method: 'POST',
        url: '/api/worlds/import',
        headers: { cookie, origin: TEST_ORIGIN, 'content-type': 'application/gzip' },
        payload: good,
      });
      expect(ok.statusCode).toBe(201);
    } finally {
      await t.close();
    }
  }, 30_000);

  it('guards export and import: 401 without a session, 404 unknown world, 403 bad origin', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const worldId = await makeWorld(t, cookie);
      const noAuth = await t.app.inject({ method: 'GET', url: `/api/worlds/${worldId}/export` });
      expect(noAuth.statusCode).toBe(401);
      const noAuthImport = await t.app.inject({
        method: 'POST',
        url: '/api/worlds/import',
        headers: { origin: TEST_ORIGIN, 'content-type': 'application/gzip' },
        payload: gzipSync(Buffer.from('{}')),
      });
      expect(noAuthImport.statusCode).toBe(401);
      const unknown = await t.app.inject({
        method: 'GET',
        url: '/api/worlds/w_missing/export',
        headers: { cookie },
      });
      expect(unknown.statusCode).toBe(404);
      const good = (await getExport(t, cookie, worldId)).rawPayload;
      const badOrigin = await t.app.inject({
        method: 'POST',
        url: '/api/worlds/import',
        headers: { cookie, origin: 'http://evil.example', 'content-type': 'application/gzip' },
        payload: good,
      });
      expect(badOrigin.statusCode).toBe(403);
      expect(badOrigin.json()).toMatchObject({ error: 'bad_origin' });
      const jsonBody = await t.app.inject({
        method: 'POST',
        url: '/api/worlds/import',
        headers: { cookie, origin: TEST_ORIGIN },
        payload: { format: 'qhworld' },
      });
      expect(jsonBody.statusCode).toBe(400);
      expect(jsonBody.json()).toMatchObject({ error: 'bad_world_file' });
    } finally {
      await t.close();
    }
  }, 30_000);
});
