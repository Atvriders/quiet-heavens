import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { speakerSituation } from './situation.js';
import { deliverCreatorMessage } from '../creator/deliver.js';

function fakeHuman(): Human {
  return { id: 7, peopleId: 1 } as unknown as Human;
}

function fakeState(over: Partial<Record<string, unknown>> = {}): WorldState {
  return {
    tick: 100000,
    config: { ...DEFAULT_WORLD_CONFIG, seed: 1, size: 'S' },
    persecutions: [],
    exoduses: [],
    settlements: [],
    exodusHarm: [],
    ...over,
  } as unknown as WorldState;
}

describe('P11.3 speaker situation (C-ECO-R3 §5)', () => {
  const h = fakeHuman();

  it('marked: door marked in the last 60 days only', () => {
    const mark = (markedTick: number) => ({
      id: 1, persecutorId: 2, counterId: null, targets: [7], done: [], startedTick: 0, endedTick: 1, endReason: 'timeout',
      deityId: null, marks: [{ targetId: 7, structureId: 1, markedTick, burnTick: 0, agents: [], burned: false }],
    });
    expect(speakerSituation(fakeState({ persecutions: [mark(100000 - 59 * 144)] }), h)).toBe('marked');
    expect(speakerSituation(fakeState({ persecutions: [mark(100000 - 61 * 144)] }), h)).toBeUndefined();
    expect(speakerSituation(fakeState({ persecutions: [mark(100000)] }), { ...h, id: 99 } as Human)).toBeUndefined();
  });

  it('burned: home burned in the last 120 days only', () => {
    expect(speakerSituation(fakeState({ exodusHarm: [{ kind: 'burned', humanId: 7, tick: 100000 - 119 * 144 }] }), h)).toBe('burned');
    expect(speakerSituation(fakeState({ exodusHarm: [{ kind: 'burned', humanId: 7, tick: 100000 - 121 * 144 }] }), h)).toBeUndefined();
  });

  it('exiled: lives in a settlement founded by an exodus', () => {
    const state = fakeState({
      exoduses: [{ id: 1, settlementId: 5, peopleId: 1, startedTick: 900, arrivedTick: 950, memberIds: [7] }],
      settlements: [{ id: 5, peopleId: 1, name: 'New home', x: 1, y: 1, foundedTick: 950, lastDwellingTick: 950 }],
    });
    expect(speakerSituation(state, h)).toBe('exiled');
    expect(speakerSituation(state, { ...h, peopleId: 2 } as Human)).toBeUndefined();
  });

  it('persecuted: on a running tally only', () => {
    const running = { id: 1, targets: [7], done: [], startedTick: 900, endedTick: null, marks: [] };
    expect(speakerSituation(fakeState({ persecutions: [running] }), h)).toBe('persecuted');
    expect(speakerSituation(fakeState({ persecutions: [{ ...running, endedTick: 999 }] }), h)).toBeUndefined();
    expect(speakerSituation(fakeState({ persecutions: [{ ...running, done: [7] }] }), h)).toBeUndefined();
  });

  it('haven: lives in a haven world', () => {
    expect(speakerSituation(fakeState({ config: { ...DEFAULT_WORLD_CONFIG, seed: 1, size: 'S', kind: 'haven' } }), h)).toBe('haven');
    expect(speakerSituation(fakeState(), h)).toBeUndefined();
  });

  it('witnessed_sign, servant and hunted (ext: r3 fields from P12)', () => {
    expect(
      speakerSituation(fakeState({ signSeenLog: [{ humanId: 7, tick: 100000 - 10 * 144 }] }), h),
    ).toBe('witnessed_sign');
    expect(
      speakerSituation(fakeState({ signSeenLog: [{ humanId: 7, tick: 100000 - 31 * 144 }] }), h),
    ).toBeUndefined();
    expect(speakerSituation(fakeState(), { ...h, status: 'servant' } as Human)).toBe('servant');
    expect(speakerSituation(fakeState(), { ...h, status: 'temple_servant' } as Human)).toBe('servant');
    expect(speakerSituation(fakeState(), { ...h, status: 'free' } as Human)).toBeUndefined();
    expect(speakerSituation(fakeState({ hunts: [{ targetId: 7, startedTick: 900, endedTick: null }] }), h)).toBe('hunted');
    expect(speakerSituation(fakeState({ hunts: [{ targetId: 7, startedTick: 900, endedTick: 950 }] }), h)).toBeUndefined();
  });

  it('the most recent situation wins, and none is absent', () => {
    const state = fakeState({
      persecutions: [{
        id: 1, persecutorId: 2, counterId: null, targets: [7], done: [], startedTick: 500, endedTick: null, endReason: null,
        deityId: null, marks: [{ targetId: 7, structureId: 1, markedTick: 100000 - 10 * 144, burnTick: 0, agents: [], burned: false }],
      }],
      exodusHarm: [{ kind: 'burned', humanId: 7, tick: 100000 - 100 * 144 }],
    });
    expect(speakerSituation(state, h)).toBe('marked');
    expect(speakerSituation(fakeState(), h)).toBeUndefined();
  });

  it('wired: the REPLY request payload carries the speaker situation', () => {
    const sim = Sim.create({ worldId: 'w_p113_sit', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S' } });
    const [mx, my] = sim.state.map!.meadow;
    const id = sim.createHuman({ name: 'Ash', sex: 'F', x: mx, y: my, surprise: true, ageYears: 30 }).humanId;
    const person = sim.state.humans.find((x) => x.id === id)!;
    const send = (messageId: number) => {
      deliverCreatorMessage(sim.state, { threadId: 1, messageId, toIds: [id], text: 'I am here.', kind: 'speech', factId: null });
      return sim.drainMindRequests().filter((r) => r.kind === 'REPLY').at(-1)!;
    };
    expect(send(1).payload.situation).toBeUndefined();
    sim.state.persecutions.push({
      id: 1, persecutorId: 999, counterId: null, targets: [id], done: [], startedTick: sim.state.tick, endedTick: null,
      endReason: null, deityId: null, lastMarkedDay: 0,
      marks: [{ targetId: id, structureId: 0, markedTick: sim.state.tick, burnTick: 0, agents: [], burned: false }],
    });
    expect(send(2).payload.situation).toBe('marked');
    // The Eco view extracts it as a feature.
    const replyReq = sim.drainMindRequests(); // already drained above; just confirm the helper type is used below
    expect(replyReq).toHaveLength(0);
    expect(person.id).toBe(id);
  });
});
