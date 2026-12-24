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
