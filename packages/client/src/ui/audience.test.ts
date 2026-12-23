import { expect, it } from 'vitest';
import { conversation } from './audience.js';
const threads = [
  { id: 3, kind: 'humans' as const, participants: [{ id: 2 }, { id: 1 }] },
  { id: 2, kind: 'humans' as const, participants: [{ id: 1 }] },
  { id: 1, kind: 'murmur' as const, participants: [] },
];
it('a group can never shadow a private conversation', () => {
  expect(conversation(threads, [1], false)?.id).toBe(2);
  expect(conversation(threads, [2], false)).toBeUndefined();
  expect(conversation(threads, [1, 2], false)?.id).toBe(3);
  expect(conversation(threads, [2, 1], false)?.id).toBe(3);
  expect(conversation(threads, [1, 3], false)).toBeUndefined();
  expect(conversation(threads, [], false)).toBeUndefined();
  expect(conversation(threads, [], true)?.id).toBe(1);
});
it('keeps a recorded group separate even when only one member remains', () => {
  expect(
    conversation([{ kind: 'humans', conversation: 'group', participants: [{ id: 4 }] }], [4], false),
  ).toBeUndefined();
});
