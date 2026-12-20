import {
  DEFAULT_WORLD_CONFIG,
  TICKS_PER_YEAR,
  calendarAt,
} from '@qh/contracts';
import { createDeity, createStructure, kingdomDaily, type Human, type WorldState } from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';
import type { WorldRunner } from './registry.js';

/** S27 The spring debt (round 3). */
describe('S27 The spring debt', () => {
  it('a proud devoted priest who perceived a fear whisper takes one young adult from the poorest household as a temple servant', async () => {
    const t = await makeTestApp();
    try {
      const cookie = await doSetup(t);
      const created = await t.app.inject({
        method: 'POST',
        url: '/api/worlds',
        headers: { origin: TEST_ORIGIN, cookie },
        payload: {
          config: {
            ...DEFAULT_WORLD_CONFIG,
            seed: 27,
            size: 'S',
            name: 'S27 isle',
            vows: { noWonders: false, addressMode: 'anyone', worldNotPeople: false },
          },
        },
      });
      expect(created.statusCode).toBe(201);
      const id = (created.json() as { id: string }).id;
      const runner = t.worlds.get(id) as WorldRunner;
      const sim = runner.sim;
      const state: WorldState = sim.state;
      const [mx, my] = state.map!.meadow;
      const spawn = (name: string, ageYears = 30): Human => {
        const hid = sim.createHuman({ name, sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
        const h = state.humans.find((p) => p.id === hid)!;
        h.birthTick = state.tick - ageYears * 17_280;
        return h;
      };

      const priest = spawn('Priest', 40);
      priest.roles = ['priest'];
      priest.traits.pride = 0.6;
      const mother = spawn('Mother', 40);
      const young = spawn('Young', 20);
      const rich = spawn('Rich', 40);
      const richYoung = spawn('Rich Young', 22);
      const witness = spawn('Witness', 30);
      const temple = createStructure(state, 'temple', mx, my, priest.id);
      temple.progress = 100;
      temple.builtTick = 0;
      temple.condition = 100;
      const deity = createDeity(state, {
        name: 'The Watcher',
        gloss: 'a watching god',
        domain: 'sky',
        peopleId: 1,
        origin: { kind: 'ancestor', humanId: mother.id },
      });
      priest.belief.devotions.push({ deityId: deity.id, devotion: 0.75 });
      rich.inventory.push({ item: 'grain', qty: 30, acquiredTick: 0 });
      state.households.push(
        { id: 1, peopleId: 1, memberIds: [mother.id, young.id], homeStructureId: null, createdTick: 0 },
        { id: 2, peopleId: 1, memberIds: [rich.id, richYoung.id], homeStructureId: null, createdTick: 0 },
      );
      mother.householdId = 1;
      young.householdId = 1;
      rich.householdId = 2;
      richYoung.householdId = 2;
      state.murmur.whispers.push({
        id: 1,
        targetId: priest.id,
        targetName: priest.name,
        text: 'They are afraid.',
        tactic: 'fear',
        rationale: '',
        placedTick: TICKS_PER_YEAR - 100,
        day: 110,
        perceived: true,
        perceivedTick: TICKS_PER_YEAR - 100,
        dissolved: false,
        delivered: true,
        injectedTick: null,
        faithBefore: 50,
        faithAfter10d: null,
      });
      state.tick = TICKS_PER_YEAR; // Year 2, spring, day 1
      expect(calendarAt(state.tick).season).toBe('spring');
      state.eventBuffer.splice(0);
      kingdomDaily(state, calendarAt(state.tick).dayIndex);
      const req = state.mindRequests.find(
        (r) => r.kind === 'DECIDE' && r.payload.decision === 'take_tribute',
      )!;
      expect(req).toBeDefined();
      const events = sim.applyMindResult({
        requestId: req.id,
        worldId: id,
        kind: 'DECIDE',
        ok: true,
        source: 'template',
        output: { choice: 'take', reason: 'The temple must be served.', says: null, saysTags: [], tags: [] },
        memoriesWritten: [],
      });
      runner.recordEvents(events);
      expect(events.find((e) => e.type === 'taken_to_serve')).toMatchObject({
        priestId: priest.id,
        personId: young.id,
      });
      expect(young.alive).toBe(true);
      expect(young.status).toBe('temple_servant');
      expect(Math.max(Math.abs(young.x - mx), Math.abs(young.y - my))).toBeLessThanOrEqual(2);
      const dayKey = `${calendarAt(state.tick).dayIndex}:${witness.id}`;
      expect(state.mindTagsDaily[dayKey]?.emotions.fear ?? 0).toBeGreaterThan(0);
      const grief = t.db
        .prepare(
          "SELECT COUNT(*) AS n FROM memories WHERE world_id = ? AND human_id = ? AND text LIKE '%grieve%'",
        )
        .get(id, mother.id) as { n: number };
      expect(grief.n).toBe(1);
      const taken = t.db
        .prepare("SELECT COUNT(*) AS n FROM events WHERE world_id = ? AND type = 'taken_to_serve'")
        .get(id) as { n: number };
      expect(taken.n).toBe(1);
    } finally {
      await t.close();
    }
  }, 30_000);
});
