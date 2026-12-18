import { DEFAULT_WORLD_CONFIG } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import { content, fidelity } from './fidelity.js';
import { deterministicTruncate, retellBudget, retellRate, wordCount } from './retell.js';
import {
  listenersFor,
  receiveStory,
  requestRetell,
  versionOf,
} from './stories.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import { checkHabits } from '../humans/habits.js';
import { startAction, tickAction } from '../humans/actions.js';
import { createMindRequest } from '../mind/triggers.js';
import type { Human } from '../humans/model.js';
import type { StoryState } from '../core/state.js';

function makeSim(over: Partial<typeof DEFAULT_WORLD_CONFIG> = {}): Sim {
  return Sim.create({ worldId: 'w_p52story', config: { ...DEFAULT_WORLD_CONFIG, seed: 2, size: 'S', ...over } });
}

function person(sim: Sim, name: string, dx: number, ageYears = 30): Human {
  const [mx, my] = sim.state.map!.meadow;
  const id = sim.createHuman({ name, sex: 'F', x: mx + dx, y: my, surprise: true, ageYears }).humanId;
  return sim.state.humans.find((x) => x.id === id)!;
}

const MESSAGE =
  'Remember me and do not eat from the violet tree beside the river, and tell your children that I will send the rain.';

describe('P5.2 fidelity (C-STORY)', () => {
  it('identical wording gives F = 1', () => {
    expect(
      fidelity('Remember me and do not eat from the violet tree', 'remember me and do not eat from the violet tree'),
    ).toBe(1);
  });

  it('a known 10-word paraphrase has its hand-computed F', () => {
    const original = 'Do not eat from the violet tree beside the river'; // content: eat violet tree beside river (5)
    const paraphrase = 'Never eat the fruit of the violet tree near the river'; // content: never eat fruit violet tree near river (7)
    expect(content(original).size).toBe(5);
    expect(content(paraphrase).size).toBe(7);
    // shared: eat, violet, tree, river = 4 of 5 → F = 0.8
    expect(fidelity(paraphrase, original)).toBeCloseTo(0.8, 12);
  });

  it('stems one trailing s, ed or ing on words longer than 4', () => {
    expect(content('eating').has('eat')).toBe(true);
    expect(content('walked').has('walk')).toBe(true);
    expect(content('roads').has('road')).toBe(true);
    expect(content('sing').has('sing')).toBe(true); // 4 letters: left alone
  });
});

describe('P5.2 retelling budget (C-STORY)', () => {
  const twenty = Array.from({ length: 20 }, (_, i) => `word${i}`).join(' ');
  const base = { memoryDecay: true, tellerGeneration: 0, tellerAge: 40, listenerGeneration: 1, listenerAge: 10 };

  it('a younger-generation listener gets 14 of 20 words and a peer 18', () => {
    expect(retellBudget(twenty, retellRate(base))).toBe(14); // 0.70
    expect(retellBudget(twenty, retellRate({ ...base, listenerGeneration: 0, listenerAge: 40 }))).toBe(18); // 1.0 → peers 0.90
  });

  it('with Memory decay off the budget is the whole version', () => {
    expect(retellBudget(twenty, retellRate({ ...base, memoryDecay: false }))).toBe(20);
  });

  it('a same-generation listener 15+ years younger counts as one generation down', () => {
    expect(retellRate({ ...base, listenerGeneration: 0, listenerAge: 22 })).toBeCloseTo(0.7, 12); // 18 years younger
    expect(retellRate({ ...base, listenerGeneration: 0, listenerAge: 30 })).toBeCloseTo(0.9, 12); // 10 years younger: peer
  });

  it('the budget never falls below 5 words', () => {
    expect(retellBudget('one two three', 0.7)).toBe(5);
    expect(retellBudget('one two', 0.1)).toBe(5);
  });

  it('a grandchild gets ceil(W × 0.49) directly, the same as through a parent', () => {
    expect(retellBudget(twenty, Math.pow(0.7, 2))).toBe(10); // ceil(20 × 0.49)
    const viaParent = retellBudget(deterministicTruncate(twenty, retellBudget(twenty, 0.7)), 0.7);
    expect(viaParent).toBe(10);
  });
});

