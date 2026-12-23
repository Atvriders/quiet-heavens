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
import { subject } from '../render/director.js';
it('follows an ordinary fight using the recorded participants', () => {
  const event = {
    seq: 7,
    tick: 42,
    type: 'human.fought' as const,
    humanId: 3,
    otherId: 2,
    a: 3,
    b: 2,
    damage: 1,
  };
  expect(subject(event)?.id).toBe(3);
  expect(caption(event, (id) => (id === 3 ? 'Ash' : 'Elm'))).toBe('Ash fought with Elm.');
});
import { claimCorners } from './atlas.js';
it('maps a known square claim and leaves unclaimed territory blank', () => {
  expect(claimCorners(undefined)).toEqual([]);
  expect(claimCorners({ centerX: 5, centerY: 4, radius: 2 })).toEqual([
    [3, 2],
    [7, 2],
    [7, 6],
    [3, 6],
  ]);
});
