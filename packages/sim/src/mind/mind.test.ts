import { DEFAULT_WORLD_CONFIG, type MindRequest, type SimEvent, type WorldConfig } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { emit } from '../core/events.js';
import { kill } from '../humans/life.js';
import { getRegard } from '../social/relationships.js';
import { dayEndTick } from './expire.js';

function config(seed = 1): WorldConfig {
  return { ...DEFAULT_WORLD_CONFIG, seed, size: 'S', name: `p3-${seed}` };
}

function makeSim(seed = 1): Sim {
  return Sim.create({ worldId: 'w_p3test0000000', config: config(seed) });
}

function spawn(sim: Sim, name: string, sex: 'F' | 'M', dx = 0, dy = 0): number {
  const [mx, my] = sim.state.map!.meadow;
  return sim.createHuman({ name, sex, x: mx + dx, y: my + dy, surprise: true }).humanId;
}

function human(sim: Sim, id: number) {
  return sim.state.humans.find((h) => h.id === id)!;
}

function planOutput(action = 'GATHER_WOOD') {
  return {
    thought: 'There is work to do.',
    intentions: [{ action, target: null, when: 'morning', why: 'need it' }],
    prayer: null,
    prayerTo: null,
    idea: null,
    coin: [],
    tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] },
  };
}

function applyAll(sim: Sim, requests: MindRequest[], make: (r: MindRequest) => unknown) {
  for (const r of requests) {
    sim.applyMindResult({
      requestId: r.id,
      worldId: r.worldId,
      kind: r.kind,
      ok: true,
      source: 'template',
      output: make(r),
      memoriesWritten: [],
    });
  }
}

function eventsOfType(events: SimEvent[], type: SimEvent['type']) {
  return events.filter((e) => e.type === type);
}

describe('P3.5 triggers: PLAN and pacing', () => {
  it('issues one PLAN per founder at dawn and the plan biases the morning', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    spawn(sim, 'Cedar', 'M', 1);
    sim.setMindRuntime({ maxFocal: 6, maxActive: 18 });
    sim.step(144); // the first dawn after the founding
    const plans = sim.drainMindRequests().filter((r) => r.kind === 'PLAN');
    expect(plans).toHaveLength(2);
    expect(plans.every((r) => r.priority === 3 && r.tier === 'fast')).toBe(true);
    expect(plans[0]!.expiresTick).toBe(dayEndTick(144));

    const mine = plans.find((r) => r.subjects[0] === a)!;
    applyAll(sim, [mine], () => planOutput('GATHER_WOOD'));
    expect(human(sim, a).planSteps[0]?.action).toBe('GATHER_WOOD');
    sim.step(36); // through the morning
    expect(human(sim, a).actionCounts.GATHER_WOOD ?? 0).toBeGreaterThan(0);
  });

  it('stretches the ACTIVE plan cadence by the pacing multiplier', () => {
    const run = (runtime: { createdPerMin: number; projectedUsdPerHour: number; pacingUsdPerHour: number }) => {
      const sim = makeSim();
      spawn(sim, 'Ash', 'F');
      sim.setMindRuntime({ maxFocal: 0, maxActive: 3, ...runtime });
      let plans = 0;
      for (let day = 0; day < 8; day++) {
        sim.step(144);
        const drained = sim.drainMindRequests().filter((r) => r.kind === 'PLAN');
        plans += drained.length;
        applyAll(sim, drained, () => planOutput());
      }
      return plans;
    };
    // m = 2 by request rate (createdPerMin twice maxRpm): ACTIVE base 2 days → 4
    expect(run({ createdPerMin: 120, projectedUsdPerHour: 0, pacingUsdPerHour: 0 })).toBe(2);
    // m = 2 by projected spend
    expect(run({ createdPerMin: 0, projectedUsdPerHour: 2, pacingUsdPerHour: 1 })).toBe(2);
    // both at half → m = 1 → every 2 days → 4 in 8 days
    expect(run({ createdPerMin: 30, projectedUsdPerHour: 0.5, pacingUsdPerHour: 1 })).toBe(4);
  });

  it('expires a PLAN at the end of its game day and drops the late result', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    sim.setMindRuntime({ maxFocal: 6 });
    sim.step(144);
    const plan = sim.drainMindRequests().find((r) => r.kind === 'PLAN')!;
    sim.step(dayEndTick(144) - sim.tick + 1);
    const expired = sim.expireMindRequests();
    expect(expired.map((r) => r.id)).toContain(plan.id);
    const events = sim.applyMindResult({
      requestId: plan.id,
      worldId: plan.worldId,
      kind: 'PLAN',
      ok: true,
      source: 'template',
      output: planOutput(),
      memoriesWritten: [],
    });
    expect(events).toEqual([]);
    expect(human(sim, a).planSteps).toEqual([]);
  });
});

