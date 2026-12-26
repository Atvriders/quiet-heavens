// Round 5: names in the sounds of a people, for whoever has to find one.
import { DEFAULT_WORLD_CONFIG, Rng, TICKS_PER_DAY, fitsAsName, type MindRequest } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Sim } from '../index.js';
import { foundPeople, namePeople, UNNAMED_PEOPLE } from '../groups/peoples.js';
import { makeName, makeWord, phonologyFor } from '../lexicon/phonology.js';

const world = (name: string): Sim => {
  const sim = Sim.create({ worldId: `w_${name}`, config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed: 3, name } });
  const [x, y] = sim.state.map!.meadow;
  for (const [i, who] of ['Ash', 'Cedar', 'Fern', 'Moss', 'Lark', 'Robin', 'Wren', 'Pine', 'Ivy', 'Bay'].entries()) sim.createHuman({ name: who, sex: i % 2 ? 'M' : 'F', x: x + (i % 2), y, surprise: true });
  return sim;
};
const namesAsked = (requests: MindRequest[]): MindRequest[] => requests.filter((r) => r.kind === 'NAME');

describe('R5 names', () => {
  it('nobody is called I, On or The, and other words stay as they were', () => {
    expect(['I', 'on', 'The', 'You', 'No', 'It', 'War'].filter(fitsAsName)).toEqual([]);
    expect(['Ra', 'Zu', 'Moss', 'Taiwai', 'Rain', 'Ash'].filter(fitsAsName)).toHaveLength(6);
    let refused = 0;
    for (let i = 0; i < 4000; i++) {
      const phon = phonologyFor(i % 40, 1);
      const word = makeWord(phon, Rng.fromSeed(i, 'name'));
      const [rng, plain] = [Rng.fromSeed(i, 'name'), Rng.fromSeed(i, 'name')];
      const name = makeName(phon, rng);
      makeWord(phon, plain);
      expect(fitsAsName(name)).toBe(true);
      expect(rng.s, 'a refused name changes nothing that is drawn later').toEqual(plain.s);
      if (fitsAsName(word)) expect(name.toLowerCase()).toBe(word);
      else refused++;
    }
    expect(refused).toBeGreaterThan(100);
  });

  it('whoever names a people, a place, a god or a child is given a question and words of the people', () => {
    const sim = world('asked');
    const { state } = sim;
    const [ash] = state.humans;
    foundPeople(state, { parentId: 1, leaderId: ash!.id, memberIds: [ash!.id], name: UNNAMED_PEOPLE, gloss: 'the ones who left' });
    const [asked] = namesAsked(sim.drainMindRequests());
    expect(asked!.payload.nameQuestion).toMatch(/Name your people/);
    expect(asked!.payload.exampleWords).toHaveLength(3);
    expect(new Set(asked!.payload.exampleWords as string[]).size).toBeGreaterThan(1);
  });

  it('a people takes its first settlement along to its new name, and one without a name is asked again', () => {
    const sim = world('renamed');
    const { state } = sim;
    const [ash] = state.humans;
    // Five of ten: a people of three would join the others the next day.
    const people = foundPeople(state, { parentId: 1, leaderId: ash!.id, memberIds: state.humans.slice(0, 5).map((h) => h.id), name: UNNAMED_PEOPLE, gloss: 'the ones who left' });
    state.settlements.push({ id: 90, peopleId: people.id, name: people.name, x: ash!.x, y: ash!.y, foundedTick: 0, lastDwellingTick: state.tick }, { id: 91, peopleId: people.id, name: 'Tik', x: 0, y: 0, foundedTick: 0, lastDwellingTick: state.tick });
    sim.drainMindRequests();
    state.mindRequests.splice(0); // like a world saved by a version that never asked
    sim.step(11 * TICKS_PER_DAY);
    expect(namesAsked(sim.drainMindRequests()).filter((r) => r.payload.peopleId === people.id)).toHaveLength(1);
    namePeople(state, people.id, 'Taiwai', 'people of the reeds');
    expect(state.settlements.filter((s) => s.peopleId === people.id && s.id >= 90).map((s) => s.name)).toEqual(['Taiwai', 'Tik']);
  });
});
