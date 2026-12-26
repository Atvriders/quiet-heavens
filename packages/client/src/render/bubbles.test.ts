import { expect, it } from 'vitest';
import type { SimEvent } from '@qh/contracts';
import {
  bubbleFromEvent,
  inTurn,
  placeBubbles,
  overlaps,
  TURN_MS,
  type Bubble,
  type Candidate,
} from './bubbles.js';
const windowSize = { width: 1060, height: 620 };
const group = (n: number) =>
  Array.from({ length: n }, (_, i): Candidate => ({
    id: i,
    humanId: i,
    x: 525,
    y: 332,
    width: 178,
    height: 54,
  }));
it('places three speakers on a tile calmly, clear of each other and their faces', () => {
  const items = group(3);
  const result = placeBubbles(items, [], windowSize, null);
  expect(result).toHaveLength(3);
  expect(result).toEqual(placeBubbles(items, [], windowSize, null));
  expect(result).toEqual(placeBubbles(items, [], windowSize, null, result));
  for (const b of result) {
    expect(overlaps(b, { left: 507, top: 330, width: 36, height: 42 })).toBe(false);
    expect(result.some((other) => other.id !== b.id && overlaps(b, other))).toBe(false);
  }
});
it('respects the edge, including the top corner, and closed space beneath a panel', () => {
  const edge = { ...group(1)[0]!, x: 8, y: 10 };
  const placed = placeBubbles([edge], [], windowSize, null);
  expect(placed[0]?.left).toBeGreaterThanOrEqual(0);
  expect(placed[0]?.top).toBeGreaterThanOrEqual(0);
  const drawer = { left: 0, top: 0, width: 600, height: 600 };
  expect(placeBubbles([edge], [drawer], windowSize, null)).toEqual([]);
});
it('gives the selected speaker priority, then the newest five', () => {
  const people = group(7).map((a, i) => ({ ...a, x: 150 + 245 * (i % 4), y: 170 + 300 * Math.floor(i / 4) }));
  expect(placeBubbles(people, [], windowSize, 0).map((b) => b.id)).toEqual([0, 6, 5, 4, 3, 2]);
});
it('shows the lines of one talk one after the other, and does not hold back anyone else', () => {
  const line = (seq: number, speakerId: number, toIds: number[], tick = 40) =>
    bubbleFromEvent(
      { type: 'speech', seq, tick, speakerId, toIds, english: 'Yes.', native: 'ka' } as SimEvent,
      1000,
    )!;
  const shown: Bubble[] = [];
  for (const b of [line(1, 5, [9]), line(2, 9, [5]), line(3, 7, []), line(4, 5, [9]), line(5, 9, [5], 41)])
    shown.push(inTurn(shown, b));
  expect(shown.map((b) => b.bornAt - 1000)).toEqual([0, TURN_MS, 0, 2 * TURN_MS, 0]);
});
