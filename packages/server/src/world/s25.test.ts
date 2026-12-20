import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, type MindRequest } from '@qh/contracts';
import { EcoEngine, extractFeatures, loadCorpus } from '@qh/mind';
import {
  addRegardFor,
  deliverCreatorMessage,
  followChance,
  preach,
  type Human,
  type WorldState,
} from '@qh/sim';
import { describe, expect, it } from 'vitest';
import { doSetup, makeTestApp, TEST_ORIGIN } from '../testHelpers.js';
import type { WorldRunner } from './registry.js';

const MESSAGE = 'Remember me and do not eat from the violet tree beside the river.';
type Story = WorldState['stories'][number];

function setStoryDevotion(h: Human, storyId: number, devotion: number): void {
  const b = h.belief as unknown as {
    storyDevotions?: Array<{ storyId: number; devotion: number }>;
  };
  const list = (b.storyDevotions ??= []);
  const existing = list.find((d) => d.storyId === storyId);
  if (existing) existing.devotion = devotion;
  else list.push({ storyId, devotion });
}

function addVersion(story: Story, holderId: number, text: string, fidelity: number): void {
  story.versions.push({
    holderId,
    text,
    fidelity,
    generation: 0,
    learnedTick: 1,
    fromId: null,
    written: false,
  });
}

function ecoChoice(
  engine: EcoEngine,
  state: WorldState,
  req: MindRequest,
  want: string,
): Record<string, unknown> {
  for (let i = 0; i < 120; i++) {
    const candidate: MindRequest = i === 0 ? req : { ...req, id: `${req.id}:eco${i}` };
    const view = extractFeatures(candidate, [], state.worldSeed);
    const out = engine.complete(candidate, [], view) as Record<string, unknown>;
    if (out.choice === want) return out;
  }
  throw new Error(`Eco never chose ${want}`);
}

