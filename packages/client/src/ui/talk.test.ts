import { expect, test } from 'vitest';
import { suggestions, errandText, openItems } from './talk.js';
import type { TalkView } from '@qh/contracts';

const talk: TalkView = {
  humanId: 1,
  errand: null,
  waits: false,
  ask: ['Why?', 'How are you?', 'Where were you?', 'Go fishing.', 'What did you do?'],
  open: [],
};
test('seven to begin with, and the name is always among them', () => {
  const first = suggestions(talk, true);
  expect(first).toHaveLength(7);
  expect(first.slice(0, 5)).toEqual(talk.ask);
  expect(first).toContain('What is your name?');
  expect(suggestions(null, true)).toHaveLength(7);
  expect(suggestions(null, false)).toEqual([]);
});
test('a question of theirs puts yes and no first', () => {
  const answers = suggestions({ ...talk, waits: true }, false);
  expect(answers.slice(0, 2)).toEqual(['Yes.', 'No.']);
  expect(suggestions(talk, false)).toEqual(talk.ask);
});
test('what they do for you, now and tomorrow', () => {
  const trip = { act: 'FISH' as const, text: 'going fishing', later: false };
  expect(errandText(trip)).toBe('Going fishing, because you asked.');
  expect(errandText({ ...trip, later: true })).toBe('Tomorrow: going fishing, because you asked.');
});
test('what is open, with none, one and four', () => {
  const open: TalkView['open'] = [
    { kind: 'deal', text: 'rain for building', sinceTick: 0 },
    { kind: 'promise', text: 'I will send you rain.', sinceTick: 432 },
    { kind: 'foretold', text: 'the rain', sinceTick: 324 },
    { kind: 'promise', text: 'I will help', sinceTick: 110 },
  ];
  expect(openItems([], 432)).toEqual([]);
  expect(openItems(open.slice(0, 1), 432)).toEqual(['Agreed: rain for building. · 3 days ago']);
  expect(openItems(open, 432)).toEqual([
    'You promised: I will send you rain. · today',
    'You said it would come: the rain. · yesterday',
    'You promised: I will help. · 2 days ago',
    'Agreed: rain for building. · 3 days ago',
  ]);
});
