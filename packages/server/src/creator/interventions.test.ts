import { DEFAULT_WORLD_CONFIG, type WorldSummary } from '@qh/contracts';
import * as qhSim from '@qh/sim';
import type { WorldState } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN, type TestApp } from '../testHelpers.js';
import type { WorldRunner } from '../world/registry.js';

interface World {
  id: string;
  cookie: string;
  runner: WorldRunner;
  a: number;
  b: number;
}

interface VowOptions {
  noWonders: boolean;
  worldNotPeople?: boolean;
}

async function boot(t: TestApp, vows: VowOptions = { noWonders: false, worldNotPeople: true }): Promise<World> {
  const cookie = await doSetup(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/worlds',
    headers: { origin: TEST_ORIGIN, cookie },
    payload: {
      config: {
        ...DEFAULT_WORLD_CONFIG,
        seed: 22,
        size: 'S',
        name: 'World not people',
        vows: {
          noWonders: vows.noWonders,
          addressMode: 'anyone',
          worldNotPeople: vows.worldNotPeople ?? false,
        },
      },
    },
  });
  expect(res.statusCode).toBe(201);
  const id = (res.json() as { id: string }).id;
  const runner = t.worlds.get(id) as WorldRunner;
  const [mx, my] = runner.sim.state.map!.meadow;
  const a = runner.sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true }).humanId;
  const b = runner.sim.createHuman({ name: 'Cedar', sex: 'M', x: mx + 1, y: my, surprise: true }).humanId;
  return { id, cookie, runner, a, b };
}

async function miracle(
  t: TestApp,
  world: World,
  kind: 'rain' | 'calm' | 'heal' | 'bless_harvest',
  targetId?: number,
) {
  return t.app.inject({
    method: 'POST',
    url: `/api/worlds/${world.id}/miracles`,
    headers: { cookie: world.cookie, origin: TEST_ORIGIN },
    payload: { kind, ...(targetId !== undefined ? { targetId } : {}) },
  });
}

interface LedgerRow {
  kind: string;
  summary: string;
  details: Record<string, unknown>;
}

async function ledger(t: TestApp, world: World): Promise<LedgerRow[]> {
  const res = await t.app.inject({
    method: 'GET',
    url: `/api/worlds/${world.id}/ledger`,
    headers: { cookie: world.cookie },
  });
  expect(res.statusCode).toBe(200);
  return res.json() as LedgerRow[];
}

type RecordIntervention = (
  state: WorldState,
  kind: 'miracle' | 'sign' | 'herald' | 'herald_idea',
  refId: number,
) => unknown;

function interventionHelper(): RecordIntervention {
  const fn = (qhSim as unknown as { recordIntervention?: RecordIntervention }).recordIntervention;
  expect(typeof fn).toBe('function');
  return fn!;
}

