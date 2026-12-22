import { expect, it } from 'vitest';
import { nextShot, subject, type Shot } from './director.js';
const prayer: Shot = { id: 2, seq: 10, priority: 1, at: 8000, x: 41, y: 27, kind: 'prayer' };
const birth: Shot = { ...prayer, id: 4, seq: 11, priority: 4, kind: 'human.born' };
it('selects only recent real events, with a hold and a cooling period', () => {
  expect(nextShot([], 9000, 0, [])).toBeUndefined();
  expect(nextShot([birth, prayer], 9000, 0, [])).toBe(birth);
  expect(nextShot([birth, prayer], 9000, 6000, [])).toBeUndefined();
  expect(nextShot([birth, prayer], 18000, 9000, [4])).toBe(prayer);
  expect(nextShot([prayer], 90000, 1000, [])).toBeUndefined();
});
it('has no target for chatter or for an ordinary clock tick', () => {
  expect(subject({ seq: 1, tick: 3, type: 'day.started', dayIndex: 2 })).toBeUndefined();
  expect(subject({ seq: 1, tick: 5, type: 'human.born', humanId: 4, motherId: 3, fatherId: 2 })?.id).toBe(3);
});
