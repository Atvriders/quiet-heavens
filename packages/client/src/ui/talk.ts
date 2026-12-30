import type { TalkView } from '@qh/contracts';
import { when } from './interventions.js';
import { sentence } from './words.js';

const first = [
  'What is your name?',
  'How are you?',
  'What are you doing?',
  'Are you hungry?',
  'Where are you?',
  'What do you need?',
  'What are you afraid of?',
];

export function suggestions(talk: TalkView | null, empty: boolean) {
  const lines = [...new Set([...(talk?.waits ? ['Yes.', 'No.'] : []), ...(talk?.ask ?? [])])];
  if (!empty) return lines;
  const seven = [...new Set([...lines, ...first])].slice(0, 7);
  if (!seven.includes('What is your name?')) seven[6] = 'What is your name?';
  return seven;
}

export function errandText(trip: NonNullable<TalkView['errand']>) {
  return (trip.later ? 'Tomorrow: ' + trip.text : sentence(trip.text)) + ', because you asked.';
}

const labels = { promise: 'You promised', deal: 'Agreed', foretold: 'You said it would come' };
export function openItems(items: TalkView['open'], tick: number) {
  return [...items]
    .sort((a, b) => b.sinceTick - a.sinceTick)
    .map(
      (item) =>
        labels[item.kind] + ': ' + item.text.replace(/[.?!]+$/, '') + '. · ' + when(item.sinceTick, tick),
    );
}