/** S25 We already know (round 3). */
describe('S25 We already know', () => {
  it('an elder denounces a new messenger, p_follow drops x0.3, a witness incites a mob, rescuers pull the messenger out and the mob disperses target_gone', async () => {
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
            seed: 25,
            size: 'S',
            name: 'S25 isle',
            vows: { noWonders: false, addressMode: 'anyone', worldNotPeople: false },
          },
        },
      });
      expect(created.statusCode).toBe(201);
      const id = (created.json() as { id: string }).id;
      const runner = t.worlds.get(id) as WorldRunner;
      const sim = runner.sim;
      const [mx, my] = sim.state.map!.meadow;
      const spawn = (name: string, ageYears = 30) => {
        const hid = sim.createHuman({ name, sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
        const h = sim.state.humans.find((p) => p.id === hid)!;
        h.birthTick = sim.state.tick - ageYears * 17_280;
        return h;
      };

      const old = spawn('Old Messenger', 40);
      const elder = spawn('Elder', 60);
      const adults = [spawn('One'), spawn('Two'), spawn('Three'), spawn('Four')];
      for (const h of [old, elder, ...adults]) h.lod = 'BACKGROUND';

      // The old messenger's story, held by 3 of 5 living adults at 0.8 (60%).
      sim.state.messengerId = old.id;
      deliverCreatorMessage(sim.state, {
        threadId: 1,
        messageId: 1,
        toIds: [old.id],
        text: MESSAGE,
        kind: 'speech',
        factId: null,
      });
      const story = sim.state.stories[0]!;
      old.alive = false;
      old.deathTick = sim.state.tick;
      old.deathCause = 'old_age';
      sim.drainMindRequests();
      elder.roles = ['elder'];
      for (const h of [elder, adults[0]!, adults[1]!]) addVersion(story, h.id, MESSAGE, 0.8);
      addVersion(story, adults[2]!.id, 'Remember me.', 0.4);
      addVersion(story, adults[3]!.id, 'Remember me.', 0.4);
      setStoryDevotion(elder, story.id, 0.6);

      // Dawn closes the canon for the people.
      sim.step(TICKS_PER_DAY);
      for (const h of [elder, ...adults]) {
        expect((h.belief as unknown as { voiceFinished?: boolean }).voiceFinished).toBe(true);
      }

      // Later a new messenger arrives, with joiners and rescuers around.
      const newMessenger = spawn('New Messenger');
      const joiners = [spawn('Joiner One'), spawn('Joiner Two'), spawn('Joiner Three'), spawn('Joiner Four')];
      const rescuers = [
        spawn('Rescuer One'),
        spawn('Rescuer Two'),
        spawn('Rescuer Three'),
        spawn('Rescuer Four'),
        spawn('Rescuer Five'),
      ];
      for (const h of sim.state.humans) h.lod = 'BACKGROUND';

      // The new messenger preaches; the elder gets DECIDE denounce_messenger.
      sim.state.messengerId = newMessenger.id;
      elder.traits.pride = 0.5;
      for (const j of joiners) {
        for (const o of [elder, ...adults, ...joiners, ...rescuers]) {
          if (o.id !== j.id && o.id !== newMessenger.id) addRegardFor(sim.state, j.id, o.id).affinity = 30;
        }
        addRegardFor(sim.state, j.id, newMessenger.id).affinity = 0;
      }
      const day = Math.floor((36 + sim.tick) / TICKS_PER_DAY);
      for (const j of joiners) {
        sim.state.mindTagsDaily[`${day}:${j.id}`] = {
          count: 0,
          stanceSum: 0,
          mentions: 0,
          thinks: 0,
          emotions: { anger: 1 },
          signatures: {},
        };
      }
      for (const r of rescuers) addRegardFor(sim.state, r.id, newMessenger.id).affinity = 35;
      (sim.state.copyCheckLog ??= []).push({
        checkerId: newMessenger.id,
        tabletId: 1,
        tick: sim.tick,
        witnessIds: [rescuers[3]!.id],
      });
      (rescuers[4] as unknown as { status?: string }).status = 'servant';
      preach(sim.state, newMessenger);
      const denounce = sim.state.mindRequests.find(
        (r) =>
          r.kind === 'DECIDE' &&
          r.payload.decision === 'denounce_messenger' &&
          r.subjects.includes(elder.id),
      )!;
      expect(denounce).toBeDefined();
      expect(Number(denounce.payload.denounceChance)).toBeCloseTo(0.3 + 0.4 * 0.5 + 0.2 * 0.6, 6);

      const listener = adults[2]!;
      listener.belief.trustInVoice = 0.5;
      listener.belief.faith = 50;
      addRegardFor(sim.state, listener.id, newMessenger.id).affinity = 20;
      listener.belief.messenger = { messengerId: null, status: 'undecided' };
      const before = followChance(sim.state, listener, newMessenger);
      expect(before).toBeGreaterThan(0);

      const engine = new EcoEngine(loadCorpus());
      sim.state.eventBuffer.splice(0);
      sim.state.rng.social = [0, 0, 0, 0]; // witness incite roll < 0.3; joiners roll < 0.6
      const out = ecoChoice(engine, sim.state, denounce, 'denounce');
      const applied = sim.applyMindResult({
        requestId: denounce.id,
        worldId: id,
        kind: 'DECIDE',
        ok: true,
        source: 'template',
        output: out,
        memoriesWritten: [],
      });
      runner.recordEvents(applied);
      expect(applied.find((e) => e.type === 'messenger_denounced')).toMatchObject({
        elderId: elder.id,
        messengerId: newMessenger.id,
      });
      expect(applied.find((e) => e.type === 'mob.incited')).toMatchObject({
        targetId: newMessenger.id,
      });
      expect(followChance(sim.state, listener, newMessenger)).toBeCloseTo(before * 0.3, 6);

      const mob = sim.state.mobs.find((m) => m.active);
      expect(mob).toBeDefined();
      expect(mob!.targetId).toBe(newMessenger.id);
      expect(applied.find((e) => e.type === 'mob.formed')).toMatchObject({ targetId: newMessenger.id });

      const rescues = sim.state.mindRequests.filter(
        (r) => r.kind === 'DECIDE' && r.payload.decision === 'rescue_messenger',
      );
      expect(rescues.length).toBe(3);
      const beforeX = newMessenger.x;
      const beforeY = newMessenger.y;
      const rescueOut = ecoChoice(engine, sim.state, rescues[0]!, 'rescue');
      const rescueEvents = sim.applyMindResult({
        requestId: rescues[0]!.id,
        worldId: id,
        kind: 'DECIDE',
        ok: true,
        source: 'template',
        output: rescueOut,
        memoriesWritten: [],
      });
      runner.recordEvents(rescueEvents);
      expect(rescueEvents.find((e) => e.type === 'rescued')).toMatchObject({
        targetId: newMessenger.id,
      });
      expect(rescueEvents.find((e) => e.type === 'mob.dispersed')).toMatchObject({
        mobId: mob!.id,
        reason: 'target_gone',
      });
      expect(mob!.active).toBe(false);
      expect(
        Math.max(Math.abs(newMessenger.x - beforeX), Math.abs(newMessenger.y - beforeY)),
      ).toBeGreaterThan(4);

      // The events are in the world log.
      const types = (
        t.db
          .prepare(
            "SELECT type, payload_json FROM events WHERE world_id = ? AND type IN ('messenger_denounced','mob.formed','rescued') ORDER BY seq",
          )
          .all(id) as unknown as Array<{ type: string; payload_json: string }>
      ).map((r) => r.type);
      expect(types).toEqual(['messenger_denounced', 'mob.formed', 'rescued']);
      const dispersed = t.db
        .prepare(
          "SELECT payload_json FROM events WHERE world_id = ? AND type = 'mob.dispersed' ORDER BY seq DESC LIMIT 1",
        )
        .get(id) as { payload_json: string } | undefined;
      expect(dispersed).toBeDefined();
      expect(JSON.parse(dispersed!.payload_json)).toMatchObject({ reason: 'target_gone' });
    } finally {
      await t.close();
    }
  }, 30_000);
});
