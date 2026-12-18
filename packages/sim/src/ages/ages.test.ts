import { DEFAULT_WORLD_CONFIG, Rng, tickAt, type RngState } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { kill } from '../humans/life.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import { getRegard } from '../social/relationships.js';
import {
  AGE_LENGTH_TICKS, agesDaily, followersCount, followChance, preach, rollEcoFollow,
} from '../index.js';

function makeSim(): Sim {
  return Sim.create({ worldId: 'w_p71ages', config: { ...DEFAULT_WORLD_CONFIG, seed: 29, size: 'S' } });
}

function landNearMeadow(sim: Sim, k: number): [number, number] {
  const map = sim.state.map!;
  const [mx, my] = map.meadow;
  let seen = 0;
  for (let r = 0; r <= 8; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = mx + dx;
        const y = my + dy;
        if (x < 0 || y < 0 || x >= map.size || y >= map.size) continue;
        if (['ocean', 'shallows', 'lake', 'river'].includes(biomeNameOf(map.biome[y * map.size + x]!))) continue;
        if (seen === k) return [x, y];
        seen += 1;
      }
    }
  }
  throw new Error('no land near the meadow');
}

function spawn(sim: Sim, name: string, k: number): Human {
  const [x, y] = landNearMeadow(sim, k);
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears: 30 }).humanId;
  return sim.state.humans.find((h) => h.id === id)!;
}

function rngStateMatching(preds: Array<(v: number) => boolean>): RngState {
  for (let seed = 1; seed < 200_000; seed++) {
    const base = Rng.fromSeed(seed, 'ages-test');
    const probe = new Rng([...base.s] as [number, number, number, number]);
    let ok = true;
    for (const pred of preds) if (!pred(probe.next())) ok = false;
    if (ok) return [...base.s] as RngState;
  }
  throw new Error('no rng seed found');
}

describe('P7.1 S9: messenger mode and preaching', () => {
  it('chooses one messenger, refuses a second in the same age, and preaches to listeners within 6 tiles', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    const listeners = ['Cedar', 'Rowan', 'Tam', 'Wren', 'Pip'].map((n, i) => spawn(sim, n, i + 1));
    for (const l of listeners) l.lod = 'BACKGROUND';
    listeners[0]!.lod = 'FOCAL';

    const events = sim.chooseMessenger(a.id);
    expect(events.some((e) => e.type === 'messenger.chosen' && e.humanId === a.id && e.ageIndex === 0)).toBe(true);
    expect(sim.views.age()).toMatchObject({ index: 0, messengerId: a.id, endTick: null });
    expect(() => sim.chooseMessenger(listeners[1]!.id)).toThrow('messenger_already_chosen');
    expect(sim.state.messengerId).toBe(a.id);

    // The messenger holds the Creator's words and preaches.
    deliverCreatorMessage(sim.state, {
      threadId: 1, messageId: 1, toIds: [a.id], text: 'Do not eat from the violet tree.', kind: 'speech', factId: null,
    });
    sim.state.eventBuffer.length = 0;
    sim.drainMindRequests();
    preach(sim.state, a);
    const heard = sim.state.eventBuffer.find((e) => e.type === 'preaching.heard') as unknown as
      | { messengerId: number; listenerIds: number[] }
      | undefined;
    expect(heard).toBeDefined();
    expect(heard!.messengerId).toBe(a.id);
    expect(heard!.listenerIds.sort((x, y) => x - y)).toEqual(listeners.map((l) => l.id).sort((x, y) => x - y));
    // Listeners got a story version of the message.
    const story = sim.state.stories.find((s) => s.originalText.includes('violet tree'))!;
    for (const l of listeners) expect(story.versions.some((v) => v.holderId === l.id)).toBe(true);
    // FOCAL listeners heard and await a DECIDE; the rest rolled the Eco rule.
    expect(listeners[0]!.belief.messenger.status).toBe('heard');

    // FOCAL listeners get a DECIDE follow_messenger; the rest rolled the Eco rule.
    const decides = sim.state.mindRequests.filter((r) => r.kind === 'DECIDE' && r.payload.decision === 'follow_messenger');
    expect(decides).toHaveLength(1);
    expect(decides[0]!.subjects).toEqual([listeners[0]!.id]);
    expect(decides[0]!.payload.messengerId).toBe(a.id);
    const joinChance = decides[0]!.payload.joinChance as number;
    expect(joinChance).toBeGreaterThanOrEqual(0);
    expect(joinChance).toBeLessThanOrEqual(1);
    for (const l of listeners.slice(1)) {
      expect(['follower', 'rejecter', 'undecided']).toContain(l.belief.messenger.status);
    }

    // A scripted follow decision makes a follower.
    sim.applyMindResult({
      requestId: decides[0]!.id, worldId: decides[0]!.worldId, kind: 'DECIDE', ok: true, source: 'llm',
      output: {
        choice: 'follow', reason: 'He speaks for the voice.', says: null,
        tags: { mentionsCreator: true, stanceToCreator: 0.5, thinksOfCreator: true, signature: 'none', emotions: ['hope'] },
      },
      memoriesWritten: [],
    });
    expect(listeners[0]!.belief.messenger).toMatchObject({ messengerId: a.id, status: 'follower' });

    // Followers = living followers for the current messenger.
    const manual = sim.state.humans.filter(
      (h) => h.alive && h.belief.messenger.messengerId === sim.state.messengerId && h.belief.messenger.status === 'follower',
    ).length;
    expect(followersCount(sim.state)).toBe(manual);
    expect(followersCount(sim.state)).toBeGreaterThanOrEqual(2); // the messenger and the scripted follower
    expect(sim.views.stats().followers).toBe(manual);
    // A dead follower no longer counts.
    kill(sim.state, listeners[0]!, 'illness');
    expect(followersCount(sim.state)).toBe(manual - 1);
  });

  it('Eco rolls give at least one follower when the chance is high', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    const listeners = ['Cedar', 'Rowan', 'Tam', 'Wren', 'Pip'].map((n, i) => spawn(sim, n, i + 1));
    for (const l of listeners) {
      l.lod = 'BACKGROUND';
      l.belief.trustInVoice = 1;
      l.belief.faith = 100;
      l.belief.devotions = [];
      getRegard(sim.state, l.id, a.id).affinity = 100;
    }
    sim.chooseMessenger(a.id);
    sim.state.rng.social = rngStateMatching([(v) => v < 0.5]);
    preach(sim.state, a);
    expect(followersCount(sim.state)).toBeGreaterThanOrEqual(2);
    expect(
      sim.state.eventBuffer.some((e) => e.type === 'follower.changed' && e.status === 'follower'),
    ).toBe(true);
  });

  it('the Eco follow probability matches its formula over 2,000 trials, within 3σ', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    const l = spawn(sim, 'Cedar', 1);
    l.belief.trustInVoice = 0.4;
    l.belief.faith = 50;
    l.belief.devotions = [{ deityId: 1, devotion: 0.25 }];
    getRegard(sim.state, l.id, a.id).affinity = 20;
    // 0.15 + 0.3*0.4 + 0.2*0.5 + 0.2*0.2 - 0.2*0.25 = 0.36
    const p = followChance(sim.state, l, a);
    expect(p).toBeCloseTo(0.36, 9);

    const rng = Rng.fromSeed(123, 'follow-trials');
    let follows = 0;
    const N = 2000;
    for (let i = 0; i < N; i++) if (rng.next() < p) follows += 1;
    const sigma = Math.sqrt(N * p * (1 - p));
    expect(Math.abs(follows - N * p)).toBeLessThan(3 * sigma);

    // With p clamped to 0 nobody follows; the rejecter roll is 0.3.
    l.belief.trustInVoice = 0;
    l.belief.faith = 0;
    l.belief.devotions = [{ deityId: 1, devotion: 1 }];
    getRegard(sim.state, l.id, a.id).affinity = 0;
    expect(followChance(sim.state, l, a)).toBe(0);
    sim.state.rng.social = rngStateMatching([() => true, (v) => v < 0.3]);
    expect(rollEcoFollow(sim.state, l, a)).toBe('rejecter');
    sim.state.rng.social = rngStateMatching([() => true, (v) => v >= 0.3]);
    expect(rollEcoFollow(sim.state, l, a)).toBe('undecided');
  });
});