describe('P12.1 C-INTERVENTIONS: world, not people', () => {
  it('heal is refused under worldNotPeople', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t, { noWonders: false, worldNotPeople: true });
      const res = await miracle(t, world, 'heal', world.a);
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ error: 'vow_world_not_people' });
      expect(world.runner.sim.state.config.vows.worldNotPeople).toBe(true);
      expect(world.runner.sim.state.interventions).toBe(0);
      const rows = await ledger(t, world);
      expect(rows.filter((e) => e.kind === 'intervention.counted')).toHaveLength(0);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('rain, calm and bless are allowed', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t, { noWonders: false, worldNotPeople: true });
      expect((await miracle(t, world, 'rain', world.a)).statusCode).toBe(200);
      expect((await miracle(t, world, 'calm', world.a)).statusCode).toBe(200);
      expect((await miracle(t, world, 'bless_harvest', world.a)).statusCode).toBe(200);
      expect(world.runner.sim.state.interventions).toBe(3);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('each miracle, sign, Herald creation and Herald idea adds 1', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t);
      const sim = world.runner.sim;
      expect((await miracle(t, world, 'rain', world.a)).statusCode).toBe(200);
      expect(sim.state.interventions).toBe(1);

      // P12.2 (signs) and P12.3 (the Herald) call the same helper when their
      // acts land; the counter and the Ledger event are already wired here.
      const recordIntervention = interventionHelper();
      const before = sim.state.eventBuffer.length;
      recordIntervention(sim.state, 'sign', 7);
      recordIntervention(sim.state, 'herald', 0);
      recordIntervention(sim.state, 'herald_idea', world.a);
      const events = sim.state.eventBuffer.splice(before);
      world.runner.recordEvents(events);
      expect(sim.state.interventions).toBe(4);
      expect(sim.views.stats().interventions).toBe(4);
      const kinds = events.map((e) => e.type);
      expect(kinds).toEqual(['intervention.counted', 'intervention.counted', 'intervention.counted']);
      const kindsPayload = events.map((e) => (e as unknown as { kind: string }).kind);
      expect(kindsPayload).toEqual(['sign', 'herald', 'herald_idea']);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('messages add nothing', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t, { noWonders: false, worldNotPeople: true });
      const thread = t.threads.create(world.id, { humanIds: [world.a] });
      t.threads.post(world.id, thread.id, { text: 'Do you know who made you?' });
      expect(world.runner.sim.state.interventions).toBe(0);
      expect(world.runner.sim.views.stats().interventions).toBe(0);
      const rows = await ledger(t, world);
      expect(rows.some((e) => e.kind === 'creator.message')).toBe(true);
      expect(rows.filter((e) => e.kind === 'intervention.counted')).toHaveLength(0);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('the counter equals the Ledger\'s intervention entries', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t, { noWonders: false, worldNotPeople: true });
      const sim = world.runner.sim;
      expect((await miracle(t, world, 'rain', world.a)).statusCode).toBe(200);
      expect((await miracle(t, world, 'calm', world.a)).statusCode).toBe(200);
      expect((await miracle(t, world, 'bless_harvest', world.a)).statusCode).toBe(200);
      expect((await miracle(t, world, 'heal', world.a)).statusCode).toBe(409);
      const recordIntervention = interventionHelper();
      const before = sim.state.eventBuffer.length;
      recordIntervention(sim.state, 'sign', 12);
      recordIntervention(sim.state, 'herald', 0);
      recordIntervention(sim.state, 'herald_idea', world.b);
      const events = sim.state.eventBuffer.splice(before);
      world.runner.recordEvents(events);

      const rows = (await ledger(t, world)).filter((e) => e.kind === 'intervention.counted');
      expect(rows).toHaveLength(sim.state.interventions);
      expect(rows).toHaveLength(6);
      const countedKinds = rows
        .map((r) => r.details.kind)
        .sort();
      expect(countedKinds).toEqual(['herald', 'herald_idea', 'miracle', 'miracle', 'miracle', 'sign']);
      for (const row of rows) expect(typeof row.details.refId).toBe('number');

      const summary = await t.app.inject({
        method: 'GET',
        url: `/api/worlds/${world.id}`,
        headers: { cookie: world.cookie },
      });
      expect((summary.json() as WorldSummary).interventions).toBe(6);
      expect(sim.views.stats().interventions).toBe(6);
    } finally {
      await t.close();
    }
  }, 20_000);

  it('switching worldNotPeople is logged as a vow change', async () => {
    const t = await makeTestApp();
    try {
      const world = await boot(t, { noWonders: false, worldNotPeople: false });
      const res = await t.app.inject({
        method: 'POST',
        url: `/api/worlds/${world.id}/vows`,
        headers: { cookie: world.cookie, origin: TEST_ORIGIN },
        payload: { vow: 'worldNotPeople', value: true },
      });
      expect(res.statusCode).toBe(200);
      expect(world.runner.sim.state.config.vows.worldNotPeople).toBe(true);
      const rows = await ledger(t, world);
      const vowRows = rows.filter((e) => e.kind === 'vow.changed');
      expect(vowRows).toHaveLength(1);
      expect(vowRows[0]!.summary).toContain('worldNotPeople: false → true');
      expect((await miracle(t, world, 'heal', world.a)).statusCode).toBe(409);
    } finally {
      await t.close();
    }
  }, 20_000);
});
