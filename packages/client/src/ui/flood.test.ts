import { expect, it } from 'vitest';
import { damageLabel, FloodLosses, coming, phaseText, countText, knowledge, warning, safety } from './flood.js';

it('counts days against midnight, including today and tomorrow', () => {
  expect(coming(107, 0)).toBe('The great water comes today.');
  expect(coming(108, 0)).toBe('The great water comes tomorrow.');
  expect(coming(144 * 12, 0)).toBe('The great water comes in 12 days.');
  expect(phaseText('rising', 0, 0)).toBe('Rising · highest today');
  expect(phaseText('high', 144, 0)).toBe('High · falls tomorrow');
  expect(phaseText('falling', 144 * 12, 0)).toBe('Falling · gone in 12 days');
});
it('counts people, including nobody lost', () => {
  expect(knowledge(0, 12)).toBe('Nobody knows.');
  expect(knowledge(1, 1)).toBe('1 of 1 person knows.');
  expect(knowledge(12, 87)).toBe('12 of 87 people know.');
  expect(countText({ aboard: 0, inside: 0, high: 0, home: 0, lost: 0 })).toEqual([['lost', '0 lost']]);
  expect(countText({ aboard: 1, inside: 12, high: 1, home: 12, lost: 1 }).map((r) => r[1])).toEqual([
    '1 aboard',
    '12 inside',
    '1 on high ground',
    '12 at home',
    '1 lost',
  ]);
});
it('gives the source, certainty and response in the person card', () => {
  const v = { fromId: null, by: 'voice', sure: 0.34, choice: null } as const;
  expect(warning(v)).toBe('Knows of the great water from you, doubts it and has not decided.');
  expect(warning({ ...v, by: 'person', fromId: 2, sure: 0.35, choice: 'build_ship' }, 'Birch')).toBe(
    'Knows of the great water from Birch, thinks it may be true and helps to build the ship.',
  );
  expect(warning({ ...v, by: 'dream', sure: 0.7, choice: 'build_house' })).toBe(
    'Knows of the great water from a dream, is sure of it and helps to build the high house.',
  );
  expect(warning({ ...v, by: 'idea', choice: 'carry_up' })).toBe(
    'Knows of the great water from an idea, doubts it and carries food up.',
  );
  expect(warning({ ...v, by: 'sight', choice: 'stay' })).toBe(
    'Has seen the great water, doubts it and stays and does nothing.',
  );
  expect(warning({ ...v, by: 'sight', sure: 1, choice: 'build_ship' }, undefined, true)).toBe(
    'Has seen the great water, is sure of it and had decided to help with the ship.',
  );
  expect(warning({ ...v, by: 'sight', sure: 1, choice: 'stay' }, undefined, true)).toBe(
    'Has seen the great water, is sure of it and had decided to stay.',
  );
  expect(safety('ship', true)).toBe('Aboard the great ship. Nothing can harm them for now.');
  expect(safety('high_house', false)).toBe('Inside the high house.');
  expect(safety(undefined, true)).toBe('Nothing can harm them for now.');
});

it('clears fire and quake labels after ten days and leaves flood damage to the silt', () => {
  const site = { kind: 'fire_pit', tick: 50 };
  expect(damageLabel(site, 50)).toBe('Burned fire pit');
  expect(damageLabel({ ...site, by: 'water' }, 51)).toBeNull();
  expect(damageLabel({ ...site, by: 'quake' }, 50 + 1440 - 1)).toBe('Fallen fire pit');
  expect(damageLabel({ ...site, by: 'quake' }, 50 + 1440)).toBeNull();
  expect(damageLabel(site, 1491)).toBeNull();
});

it('visits known losses for all four causes only from the first rising wave', () => {
  const lost = new FloodLosses();
  const person = { id: 6, x: 15, y: 22 };
  const died = { type: 'human.died', humanId: 6, tick: 200, seq: 91, cause: 'starvation' } as const;
  lost.record(died, [person]);
  lost.sync({ riseTick: 200 });
  lost.record({ ...died, tick: 199 }, [person]);
  lost.record({ ...died, cause: 'old_age' }, [person]);
  lost.record(died, []);
  expect(lost.places).toEqual([]);
  for (const cause of ['drowning', 'starvation', 'dehydration', 'exposure'] as const)
    lost.record({ ...died, cause }, [person]);
  lost.sync({ riseTick: 200 });
  expect(lost.places).toEqual(Array(4).fill({ x: 15, y: 22 }));
  lost.sync(null);
  lost.record(died, [person]);
  expect(lost.places).toEqual([]);
});