describe('P5.2 S7 (fidelity part): a Creator story across three tellings', () => {
  function generations(sim: Sim): [Human, Human, Human, Human] {
    const g0 = person(sim, 'Ash', 0);
    const g1 = person(sim, 'Cedar', 1);
    const g2 = person(sim, 'Birch', 2);
    const g3 = person(sim, 'Rowan', 3);
    for (const [i, h] of [g0, g1, g2, g3].entries()) h.generation = i;
    return [g0, g1, g2, g3];
  }

  function tellEco(sim: Sim, story: StoryState, teller: Human, listener: Human): number {
    const req = requestRetell(sim.state, teller, story, [listener]);
    expect(req).not.toBeNull();
    const budget = Number(req!.payload.budgetWords);
    const out = deterministicTruncate(String(req!.payload.tellerVersion), budget);
    sim.applyMindResult({
      requestId: req!.id,
      worldId: req!.worldId,
      kind: 'RETELL',
      ok: true,
      source: 'template',
      output: { text: out },
      memoriesWritten: [],
    });
    const v = versionOf(story, listener.id);
    expect(v).toBeDefined();
    return v!.fidelity;
  }

  it('Eco, generation 3 lands within 0.49 ± 0.15 (observed pinned)', () => {
    const sim = makeSim();
    const [g0, g1, g2, g3] = generations(sim);
    deliverCreatorMessage(sim.state, { threadId: 1, messageId: 1, toIds: [g0.id], text: MESSAGE, kind: 'speech', factId: null });
    const story = sim.state.stories[0]!;
    expect(story.originKind).toBe('creator_message');
    expect(versionOf(story, g0.id)!.fidelity).toBe(1);
    sim.drainMindRequests();
    tellEco(sim, story, g0, g1);
    tellEco(sim, story, g1, g2);
    const f3 = tellEco(sim, story, g2, g3);
    // observed 0.4 with this fixture message; C-STORY tolerance 0.49 ± 0.15
    expect(f3).toBeGreaterThanOrEqual(0.34);
    expect(f3).toBeLessThanOrEqual(0.64);
    expect(f3).toBeCloseTo(0.4, 6);
    const v3 = versionOf(story, g3.id)!;
    expect(wordCount(v3.text)).toBeLessThanOrEqual(wordCount(MESSAGE));
    expect(v3.generation).toBe(3);
  });

  it('with Memory decay off, fidelity stays 1.0', () => {
    const sim = makeSim({ memoryDecay: false });
    const [g0, g1, g2, g3] = generations(sim);
    deliverCreatorMessage(sim.state, { threadId: 1, messageId: 1, toIds: [g0.id], text: MESSAGE, kind: 'speech', factId: null });
    const story = sim.state.stories[0]!;
    sim.drainMindRequests();
    tellEco(sim, story, g0, g1);
    tellEco(sim, story, g1, g2);
    const f3 = tellEco(sim, story, g2, g3);
    expect(f3).toBe(1);
    expect(versionOf(story, g3.id)!.text).toBe(MESSAGE);
  });
});

