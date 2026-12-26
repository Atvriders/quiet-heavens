// Round 5: what the simulation gives a talk, and what a talk leaves behind.
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY, TICKS_PER_YEAR, type MindRequest, type SimEvent } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../index.js';
import { factsFor } from '../creator/facts.js';
import type { Human } from '../humans/model.js';
import { relationshipsText } from '../mind/context.js';

function village(...people: Array<[name: string, sex: 'F' | 'M', ageYears?: number]>): { sim: Sim; humans: Human[] } {
  const sim = Sim.create({ worldId: 'w_r5talk', config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed: 1, name: 'talk' } });
  const [x, y] = sim.state.map!.meadow;
  const ids = people.map(([name, sex], i) => sim.createHuman({ name, sex, x: x + (i % 2), y, surprise: true }).humanId);
  const humans = ids.map((id) => sim.state.humans.find((h) => h.id === id)!);
  people.forEach(([, , age], i) => { if (age) humans[i]!.birthTick = sim.state.tick - age * TICKS_PER_YEAR; });
  sim.setMindRuntime({ maxFocal: 6 });
  return { sim, humans };
}
const talksIn = (requests: MindRequest[]): MindRequest[] => requests.filter((r) => r.kind.startsWith('CONVERSE'));
const none = { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] };

describe('R5 talk in the simulation', () => {
  it('in Eco mode the followed person talks with somebody who answers; an AI still gets one turn at a time', () => {
    for (const eco of [true, false]) {
      const { sim, humans } = village(['Ash', 'F'], ['Cedar', 'M']);
      sim.state.mindRuntime.ecoMode = eco;
      sim.setFocus(humans[0]!.id, null, []);
      sim.step(6);
      const talks = talksIn(sim.drainMindRequests());
      expect(talks.map((r) => [r.kind, r.priority, r.persons.length])).toEqual([eco ? ['CONVERSE_SCENE', 2, 2] : ['CONVERSE_TURN', 2, 1]]);
    }
  });

  it('a talk knows who the two are to each other, and which small child is whose', () => {
    for (const [age, name] of [[6, 'Fern'], [12, null]] as const) {
      const { sim, humans: [ash, , fern] } = village(['Ash', 'F', 30], ['Cedar', 'M', 31], ['Fern', 'F', age]);
      fern!.parents = [ash!.id, null];
      ash!.children = [fern!.id];
      fern!.x += 9; // out of earshot, or Ash would talk with her
      sim.step(6);
      const [talk] = talksIn(sim.drainMindRequests());
      expect(talk!.persons.map((p) => p.name)).toEqual(['Ash', 'Cedar']);
      expect(talk!.payload.tie).toBe('known');
      expect(talk!.payload.littleOnes, `Fern is ${age}`).toEqual([name, null]);
    }
    const { sim, humans: [ash, fern] } = village(['Ash', 'F', 30], ['Fern', 'F', 6]);
    fern!.parents = [ash!.id, null];
    ash!.children = [fern!.id];
    sim.step(6);
    expect(talksIn(sim.drainMindRequests())[0]!.payload.tie).toBe('child');
  });

  it('a listener notes each line once', () => {
    const { sim, humans: [ash, cedar] } = village(['Ash', 'F'], ['Cedar', 'M']);
    sim.step(6);
    const talk = talksIn(sim.drainMindRequests())[0]!;
    const words = ['The reeds are wet.', 'We wait.', 'The sun is up.', 'It is.', 'Shall we go?', 'We shall.'];
    const lines = words.map((text, i) => ({ speaker: i % 2 ? 'Cedar' : 'Ash', text, gesture: null, mentionsCreator: false, stance: 0 }));
    const outcome = (name: string) => ({ name, memory: { text: `${name} talked.`, importance: 2 }, relationshipChanges: [], taught: null, storyTold: false, tags: none });
    const events = sim.applyMindResult({
      requestId: talk.id, worldId: talk.worldId, kind: 'CONVERSE_SCENE', ok: true, source: 'template', memoriesWritten: [],
      output: { lines, coined: [], outcomes: [outcome('Ash'), outcome('Cedar')] },
    });
    const speech = events.filter((e): e is Extract<SimEvent, { type: 'speech' }> => e.type === 'speech');
    expect(speech.map((e) => e.toIds)).toEqual(words.map((_, i) => [i % 2 ? ash!.id : cedar!.id]));
    expect(cedar!.recentMoments.filter((m) => m.startsWith('Ash said:'))).toEqual(words.filter((_, i) => i % 2 === 0).map((t) => `Ash said: "${t}"`));
  });

  it('calls a child a child and a mother a parent, whatever else they are to each other', () => {
    const { sim, humans: [ash, , fern] } = village(['Ash', 'F', 30], ['Cedar', 'M', 31], ['Fern', 'F', 6]);
    fern!.parents = [ash!.id, null];
    ash!.children = [fern!.id];
    sim.step(TICKS_PER_DAY * 3);
    expect(relationshipsText(sim.state, ash!)).toMatch(/\bFern \(child\b/);
    expect(relationshipsText(sim.state, fern!)).toMatch(/\bAsh \(parent\b/);
    expect(relationshipsText(sim.state, ash!)).not.toMatch(/\bCedar \((?:child|parent|sibling)\b/);
  });

  it('gives the reason of a doubt as the rest of a sentence, and an unheard prayer in its own words', () => {
    const { sim, humans: [ash, cedar] } = village(['Ash', 'F'], ['Cedar', 'M']);
    const doubtOf = (h: Human): string | null | undefined => factsFor(sim.state, h, 'Why do you doubt me?').belief?.doubtReason;
    ash!.belief.doubts = ['The hungry are still hungry.'];
    expect(doubtOf(ash!)).toMatch(/^the hungry are still hungry/);
    ash!.belief.doubts = ['Cedar prayed too, and the well stayed dry.'];
    expect(doubtOf(ash!)).toMatch(/^Cedar prayed too/);
    sim.state.prayers.push({ id: 1, humanId: cedar!.id, tick: sim.state.tick - 60 * TICKS_PER_DAY, text: 'Let it rain on us.', status: 'open', chargedThroughDay: -1 });
    expect(doubtOf(cedar!)).toBe('you never answered when I asked: "Let it rain on us."');
  });
});
