import { kill } from '../humans/life.js';
import { expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY } from '@qh/contracts';
import { Sim } from '../index.js';
import type { Human } from '../humans/model.js';
import { addItemForce } from '../humans/items.js';
import { livingCount } from '../core/humansIndex.js';
import { recordHistoricalEvent } from '../history/records.js';
import { grant } from '../tech/discoveries.js';
import { territoryDaily } from '../society/territory.js';

const NAMES = ['Ash', 'Elm', 'Iris', 'Oak', 'Cedar', 'Rowan'];

function village(count: number, size: 'S' | 'M' = 'S'): { sim: Sim; people: Human[] } {
  const sim = Sim.create({ worldId: 'w_recheck', config: { ...DEFAULT_WORLD_CONFIG, size, seed: 3 } });
  const [x, y] = sim.state.map!.meadow;
  for (let i = 0; i < count; i++)
    sim.createHuman({ name: NAMES[i]!, sex: i % 2 ? 'M' : 'F', x, y, surprise: true, ageYears: 24 + (i % 9) });
  return { sim, people: sim.state.humans };
}

it('one carver at a time looks for a people that has no god yet', () => {
  const { sim, people } = village(6);
  for (const h of people) {
    h.knowledge = ['CARVING'];
    addItemForce(sim.state, h, 'stone_knife', 1);
    addItemForce(sim.state, h, 'stone', 4);
    Object.assign(h.traits, { diligence: 1, curiosity: 0, sociability: 0 });
  }
  let most = 0;
  for (let i = 0; i < 2 * 144; i++) {
    for (const h of people) Object.assign(h.needs, { satiety: 95, hydration: 95, energy: 95, warmth: 95, social: 95, health: 100 });
    sim.step(1);
    most = Math.max(most, people.filter((h) => h.action?.kind === 'CARVE').length);
  }
  expect(most).toBe(1);
  expect(sim.state.artifacts.filter((a) => a.kind === 'idol')).toHaveLength(1);
});

it('History calls somebody the first of their people only when nobody among them knew it', () => {
  const { sim, people } = village(4);
  const [a, b, c, d] = people as [Human, Human, Human, Human];
  a.knowledge = ['FARMING']; // a world saved before History kept discoveries
  grant(sim.state, b, 'FARMING');
  grant(sim.state, c, 'WEAVING');
  grant(sim.state, d, 'WEAVING'); // two on the same day: the first of them counts
  sim.step(1);
  const said = (sim.state.history ?? []).filter((e) => e.type === 'human.discovered').map((e) => e.summary);
  expect(said.filter((s) => s.includes('farming'))).toEqual([]);
  expect(said.filter((s) => s.includes('weaving'))).toEqual([`${c.name} was the first of their people to learn weaving.`]);
});

it('a day away from home gives up no land, and only a treaty stays in History for ever', () => {
  const { sim, people } = village(2);
  const [a, b] = people as [Human, Human];
  const base = sim.state.people[0]!;
  sim.state.people.push({ ...base, id: 2, name: 'the Hill folk', parentId: base.id });
  b.peopleId = 2;
  const day = sim.state.tick;
  for (const [id, h, dx] of [[1, a, 0], [2, b, 3]] as const) {
    h.homeX = a.x + dx;
    h.homeY = a.y;
    sim.state.settlements.push({ id, peopleId: h.peopleId, name: `Village ${id}`, x: a.x + dx, y: a.y, foundedTick: day, lastDwellingTick: day });
  }
  const spot = b.x;
  let disputes = 0, resolved = 0;
  for (let i = 0; i < 40; i++) {
    b.x = i % 2 ? spot + 40 : spot; // every other day on a long walk
    disputes += territoryDaily(sim.state);
    resolved += sim.state.eventBuffer.splice(0).filter((e) => e.type === 'territory.resolved').length;
    sim.state.tick += TICKS_PER_DAY;
  }
  expect([disputes, resolved]).toEqual([1, 0]);

  sim.state.history = [];
  recordHistoricalEvent(sim.state, { type: 'territory.resolved', cause: 'treaty', summary: 'A land dispute ended by treaty.' });
  recordHistoricalEvent(sim.state, { type: 'territory.resolved', cause: 'abandoned', summary: 'A land dispute ended by abandoned.' });
  for (let i = 0; i < 1500; i++) recordHistoricalEvent(sim.state, { type: 'human.taught', summary: `Lesson ${i}.` });
  expect(sim.state.history.filter((e) => e.type === 'territory.resolved').map((e) => e.cause)).toEqual(['treaty']);
});

it('a village is big because of the living, not because of its dead', () => {
  const { sim, people } = village(5);
  for (let i = 0; i < 200; i++) people.push({ ...people[0]!, id: 1000 + i, alive: false });
  expect(livingCount(sim.state)).toBe(5);
  kill(sim.state, people[0]!, 'illness');
  expect(livingCount(sim.state)).toBe(4);
});
