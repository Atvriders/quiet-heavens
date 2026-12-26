import { CONCEPTS, DEFAULT_WORLD_CONFIG, TICKS_PER_YEAR } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../sim.js';
import type { Human } from '../humans/model.js';
import { biomeNameOf } from '../humans/path.js';
import { addItem } from '../humans/items.js';
import { canStart, startAction, tickAction } from '../humans/actions.js';
import { deliverCreatorMessage } from '../creator/deliver.js';
import { receiveStory, versionOf } from '../story/stories.js';
import { tryDiscover, dailyTriggers } from '../tech/discoveries.js';
import { glyphSetFor, GLYPH_COUNT } from './script.js';
import { readInscription, inscriptionNear } from './read.js';
import { bestStoryToWrite } from './inscribe.js';
import { HABITS } from '../humans/habits.js';
import { fidelity } from '../story/fidelity.js';

function makeSim(seed = 2): Sim {
  return Sim.create({ worldId: 'w_p57writing', config: { ...DEFAULT_WORLD_CONFIG, seed, size: 'S' } });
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
  throw new Error('no land');
}

function spawn(sim: Sim, name: string, k: number, ageYears = 30): Human {
  const [x, y] = landNearMeadow(sim, k);
  const id = sim.createHuman({ name, sex: 'F', x, y, surprise: true, ageYears }).humanId;
  const h = sim.state.humans.find((p) => p.id === id)!;
  h.birthTick = sim.state.tick - ageYears * TICKS_PER_YEAR;
  return h;
}

const habitsById = (id: string) => HABITS.find((d) => d.id === id)!;
const idle = () => false;

function work(sim: Sim, h: Human, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    sim.state.tick += 1;
    tickAction(sim.state, h, idle);
  }
}

const MESSAGE = 'Remember me and do not eat from the violet tree beside the river, and tell your children of the rain.';

describe('P5.7 S11: writing and inscriptions', () => {
  it('a COUNTING messenger holding a weighty story invents WRITING; WRITE makes a stele; a WRITING reader reads it written; without WRITING no READ', () => {
    const sim = makeSim();
    const writer = spawn(sim, 'Ash', 0);
    const reader = spawn(sim, 'Cedar', 1);
    const outsider = spawn(sim, 'Birch', 2);
    writer.knowledge.push('COUNTING');
    writer.traits.curiosity = 1;
    sim.state.messengerId = writer.id;
    deliverCreatorMessage(sim.state, { threadId: 1, messageId: 1, toIds: [writer.id], text: MESSAGE, kind: 'speech', factId: null });
    const story = sim.state.stories[0]!;
    expect(story.importance).toBeGreaterThanOrEqual(8);
    sim.drainMindRequests();
    addItem(sim.state, writer, 'stone', 4);
    // without COUNTING the trigger never fires
    const noCount = makeSim();
    const n = spawn(noCount, 'Rowan', 0);
    n.knowledge = [];
    noCount.state.messengerId = n.id;
    deliverCreatorMessage(noCount.state, { threadId: 1, messageId: 1, toIds: [n.id], text: MESSAGE, kind: 'speech', factId: null });
    addItem(noCount.state, n, 'stone', 4);
    for (let i = 0; i < 200; i++) tryDiscover(noCount.state, n, 'idle_office', { idea: 'WRITING' });
    expect(n.knowledge).not.toContain('WRITING');
    // the messenger (holding the story, idle with stone) invents WRITING
    for (let day = 0; day < 400 && !writer.knowledge.includes('WRITING'); day++) {
      dailyTriggers(sim.state, writer, 'spring', false);
    }
    expect(writer.knowledge).toContain('WRITING');
    // WRITE: a stele carrying the writer's version exactly
    sim.state.eventBuffer.splice(0);
    expect(startAction(sim.state, writer, 'WRITE', null)).toBe(true);
    work(sim, writer, 18);
    const made = sim.state.eventBuffer.filter((e) => e.type === 'inscription.made');
    expect(made).toHaveLength(1);
    const stele = sim.state.artifacts.find((a) => a.kind === 'stele')!;
    expect(stele).toBeDefined();
    const writerVersion = versionOf(story, writer.id)!;
    expect(stele.text).toBe(writerVersion.text ?? '');
    expect(made[0]!.text).toBe(writerVersion.text ?? '');
    // a WRITING reader gets a version with written:true and the inscription's fidelity
    reader.knowledge.push('WRITING');
    expect(inscriptionNear(sim.state, reader, 1)).not.toBeNull();
    expect(startAction(sim.state, reader, 'READ', null)).toBe(true);
    work(sim, reader, 1);
    const readVersion = versionOf(story, reader.id)!;
    expect(readVersion.written).toBe(true);
    expect(readVersion.text).toBe(stele.text ?? '');
    expect(readVersion.fidelity).toBeCloseTo(fidelity(stele.text ?? '', story.originalText), 12);
    expect(readVersion.fidelity).toBeCloseTo(writerVersion.fidelity, 12);
    // without WRITING, READ is not possible (distinguishing)
    expect(outsider.knowledge).not.toContain('WRITING');
    expect(canStart(sim.state, outsider, 'READ', null)).toBe(false);
    expect(readInscription(sim.state, outsider, stele)).toBe(false);
    expect(versionOf(story, outsider.id)).toBeUndefined();
  });

  it('an inscription of a degraded version carries that version fidelity, not 1', () => {
    const sim = makeSim();
    const founder = spawn(sim, 'Rowan', 2);
    const writer = spawn(sim, 'Ash', 0);
    const reader = spawn(sim, 'Cedar', 1);
    deliverCreatorMessage(sim.state, { threadId: 1, messageId: 1, toIds: [founder.id], text: MESSAGE, kind: 'speech', factId: null });
    const story = sim.state.stories[0]!;
    sim.drainMindRequests();
    // the writer only ever heard a degraded copy (as if told down the generations)
    const degraded = 'Remember me and do not eat from the violet tree';
    receiveStory(sim.state, story, writer, degraded, { fromId: founder.id, written: false, memory: false });
    const f = versionOf(story, writer.id)!.fidelity;
    expect(f).toBeLessThan(1);
    writer.knowledge.push('WRITING');
    addItem(sim.state, writer, 'stone', 4);
    expect(startAction(sim.state, writer, 'WRITE', null)).toBe(true);
    work(sim, writer, 18);
    const stele = sim.state.artifacts.find((a) => a.kind === 'stele')!;
    expect(stele.text).toBe(degraded);
    reader.knowledge.push('WRITING');
    expect(startAction(sim.state, reader, 'READ', null)).toBe(true);
    work(sim, reader, 1);
    const v = versionOf(story, reader.id)!;
    expect(v.written).toBe(true);
    expect(v.fidelity).toBeCloseTo(f, 12);
  });
});

