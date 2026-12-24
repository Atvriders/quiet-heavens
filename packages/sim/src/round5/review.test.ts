import { mindTick } from '../mind/triggers.js';
import { salienceFor } from '../mind/salience.js';
import { kill } from '../humans/life.js';
import { expect, it } from 'vitest';
import { DEFAULT_WORLD_CONFIG, TICKS_PER_DAY } from '@qh/contracts';
import { Sim } from '../index.js';
import { createStructure } from '../build/basic.js';
import { HABITS } from '../humans/habits.js';
import { canStart, completeAction } from '../humans/actions.js';

function village() {
  const sim = Sim.create({ worldId: 'w_review', config: { ...DEFAULT_WORLD_CONFIG, size: 'S', seed: 3 } });
  const [x, y] = sim.state.map!.meadow;
  for (const name of ['Ash', 'Elm'])
    sim.createHuman({ name, sex: name === 'Ash' ? 'F' : 'M', x, y, surprise: true, ageYears: 24 });
  return sim;
}

it('loads a world without v1.0 persecution or exodus arrays and keeps stepping', () => {
  const bytes = village().snapshot();
  const old = JSON.parse(new TextDecoder().decode(bytes));
  delete old.state.persecutions;
  delete old.state.exoduses;
  const sim = Sim.restore(new TextEncoder().encode(JSON.stringify(old)));
  expect(sim.state.persecutions).toEqual([]);
  expect(sim.state.exoduses).toEqual([]);
  const before = sim.tick;
  sim.step(10 * TICKS_PER_DAY);
  expect(sim.tick).toBe(before + 10 * TICKS_PER_DAY);
});

it('leaves the last pair even when the hunt was already underway', () => {
  const { state } = village();
  const h = state.humans[0]!;
  h.knowledge = ['STONE_TOOLS'];
  const herd = {
    id: 11,
    kind: 'deer' as const,
    x: h.x + 0.5,
    y: h.y + 0.5,
    size: 2,
    state: 'graze' as const,
    lastKillTick: null,
    lastDrinkTick: null,
  };
  state.herds = [herd];
  expect(canStart(state, h, 'HUNT', null)).toBe(false);
  state.rng.humans![0] = 3;
  completeAction(state, h, 'HUNT', null, herd.id);
  expect(herd.size).toBe(2);
});

it('upkeep takes the nearest free building, and avoids work outside the village', () => {
  const { state } = village();
  const a = state.humans[0]!,
    b = state.humans[1]!;
  const huts = [35, 4, 1].map((dx) => {
    const hut = createStructure(state, 'hut', a.x + dx, a.y, null);
    hut.condition = 20;
    hut.builtTick = 0;
    return hut;
  });
  const upkeep = HABITS.find((h) => h.id === 'upkeep')!;
  const choice = upkeep.act(state, a)!;
  expect(choice.target).toEqual({ kind: 'structure', id: huts[2]!.id });
  a.action = { ...choice, durationTicks: 2, startedTick: state.tick };
  expect(upkeep.act(state, b)?.target).toEqual({ kind: 'structure', id: huts[1]!.id });
  huts[1]!.condition = 100;
  expect(upkeep.act(state, b)).toBeNull();
});

it('tends the reserved field even when another field is closer', () => {
  const { state } = village();
  const h = state.humans[0]!;
  const fields = [0, 1].map((dx) => {
    const s = createStructure(state, 'field', h.x + dx, h.y, null);
    s.builtTick = 0;
    s.data.plantedDay = 0;
    return s;
  });
  completeAction(state, h, 'TEND', { kind: 'structure', id: fields[1]!.id });
  expect(fields.map((s) => s.data.tended ?? 0)).toEqual([0, 1]);
});

it('releases duplicate reservations in old saves on the first tick, without changing the snapshot', () => {
  const sim = village();
  const [x, y] = sim.state.map!.meadow;
  const field = createStructure(sim.state, 'field', x, y, null);
  field.builtTick = 0;
  for (const h of sim.state.humans)
    h.action = { kind: 'PLANT', target: { kind: 'structure', id: field.id }, durationTicks: 20, startedTick: 0 };
  const bytes = sim.snapshot();
  const resumed = Sim.restore(bytes);
  expect(resumed.snapshot()).toEqual(bytes);
  resumed.step(1);
  expect(resumed.state.humans.filter((h) => h.action?.kind === 'PLANT')).toHaveLength(1);
});

it('reports those present in the village and only buries new deaths after a skip', () => {
  const sim = Sim.create({ worldId: 'w_skip', config: { ...DEFAULT_WORLD_CONFIG, size: 'M', seed: 1 } });
  const [x, y] = sim.state.map!.meadow;
  for (const [i, name] of ['Ash', 'Elk', 'Iris', 'Oak', 'Cedar', 'Rowan', 'Elm'].entries())
    sim.createHuman({ name, sex: i % 2 ? 'M' : 'F', ageYears: 18 + i, x, y, surprise: true });
  kill(sim.state, sim.state.humans.at(-1)!, 'illness');
  const result = sim.runEra(500);
  const alive = sim.state.humans.filter((h) => h.alive);
  expect(sim.state.eraModel!.aggregates.reduce((n, a) => n + a.pop, 0)).toBeGreaterThan(300);
  expect(alive.length).toBe(300);
  expect.soft(result.events.find((e) => e.type === 'era.finished')).toMatchObject({ population: alive.length });
  const end = sim.state.history!.find((e) => e.type === 'era.finished')!;
  expect.soft(end.summary).toContain('300 people');
  expect.soft(end.consequences.join(' ')).toContain('300 people');
  const worker = alive[0]!;
  for (const old of sim.state.humans.filter((h) => !h.alive)) {
    expect(old.laidToRest).toBe(true);
    worker.x = old.x;
    worker.y = old.y;
    completeAction(sim.state, worker, 'BURY', null);
  }
  expect(sim.state.structures.filter((s) => s.kind === 'grave')).toHaveLength(0);
  const recent = alive[1]!;
  recent.x = worker.x;
  recent.y = worker.y;
  kill(sim.state, recent, 'illness');
  completeAction(sim.state, worker, 'BURY', null);
  expect(sim.state.structures.filter((s) => s.kind === 'grave').map((s) => s.data.bodyId)).toEqual([recent.id]);
});

it('describes discoveries in plain words both in reactions and stored memories', () => {
  const sim = village();
  const h = sim.state.humans[0]!;
  const event = { type: 'human.discovered', tick: 0, seq: 1, humanId: h.id, discovery: 'STONE_TOOLS', first: true } as const;
  expect.soft(salienceFor(sim.state, h, event)?.text).toContain('stone tools');
  sim.state.eventBuffer = [event];
  mindTick(sim.state);
  const observations = sim.state.eventBuffer.filter((e) => e.type === 'memory.write').map((e) => e.text);
  const reactions = sim.drainMindRequests().filter((r) => r.kind === 'REACT').map((r) => r.payload.eventText);
  const all = [...observations, ...reactions].join(' ');
  expect(all).toContain('stone tools');
  expect(all).not.toContain('STONE_TOOLS');
});
