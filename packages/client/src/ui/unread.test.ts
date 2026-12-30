import { test, expect } from 'vitest';
import type { MessageView, ThreadView } from '@qh/contracts';
import { Mailbox, threadLabel } from './unread.js';

function thread(id = 1, names = ['Rowan']): ThreadView {
  return {
    id,
    kind: names.length ? 'humans' : 'murmur',
    participants: names.map((name, i) => ({ name, id: i + 1, alive: true })),
    pending: 0,
    lastMessageTick: 5,
    lastReply: { id: 1, tick: 5, text: 'Hello', humanId: names.length ? 1 : null },
  };
}
function message(id: number, threadId = 1): MessageView {
  return {
    id,
    threadId,
    tick: id + 5,
    author: { kind: 'human', humanId: 1, name: 'Rowan' },
    text: 'Here I am',
    native: null,
    kind: 'reply',
    factId: null,
    status: 'delivered',
  };
}
test('a first visit counts everything as read', () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
  };
  const box = new Mailbox('island', storage);
  box.sync([thread()]);
  expect(box.count).toBe(0);
  expect(store.get('qh.read.island')).toBe('{"1":1}');
  const later = new Mailbox('island', storage);
  later.sync([{ ...thread(), lastReply: { ...thread().lastReply!, id: 3 } }]);
  expect(later.count).toBe(1);
  later.shown(1, 3);
  later.sync([thread()]);
  expect(later.count).toBe(0);
});
test('what comes in an open conversation is read when it is shown', () => {
  const box = new Mailbox('x');
  box.sync([thread()]);
  box.open(1);
  box.receive(message(2));
  expect(box.notices).toHaveLength(0);
  expect(box.unread(1)).toBe(true);
  box.shown(1, 2);
  expect(box.count).toBe(0);
  box.receive(message(3));
  box.close(1);
  box.close(1);
  box.receive(message(3));
  expect(box.notices.map((n) => n.id)).toEqual([3]);
  box.shown(1, 2);
  expect(box.count).toBe(1);
  box.shown(1, 3);
  expect(box.notices).toHaveLength(0);
});
test('thirty at once are three and a number', () => {
  const box = new Mailbox('x');
  box.sync([thread()]);
  for (let id = 2; id <= 31; id++) box.receive(message(id));
  expect(box.notices.map((n) => n.id)).toEqual([31, 30, 29]);
  expect(box.more).toBe(27);
  expect(box.count).toBe(1);
  box.expire(31);
  expect(box.more).toBe(0);
});
test('a group and the Murmur count as one conversation each', () => {
  const box = new Mailbox('x');
  const group = thread(1, ['Rowan', 'Elm', 'Ash', 'Beech', 'Pine', 'Oak']);
  box.sync([group, thread(2, [])]);
  box.receive(message(2));
  box.receive(message(3));
  box.receive({ ...message(4, 2), author: { kind: 'murmur' } });
  expect(box.count).toBe(2);
  expect(threadLabel(group)).toBe('Rowan, Elm and 4 more');
  expect(threadLabel(box.latest[0]!)).toBe('The Murmur');
});
test('without localStorage it still works', () => {
  const fail = () => {
    throw new Error('private');
  };
  const box = new Mailbox('x', { getItem: fail, setItem: fail });
  box.sync([thread()]);
  box.receive(message(2));
  expect(box.count).toBe(1);
  box.shown(1, 2);
  expect(box.count).toBe(0);
});