describe('P5.7 glyphs', () => {
  it('has 118 distinct glyphs, one per concept, deterministic per people', () => {
    const sim = makeSim();
    const a = glyphSetFor(sim.state, 1);
    const b = glyphSetFor(sim.state, 1);
    expect(Object.keys(a)).toHaveLength(GLYPH_COUNT);
    expect(Object.keys(a)).toHaveLength(118);
    expect(new Set(Object.values(a)).size).toBe(118);
    expect(Object.keys(a)).toEqual(CONCEPTS.slice(0, 118));
    expect(a).toEqual(b);
    const other = glyphSetFor(sim.state, 2);
    expect(other).not.toEqual(a);
    expect(new Set(Object.values(other)).size).toBe(118);
    // another world with the same seed reproduces the same script
    const twin = makeSim();
    expect(glyphSetFor(twin.state, 1)).toEqual(a);
  });
});

describe('P5.7 the mind idea', () => {
  it('multiplies the discovery chance: WRITING comes sooner with the idea than without', () => {
    const grantedAfter = (idea: boolean): number => {
      const sim = makeSim(9);
      const h = spawn(sim, 'Ash', 0);
      h.knowledge.push('COUNTING');
      h.traits.curiosity = 0.5; // base p = 0.02 * 1.0 = 0.02; with the idea x5 = 0.1
      for (let i = 1; i <= 2000; i++) {
        if (tryDiscover(sim.state, h, 'idle_office', idea ? { idea: 'WRITING' } : {}) === 'WRITING') return i;
      }
      return -1;
    };
    const withIdea = grantedAfter(true);
    const without = grantedAfter(false);
    expect(withIdea).toBeGreaterThan(0);
    expect(without).toBeGreaterThan(0);
    expect(withIdea).toBeLessThan(without);
  });
});

describe('r6 C-STORY: the same words are not carved twice', () => {
  const written = (story: { id: number }, by: Human, away: number) => ({ id: 900 + away, kind: 'stele', makerId: by.id, x: by.x + away, y: by.y, createdTick: 0, deityId: null, text: MESSAGE, storyId: story.id }) as never;

  it('a story that stands in writing within 12 tiles is no reason to write; one that is further away is', () => {
    const sim = makeSim();
    const [writer, other] = [spawn(sim, 'Ash', 0), spawn(sim, 'Cedar', 1)];
    writer.knowledge.push('WRITING');
    addItem(sim.state, writer, 'stone', 8);
    deliverCreatorMessage(sim.state, { threadId: 1, messageId: 1, toIds: [writer.id, other.id], text: MESSAGE, kind: 'speech', factId: null });
    const story = sim.state.stories[0]!;
    const wants = () => habitsById('scribing').when(sim.state, writer);
    expect(wants()).toBe(true);
    sim.state.artifacts.push(written(story, other, 10));
    expect(wants()).toBe(false);
    sim.state.artifacts = [written(story, other, 20)];
    expect(wants()).toBe(true);
    // their own words count wherever they stand
    sim.state.artifacts = [written(story, writer, 20)];
    expect(wants()).toBe(false);
  });

  it('WRITE takes the weightiest story that is not written yet, and the weightiest of all when every one is', () => {
    const sim = makeSim();
    const writer = spawn(sim, 'Ash', 0);
    writer.knowledge.push('WRITING');
    addItem(sim.state, writer, 'stone', 8);
    for (const [i, text] of [MESSAGE, 'The river gave us fish when the snow lay deep, and nobody of the village was left out.'].entries()) deliverCreatorMessage(sim.state, { threadId: 1, messageId: i + 1, toIds: [writer.id], text, kind: 'speech', factId: null });
    const [first, second] = [...sim.state.stories].sort((a, b) => b.importance - a.importance || a.id - b.id);
    expect(bestStoryToWrite(sim.state, writer)!.id).toBe(first!.id);
    sim.state.artifacts.push(written(first!, writer, 0));
    expect(bestStoryToWrite(sim.state, writer)!.id).toBe(second!.id);
    sim.state.artifacts.push(written(second!, writer, 1));
    expect(bestStoryToWrite(sim.state, writer)!.id).toBe(first!.id);
  });
});