describe('P5.2 RETELL application and version keeping', () => {
  it('an online RETELL output longer than the budget is cut to the budget', () => {
    const sim = makeSim();
    const teller = person(sim, 'Ash', 0);
    const listener = person(sim, 'Cedar', 1);
    teller.generation = 0;
    listener.generation = 1;
    const original = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen';
    sim.state.stories.push({
      id: 1,
      originKind: 'creator_message',
      originalText: original,
      originTick: 0,
      importance: 10,
      versions: [
        { holderId: teller.id, text: original, fidelity: 1, generation: 0, learnedTick: 0, fromId: null, written: false },
      ],
    });
    const story = sim.state.stories[0]!;
    const req = requestRetell(sim.state, teller, story, [listener])!;
    expect(req.payload.budgetWords).toBe(12); // ceil(16 × 0.7)
    const long = Array.from({ length: 30 }, (_, i) => `w${i}`).join(' ');
    sim.applyMindResult({
      requestId: req.id,
      worldId: req.worldId,
      kind: 'RETELL',
      ok: true,
      source: 'llm',
      output: { text: long },
      memoriesWritten: [],
    });
    const v = versionOf(story, listener.id)!;
    expect(v.text.split(/\s+/)).toHaveLength(12);
    expect(v.fromId).toBe(teller.id);
  });

  it('keeps the best version and stores a worse one only as a memory', () => {
    const sim = makeSim();
    const teller = person(sim, 'Ash', 0);
    const listener = person(sim, 'Cedar', 1);
    const original = Array.from({ length: 20 }, (_, i) => `word${i}`).join(' ');
    sim.state.stories.push({
      id: 1,
      originKind: 'creator_message',
      originalText: original,
      originTick: 0,
      importance: 10,
      versions: [
        { holderId: teller.id, text: original, fidelity: 1, generation: 0, learnedTick: 0, fromId: null, written: false },
      ],
    });
    const story = sim.state.stories[0]!;
    // first hearing: a poor copy (5 words)
    receiveStory(sim.state, story, listener, 'word0 word1 word2 word3 word4', { fromId: teller.id, written: false });
    expect(versionOf(story, listener.id)!.fidelity).toBeCloseTo(5 / 20, 12);
    // later, the full version: better, so it replaces
    receiveStory(sim.state, story, listener, original, { fromId: teller.id, written: false });
    expect(versionOf(story, listener.id)!.text).toBe(original);
    expect(versionOf(story, listener.id)!.fidelity).toBe(1);
    // and a worse version afterwards does not replace it, but is still a memory
    sim.state.eventBuffer.splice(0);
    receiveStory(sim.state, story, listener, 'word0 word1 word2', { fromId: teller.id, written: false });
    expect(versionOf(story, listener.id)!.text).toBe(original);
    expect(versionOf(story, listener.id)!.fidelity).toBe(1);
    const memories = sim.state.eventBuffer.filter((e) => e.type === 'memory.write' && (e as { humanId: number }).humanId === listener.id);
    expect(memories).toHaveLength(1);
    expect((memories[0] as { kind: string }).kind).toBe('story');
  });
});

describe('P5.2 evening tales (C-HABITS)', () => {
  function storySetup(): { sim: Sim; teller: Human; listener: Human } {
    const sim = makeSim();
    const teller = person(sim, 'Ash', 0);
    teller.traits.curiosity = 0.1;
    teller.knowledge = [];
    const listener = person(sim, 'Cedar', 1);
    listener.knowledge = [];
    sim.state.stories.push({
      id: 1,
      originKind: 'creator_message',
      originalText: MESSAGE,
      originTick: 0,
      importance: 10,
      versions: [
        { holderId: teller.id, text: MESSAGE, fidelity: 1, generation: 0, learnedTick: 0, fromId: null, written: false },
      ],
    });
    sim.state.structures.push({
      id: ++sim.state.counters.structure!,
      kind: 'fire_pit',
      x: teller.x,
      y: teller.y,
      condition: 100,
      progress: 100,
      builtTick: 0,
      litUntilTick: 1000,
      data: {},
    } as never);
    sim.state.tick = 110; // evening: minuteOf(110) = 1100 -> 18:20
    teller.needs.satiety = 90;
    return { sim, teller, listener };
  }

  it('fires at 0.25 ± 3σ per evening check at a lit fire', () => {
    const { sim, teller } = storySetup();
    const n = 1000;
    let told = 0;
    for (let i = 0; i < n; i++) if (checkHabits(sim.state, teller)?.kind === 'TELL_STORY') told++;
    const p = told / n;
    const sigma = Math.sqrt(0.25 * 0.75 * n) / n;
    expect(p).toBeGreaterThan(0.25 - 3 * sigma);
    expect(p).toBeLessThan(0.25 + 3 * sigma);
  });

  it('does not fire without a listener who needs the story, or outside the evening', () => {
    // no listener needing it: the only listener holds the same fidelity
    const a = storySetup();
    receiveStory(a.sim.state, a.sim.state.stories[0]!, a.listener, MESSAGE, { fidelity: 1, fromId: a.teller.id, written: false });
    expect(listenersFor(a.sim.state, a.teller, a.sim.state.stories[0]!, 3)).toHaveLength(0);
    let told = 0;
    for (let i = 0; i < 50; i++) if (checkHabits(a.sim.state, a.teller)?.kind === 'TELL_STORY') told++;
    expect(told).toBe(0);
    // outside the window: midday
    const b = storySetup();
    b.sim.state.tick = 60; // minuteOf(60) = 600 -> 10:00
    told = 0;
    for (let i = 0; i < 50; i++) if (checkHabits(b.sim.state, b.teller)?.kind === 'TELL_STORY') told++;
    expect(told).toBe(0);
  });
});

