import { it, expect } from 'vitest';
import { caption, understanding, highestAwareness } from './atlas.js';
it('keeps unknown languages separate from zero, and levels separate from percentages', () => {
  const group = { id: 1, intelligibility: [{ peopleId: 2, value: 0 }] };
  expect(understanding(group, 1)).toBe(1);
  expect(understanding(group, 2)).toBe(0);
  expect(understanding(group, 3)).toBeUndefined();
  expect(highestAwareness(3)).not.toContain('%');
});
it('reports the actual subject of a camera cut', () => {
  const name = (id: number) => (id === 3 ? 'Lark' : 'Elm');
  expect(
    caption({ seq: 3, tick: 4, type: 'human.born', humanId: 1, motherId: 3, fatherId: null }, name),
  ).toContain('Lark');
  expect(caption({ seq: 5, tick: 4, type: 'rescued', targetId: 3, rescuerIds: [2] }, name)).toContain('Lark');
  expect(caption({ seq: 6, tick: 4, type: 'day.started', dayIndex: 2 }, name)).toBeNull();
});