describe('P3.5 triggers: conversation', () => {
  it('turns a followed conversation into CONVERSE_TURN and a scene otherwise', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    spawn(sim, 'Cedar', 'M', 1);
    sim.setMindRuntime({ maxFocal: 6 });
    sim.setFocus(a, null, []);
    sim.step(6);
    const turn = sim.drainMindRequests().filter((r) => r.kind === 'CONVERSE_TURN');
    expect(turn).toHaveLength(1);
    expect(turn[0]!.subjects).toEqual([a]);
    expect(turn[0]!.payload.otherNames).toEqual(['Cedar']);

    const sim2 = makeSim();
    spawn(sim2, 'Ash', 'F');
    spawn(sim2, 'Cedar', 'M', 1);
    sim2.setMindRuntime({ maxFocal: 6 });
    sim2.step(6);
    const scene = sim2.drainMindRequests().filter((r) => r.kind === 'CONVERSE_SCENE');
    expect(scene).toHaveLength(1);
    expect(scene[0]!.persons.map((p) => p.name)).toEqual(['Ash', 'Cedar']);
  });

  it('applies scene lines as ordered speech and clamps relationship deltas', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    const b = spawn(sim, 'Cedar', 'M', 1);
    sim.setMindRuntime({ maxFocal: 6 });
    sim.step(6);
    const scene = sim.drainMindRequests().find((r) => r.kind === 'CONVERSE_SCENE')!;
    const before = getRegard(sim.state, a, b).affinity;
    const back = getRegard(sim.state, b, a).affinity;
    const events = sim.applyMindResult({
      requestId: scene.id,
      worldId: scene.worldId,
      kind: 'CONVERSE_SCENE',
      ok: true,
      source: 'llm',
      output: {
        lines: [
          { speaker: 'Ash', text: 'The reeds are wet.', gesture: null, mentionsCreator: false, stance: 0 },
          { speaker: 'Cedar', text: 'We wait.', gesture: 'shrugs', mentionsCreator: false, stance: 0 },
        ],
        coined: [],
        outcomes: [
          {
            name: 'Ash',
            memory: { text: 'Talked with Cedar about the reeds.', importance: 2 },
            relationshipChanges: [{ name: 'Cedar', affinity: 20, trust: 5, respect: 0 }],
            taught: null,
            storyTold: false,
            tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: ['joy'] },
          },
          {
            name: 'Cedar',
            memory: { text: 'Talked with Ash about the reeds.', importance: 2 },
            relationshipChanges: [{ name: 'Ash', affinity: -20, trust: 0, respect: 0 }],
            taught: null,
            storyTold: false,
            tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] },
          },
        ],
      },
      memoriesWritten: [],
    });
    const speech = eventsOfType(events, 'speech');
    expect(speech).toHaveLength(2);
    expect((speech[0] as { english: string }).english).toBe('The reeds are wet.');
    expect((speech[1] as { english: string }).english).toBe('We wait.');
    expect(getRegard(sim.state, a, b).affinity).toBe(before + 15);
    // r7 C-LIKING: a change is at most 15, and dislike is possible (up to 2.1.1 it ended at 0)
    expect(getRegard(sim.state, b, a).affinity).toBe(back - 15);
    expect(eventsOfType(events, 'memory.write')).toHaveLength(2);
  });
});