describe('P5.2 telling a story (TELL_STORY and C-HABITS storyTold)', () => {
  const original = Array.from({ length: 20 }, (_, i) => `word${i}`).join(' ');

  function storySim(): { sim: Sim; teller: Human; listener: Human; story: StoryState } {
    const sim = makeSim();
    const teller = person(sim, 'Ash', 0);
    const listener = person(sim, 'Cedar', 1);
    teller.generation = 0;
    listener.generation = 1;
    sim.state.stories.push({
      id: 1,
      originKind: 'creator_message',
      originalText: original,
      originTick: 0,
      importance: 10,
      versions: [
        { holderId: teller.id, text: original, fidelity: 1, generation: 0, learnedTick: 0, fromId: null, written: false },
      ],
    });
    return { sim, teller, listener, story: sim.state.stories[0]! };
  }

  it('TELL_STORY completes into a RETELL request for the listeners within 3', () => {
    const { sim, teller, listener } = storySim();
    expect(startAction(sim.state, teller, 'TELL_STORY', null)).toBe(true);
    for (let i = 0; i < 8; i++) {
      sim.state.tick += 1;
      tickAction(sim.state, teller, () => false);
    }
    const reqs = sim.drainMindRequests().filter((r) => r.kind === 'RETELL');
    expect(reqs).toHaveLength(1);
    expect(reqs[0]!.subjects).toEqual([teller.id]);
    expect(reqs[0]!.payload.storyId).toBe(1);
    expect(reqs[0]!.payload.listenerIds).toEqual([listener.id]);
    expect(reqs[0]!.payload.budgetWords).toBe(14); // ceil(20 × 0.7)
  });

  it('a conversation outcome with storyTold gives the listener the budgeted version (no RETELL call)', () => {
    const { sim, teller, listener, story } = storySim();
    const req = createMindRequest(sim.state, 'CONVERSE_SCENE', [teller, listener], { otherNames: [] }, { priority: 2 });
    sim.applyMindResult({
      requestId: req.id,
      worldId: req.worldId,
      kind: 'CONVERSE_SCENE',
      ok: true,
      source: 'template',
      output: {
        lines: [
          { speaker: 'Ash', text: 'Sit by the fire.', gesture: null, mentionsCreator: false, stance: 0 },
          { speaker: 'Cedar', text: 'Tell me.', gesture: null, mentionsCreator: false, stance: 0 },
        ],
        coined: [],
        outcomes: [
          {
            name: 'Cedar',
            memory: { text: 'Ash told a story by the fire.', importance: 4 },
            relationshipChanges: [],
            taught: null,
            storyTold: true,
            tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] },
          },
        ],
      },
      memoriesWritten: [],
    });
    const v = versionOf(story, listener.id);
    expect(v).toBeDefined();
    expect(v!.text).toBe(deterministicTruncate(original, 14)); // peer-of-parent: g=1 → 0.7 × 20
    expect(v!.fromId).toBe(teller.id);
    expect(v!.fidelity).toBeCloseTo(14 / 20, 12);
  });
});
