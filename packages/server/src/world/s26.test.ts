import {
  DEFAULT_WORLD_CONFIG,
  calendarAt,
  type MindRequest,
} from '@qh/contracts';
import {
  addRegardFor,
  checkKingdoms,
  createDeity,
  createStructure,
  followChance,
  foundPeople,
  kingdomDaily,
  kingdomOf,
  noteChiefChange,
  sendMissionary,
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
    output: { choice, reason: 'It is the way of the house.', says: null, saysTags: [], tags: [] },
    memoriesWritten: [],
  });
}

/** S26 The house that speaks (round 3). */
describe('S26 The house that speaks', () => {
  it('founds a kingdom, halves subjects p_follow by divine right, makes servants in scarcity, and sends a missionary', async () => {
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
            seed: 26,
            size: 'S',
            name: 'S26 isle',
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
      const grand = citizens[2]!;
      const eldest = citizens[3]!;
      const younger = citizens[4]!;
      child.parents = [founder.id, null];
      grand.parents = [child.id, null];
      eldest.parents = [grand.id, null];
      younger.parents = [grand.id, null];
      grand.children = [eldest.id, younger.id];
      eldest.birthTick = state.tick - 32 * 17_280;
      younger.birthTick = state.tick - 20 * 17_280;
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
      noteChiefChange(state, 1, grand.id);
      grand.roles = ['chief'];
      state.eventBuffer.splice(0);
      checkKingdoms(state);
      runner.recordEvents(state.eventBuffer.splice(0));
      expect(kingdomOf(state, 1)).toBeDefined();
      expect(grand.roles).toContain('king');
      const founded = t.db
        .prepare("SELECT COUNT(*) AS n FROM events WHERE world_id = ? AND type = 'kingdom.founded'")
        .get(id) as { n: number };
      expect(founded.n).toBe(1);

      // Divine right: subjects' p_follow halves unless the king follows.
      const listener = citizens[5]!;
      const messenger = spawn('Messenger');
      listener.belief.trustInVoice = 0.5;
      listener.belief.faith = 50;
      addRegardFor(state, listener.id, messenger.id).affinity = 20;
      listener.belief.messenger = { messengerId: null, status: 'undecided' };
      grand.belief.messenger = { messengerId: messenger.id, status: 'follower' };
      const raw = followChance(state, listener, messenger);
      grand.belief.messenger = { messengerId: null, status: 'undecided' };
      expect(followChance(state, listener, messenger)).toBeCloseTo(raw * 0.5, 6);

      // A small neighbour within 25 tiles, during scarcity, becomes servants.
      const neighbor: Human[] = [];
      for (let i = 0; i < 4; i++) neighbor.push(spawn(`Small ${String.fromCharCode(65 + i)}`));
      foundPeople(state, {
        parentId: 1,
        leaderId: neighbor[0]!.id,
        memberIds: neighbor.map((h) => h.id),
        name: 'the Small Folk',
        gloss: 'the small folk',
      });
      sim.drainMindRequests();
      state.settlements.push({
        id: (state.counters.settlement ?? 0) + 1,
        peopleId: 2,
        name: 'the Small Folk',
        x: mx + 5,
        y: my,
        foundedTick: 0,
        lastDwellingTick: 0,
      });
      state.counters.settlement = state.settlements.at(-1)!.id;
      for (const h of state.humans) if (h.alive && h.peopleId === 1) h.inventory = [];
      state.eventBuffer.splice(0);
      kingdomDaily(state, calendarAt(state.tick).dayIndex);
      const makeReq = state.mindRequests.find(
        (r) => r.kind === 'DECIDE' && r.payload.decision === 'make_servants',
      )!;
      expect(makeReq).toBeDefined();
      runner.recordEvents(applyChoice(sim, makeReq, 'make_servants'));
      expect(neighbor.every((h) => h.status === 'servant')).toBe(true);
      const made = t.db
        .prepare("SELECT COUNT(*) AS n FROM events WHERE world_id = ? AND type = 'made_servants'")
        .get(id) as { n: number };
      expect(made.n).toBe(1);

      // A missionary preaches to another people with faith but another claim.
      const far: Human[] = [];
      for (let i = 0; i < 3; i++) far.push(spawn(`Far ${String.fromCharCode(65 + i)}`));
      foundPeople(state, {
        parentId: 1,
        leaderId: far[0]!.id,
        memberIds: far.map((h) => h.id),
        name: 'the Far Folk',
        gloss: 'the far folk',
      });
      sim.drainMindRequests();
      state.settlements.push({
        id: (state.counters.settlement ?? 0) + 1,
        peopleId: 3,
        name: 'the Far Folk',
        x: mx,
        y: my,
        foundedTick: 0,
        lastDwellingTick: 0,
      });
      state.counters.settlement = state.settlements.at(-1)!.id;
      for (const h of far) h.belief.faith = 40;
      const deity = createDeity(state, {
        name: 'House God',
        gloss: 'a god of the house',
        domain: 'sky',
        peopleId: 1,
        origin: { kind: 'ancestor', humanId: founder.id },
      });
      const preacher = citizens[6]!;
      preacher.belief.devotions.push({ deityId: deity.id, devotion: 0.8 });
      state.rng.religion = [0, 0, 0, 0];
      state.eventBuffer.splice(0);
      expect(sendMissionary(state, grand, 3)).toBe(true);
      runner.recordEvents(state.eventBuffer.splice(0));
      const mission = t.db
        .prepare("SELECT COUNT(*) AS n FROM events WHERE world_id = ? AND type = 'missionary_preached'")
        .get(id) as { n: number };
      expect(mission.n).toBe(1);
      expect(
        far.some((h) => (h.belief.claimDevotions ?? []).some((c) => c.claim === 'house:1' && c.devotion > 0)),
      ).toBe(true);
    } finally {
      await t.close();
    }
  }, 30_000);
});