describe('P7.1 irreversibility and age end', () => {
  it('a second selection is refused even after a snapshot restore', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    const b = spawn(sim, 'Cedar', 1);
    sim.chooseMessenger(a.id);
    const restored = Sim.restore(sim.snapshot());
    expect(restored.state.messengerId).toBe(a.id);
    expect(restored.state.age).toMatchObject({ index: 0, endTick: null });
    expect(() => restored.chooseMessenger(b.id)).toThrow('messenger_already_chosen');
    expect(restored.state.messengerId).toBe(a.id);
  });

  it('the messenger\'s death ends the age; a new selection starts age index + 1', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    const b = spawn(sim, 'Cedar', 1);
    sim.chooseMessenger(a.id);
    kill(sim.state, a, 'illness');
    sim.state.tick = tickAt(1, 0) - 2;
    sim.step(4);
    expect(sim.state.messengerId).toBeNull();
    expect(sim.state.age.endTick).not.toBeNull();
    expect(sim.state.age.index).toBe(0);
    const events = sim.chooseMessenger(b.id);
    const chosen = events.find((e) => e.type === 'messenger.chosen') as unknown as { ageIndex: number };
    expect(chosen.ageIndex).toBe(1);
    expect(sim.state.age).toMatchObject({ index: 1, endTick: null });
    expect(sim.state.age.startTick).toBe(sim.state.tick);
    expect(sim.state.messengerId).toBe(b.id);
    expect(sim.views.age()).toMatchObject({ index: 1, messengerId: b.id });
  });

  it('50 years end an age, and switching back to anyone ends it too', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 0);
    const b = spawn(sim, 'Cedar', 1);
    sim.chooseMessenger(a.id);
    sim.state.tick = sim.state.age.startTick + AGE_LENGTH_TICKS + 1;
    agesDaily(sim.state, 0);
    expect(sim.state.age.endTick).toBe(sim.state.tick);
    expect(sim.state.messengerId).toBeNull();
    sim.chooseMessenger(b.id);
    expect(sim.state.age.index).toBe(1);
    expect(sim.state.age.endTick).toBeNull();

    // Switching the mode from messenger back to anyone ends the age too.
    sim.setAddressMode('messenger');
    sim.setAddressMode('anyone');
    expect(sim.state.messengerId).toBeNull();
    expect(sim.state.age.endTick).not.toBeNull();
    sim.chooseMessenger(a.id);
    expect(sim.state.age.index).toBe(2);
  });
});
