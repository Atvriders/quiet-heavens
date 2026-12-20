import {
  DEFAULT_WORLD_CONFIG,
  TICKS_PER_DAY,
  calendarAt,
  type MindRequest,
} from '@qh/contracts';
import {
  addRegardFor,
  checkKingdoms,
  createStructure,
  huntDaily,
  maybeRequestHuntDecisions,
  noteChiefChange,
  requestHideDecisions,
  type Human,
  type WorldState,
} from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';
import type { WorldRunner } from './registry.js';

function nameOf(i: number): string {
  return `Citizen ${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`;
}

function applyChoice(sim: WorldRunner['sim'], req: MindRequest, choice: string) {
  return sim.applyMindResult({
    requestId: req.id,
    worldId: req.worldId,
    kind: 'DECIDE',
    ok: true,
    source: 'template',
    output: { choice, reason: 'The house must stand.', says: null, saysTags: [], tags: [] },
    memoriesWritten: [],
  });
}

/** S28 Hidden in the huts (round 3). */
describe('S28 Hidden in the huts', () => {
  it('hunts a preaching messenger: followers hide them, nearby households are punished, and the found messenger becomes a servant', async () => {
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
            seed: 28,
            size: 'S',
            name: 'S28 isle',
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
      const citizens: Human[] = [];
      for (let i = 0; i < 61; i++) citizens.push(spawn(nameOf(i), i === 0 ? 70 : 30));
      const founder = citizens[0]!;
      const child = citizens[1]!;
      const king = citizens[2]!;
      child.parents = [founder.id, null];
      king.parents = [child.id, null];
      founder.alive = false;
      founder.deathTick = state.tick;
      founder.deathCause = 'old_age';
      founder.belief.heardVoice = true;
      const tomb = createStructure(state, 'tomb', mx, my, founder.id);
      tomb.progress = 100;
      tomb.builtTick = 0;
      tomb.condition = 100;
      tomb.data.bodyId = founder.id;
      state.settlements.push({
        id: (state.counters.settlement ?? 0) + 1,
        peopleId: 1,
        name: 'the First People',
        x: mx,
        y: my,
        foundedTick: 0,
        lastDwellingTick: 0,
      });
      state.counters.settlement = state.settlements[0]!.id;
      noteChiefChange(state, 1, founder.id);
      noteChiefChange(state, 1, child.id);
      noteChiefChange(state, 1, king.id);
      king.roles = ['chief'];
      checkKingdoms(state);
      state.eventBuffer.splice(0);

      const target = spawn('Target Messenger');
      target.roles = ['messenger'];
      state.messengerId = target.id;
      const hider = spawn('Hider');
      hider.belief.messenger = { messengerId: target.id, status: 'follower' };
      hider.belief.faith = 60;
      addRegardFor(state, hider.id, target.id).affinity = 50;
      const householdMembers = [spawn('Kin One'), spawn('Kin Two')];
      state.households.push({
        id: 1,
        peopleId: 1,
        memberIds: householdMembers.map((h) => h.id),
        homeStructureId: null,
        createdTick: 0,
      });
      for (const h of householdMembers) h.peopleId = 1;

      // The messenger preaches near the king's settlement: the king decides.
      maybeRequestHuntDecisions(state, target);
      const req = state.mindRequests.find(
        (r) => r.kind === 'DECIDE' && r.payload.decision === 'hunt_fugitive',
      )!;
      expect(req).toBeDefined();
      state.eventBuffer.splice(0);
      runner.recordEvents(applyChoice(sim, req, 'hunt'));
      const hunt = state.hunts!.find((h) => h.active)!;
      expect(hunt).toBeDefined();

      // A follower hides the messenger: not found that day.
      requestHideDecisions(state, hunt);
      const hideReq = state.mindRequests.find(
        (r) =>
          r.kind === 'DECIDE' &&
          r.payload.decision === 'hide_messenger' &&
          r.subjects.includes(hider.id),
      )!;
      expect(hideReq).toBeDefined();
      runner.recordEvents(applyChoice(sim, hideReq, 'hide'));
      state.rng.social = [0, 0, 0, 0];
      state.eventBuffer.splice(0);
      huntDaily(state, calendarAt(state.tick).dayIndex);
      expect(hunt.active).toBe(true);
      const punished = state.eventBuffer.find((e) => e.type === 'household_punished');
      expect(punished).toBeDefined();
      runner.recordEvents(state.eventBuffer.splice(0));
      expect(householdMembers.every((h) => h.status === 'servant')).toBe(true);

      // The next day the hiding has expired; searchers near find the messenger,
      // who is taken to the king's settlement as a servant, not killed.
      state.tick += TICKS_PER_DAY;
      state.eventBuffer.splice(0);
      huntDaily(state, calendarAt(state.tick).dayIndex);
      const ended = state.eventBuffer.find((e) => e.type === 'hunt.ended');
      expect(ended).toMatchObject({ huntId: hunt.id, reason: 'found' });
      runner.recordEvents(state.eventBuffer.splice(0));
      expect(target.alive).toBe(true);
      expect(target.status).toBe('servant');
      expect(Math.max(Math.abs(target.x - mx), Math.abs(target.y - my))).toBeLessThanOrEqual(2);
      const dbHunt = t.db
        .prepare(
          "SELECT type, payload_json FROM events WHERE world_id = ? AND type IN ('hunt.started','household_punished','hunt.ended') ORDER BY seq",
        )
        .all(id) as unknown as Array<{ type: string; payload_json: string }>;
      const huntTypes = dbHunt.map((r) => r.type);
      expect(huntTypes[0]).toBe('hunt.started');
      expect(huntTypes.at(-1)).toBe('hunt.ended');
      expect(huntTypes.filter((x) => x === 'household_punished').length).toBeGreaterThanOrEqual(1);
      expect(JSON.parse(dbHunt.at(-1)!.payload_json)).toMatchObject({ reason: 'found' });
    } finally {
      await t.close();
    }
  }, 30_000);
});