describe('P3.5 triggers: salience', () => {
  it('gives kin death salience 9 to every tier and promotes BACKGROUND for the request', () => {
    const sim = makeSim();
    const parent = spawn(sim, 'Ash', 'F');
    const child = spawn(sim, 'Cedar', 'M', 1);
    human(sim, child).parents = [parent, null];
    sim.setMindRuntime({ maxFocal: 0, maxActive: 0 });
    sim.step(6);
    expect(human(sim, child).lod).toBe('BACKGROUND');
    kill(sim.state, human(sim, parent), 'illness');
    sim.step(1);
    const react = sim.drainMindRequests().filter((r) => r.kind === 'REACT');
    expect(react).toHaveLength(1);
    expect(react[0]!.subjects).toEqual([child]);
    expect(react[0]!.priority).toBe(1);
    expect(String(react[0]!.payload.eventText)).toContain('Ash is gone');
  });

  it('writes a template memory for a stranger death but no REACT below FOCAL', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    spawn(sim, 'Cedar', 'M', 4);
    sim.setMindRuntime({ maxFocal: 0, maxActive: 0 });
    sim.step(6);
    kill(sim.state, human(sim, a), 'illness');
    const events = sim.step(1);
    expect(sim.drainMindRequests().filter((r) => r.kind === 'REACT')).toHaveLength(0);
    const writes = eventsOfType(events, 'memory.write');
    expect(writes.length).toBeGreaterThan(0);
    expect((writes[0] as { importance: number }).importance).toBe(6);
  });

  it('reacts to a stranger death at FOCAL and ignores another person\'s discovery', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    const b = spawn(sim, 'Cedar', 'M', 1);
    sim.setMindRuntime({ maxFocal: 6 });
    sim.step(6);
    expect(human(sim, b).lod).toBe('FOCAL');
    kill(sim.state, human(sim, a), 'illness');
    sim.step(1);
    const react = sim.drainMindRequests().filter((r) => r.kind === 'REACT');
    expect(react).toHaveLength(1);
    expect(react[0]!.subjects).toEqual([b]);

    const sim2 = makeSim(2);
    const c = spawn(sim2, 'Ash', 'F');
    const d = spawn(sim2, 'Cedar', 'M', 1);
    sim2.setMindRuntime({ maxFocal: 6 });
    sim2.step(6);
    emit(sim2.state, 'human.discovered', { humanId: c, discovery: 'FIRE' });
    const events = sim2.step(1);
    // the discoverer reacts (own discovery is 6); the observer only remembers (3)
    const reacts = sim2.drainMindRequests().filter((r) => r.kind === 'REACT');
    expect(reacts.map((r) => r.subjects[0])).toEqual([c]);
    const writes = eventsOfType(events, 'memory.write').filter((e) => (e as { humanId: number }).humanId === d);
    expect(writes).toHaveLength(1);
    expect((writes[0] as { importance: number }).importance).toBe(3);
  });
});

describe('P3.5 LOD and hysteresis', () => {
  it('makes the followed person FOCAL within a game hour among thirty', () => {
    const sim = makeSim();
    for (let i = 0; i < 30; i++) {
      const name = String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26));
      spawn(sim, name, i % 2 === 0 ? 'F' : 'M', i % 5, Math.floor(i / 5));
    }
    sim.setMindRuntime({ maxFocal: 6, maxActive: 10 });
    sim.setFocus(17, null, []);
    sim.step(6);
    expect(human(sim, 17).lod).toBe('FOCAL');
    expect(sim.state.humans.filter((h) => h.lod === 'FOCAL')).toHaveLength(6);
    expect(sim.state.humans.filter((h) => h.lod === 'ACTIVE')).toHaveLength(10);
  });

  it('keeps a FOCAL person unless outranked by at least 15', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    const b = spawn(sim, 'Cedar', 'M', 1);
    sim.setMindRuntime({ maxFocal: 1, maxActive: 1 });
    sim.setFocus(a, null, []);
    sim.step(6);
    expect(human(sim, a).lod).toBe('FOCAL');

    sim.setFocus(null, null, []);
    sim.state.lastBigSalienceTick[a] = sim.tick; // A scores 30 + 5
    human(sim, b).roles = ['chief']; // B scores 40 + 5: ahead by 10, not enough
    sim.step(6);
    expect(human(sim, a).lod).toBe('FOCAL');
    expect(human(sim, b).lod).toBe('ACTIVE');

    human(sim, b).roles = ['chief', 'messenger']; // B scores 110 + 5: ahead by 80
    sim.step(6);
    expect(human(sim, b).lod).toBe('FOCAL');
    expect(human(sim, a).lod).toBe('ACTIVE');
  });
});

describe('P3.5 replay inputs and determinism', () => {
  it('is deterministic across identical runs', () => {
    const run = () => {
      const sim = makeSim();
      spawn(sim, 'Ash', 'F');
      spawn(sim, 'Cedar', 'M', 1);
      sim.step(3 * 144);
      return Buffer.from(sim.snapshot()).toString('base64');
    };
    expect(run()).toBe(run());
  });

  it('records a Creator message as a REPLY job for every recipient', () => {
    const sim = makeSim();
    const a = spawn(sim, 'Ash', 'F');
    const b = spawn(sim, 'Cedar', 'M', 1);
    const events = sim.deliverCreatorMessage({
      threadId: 1,
      messageId: 1,
      toIds: [a, b],
      text: 'Do not take from the river at night.',
      kind: 'speech',
      factId: null,
    });
    expect(eventsOfType(events, 'creator.message')).toHaveLength(1);
    const replies = sim.drainMindRequests().filter((r) => r.kind === 'REPLY');
    expect(replies).toHaveLength(2);
    expect(replies.every((r) => r.priority === 0 && r.tier === 'smart')).toBe(true);
    expect(replies[0]!.payload.otherNames).toEqual(['Cedar']);
  });
});
