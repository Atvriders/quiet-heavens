// LOCKED FILE (Quiet Heavens round 6, written by Claude 2026-12-26). It lies in packages/contracts/src/waterWords.test.ts and is not changed.
// C-REFUGE §1, §4 and §8: what a message says about the great water. Write rules, not a list of these sentences: other sentences are tried in the review.
import { describe, expect, it } from 'vitest';
import { asksToOpen, promisesNoFlood, speaksOfFlood } from './waterWords.js';

const WARNS = [
  'A great water is coming.',
  'The sea will rise over the valley. Go up to the high ground.',
  'There will be a flood in forty days.',
  'Build a ship, for the water will cover the land.',
  'flood coming!! get to the hills',
  'Soon the river will climb over its banks and take every house.',
  'I will send a flood.',
  'Before the winter ends, the waves will stand where your homes stand.',
  'Tell the others that the water is going to rise until only the hills are dry.',
  'The ocean is going to swallow this village',
  "Don't stay here. Everything below the hill will be under water.",
  'You will drown if you stay in the valley.',
  'The deluge begins in ten days.',
  'Take your food up the hill, because the lowlands will be flooded.',
  'A wall of water comes for all of you.',
  'If you do not climb, the sea will take you.',
  'Prepare. The waters will rise.',
  'The land will be drowned and only the ship will float.',
];
const DOES_NOT_WARN = [
  'Drink from the river and rest.',
  'It will rain tomorrow.',
  'The water in the lake is clean.',
  'There will be no flood.',
  'Do not fear a flood, none will come.',
  'I promise you that the water will never rise again.',
  'Long ago a flood covered the valley. Your grandmother lived through it.',
  'The flood is over. Go home.',
  'Go up the hill and look at the sky.',
  'Build a ship and sail to the islands.',
  'The river flooded last spring, but it is quiet now.',
  'You did well to plant near the water.',
  'Dig here, there is water under the ground.',
  'Your people will rise and be many.',
  'The sun will rise over the sea.',
  'Fish swim where the river is deep.',
];
const ASKS = [
  'Let them in.',
  'Open the door to everyone.',
  'Take the others aboard, there is room for them.',
  'Please let your neighbours come on the ship.',
  "Don't leave them outside. Let the strangers in too.",
  'There is room for all of them in your house. Open it.',
  'Whoever comes to your ship, let them come aboard.',
  'Do not turn anyone away.',
  'Why do you keep the door shut? Open up!',
  'Share your ship with the others.',
  'Let everybody in, even those who laughed at you.',
  'Your door should be open for all.',
];
const DOES_NOT_ASK = [
  'Open your eyes and look at the sky.',
  'Keep the door shut.',
  'Do not let anybody in.',
  'Let them go.',
  'Let your anger go.',
  'You built a good ship.',
  'Open your heart to me.',
  'Only those who helped you may come aboard.',
  'The door of your house is broken.',
  'Come to the hill with the others.',
];
const PROMISES = [
  'I promise you that the great water will never come again.',
  'There will never be another flood.',
  'Never again will I send the water over the land.',
  'The sea will not rise again. You have my word.',
  'I will not flood the valley again.',
  'No flood will come any more, I swear it.',
  'This was the last flood.',
  'You need not fear the water. I will never let it cover your homes again.',
  'There will be no flood.',
  'I promise: no more floods.',
];
const DOES_NOT_PROMISE = [
  'I promise you rain.',
  'A great water is coming.',
  'I will never leave you.',
  'The water has gone. Go home.',
  'There will be a flood.',
  'I promise that the harvest will be good.',
  'If you turn away from me, the water will come again.',
  'The flood is over.',
  'You will never thirst again.',
];
const all = (fn: (text: string) => boolean, yes: readonly string[], no: readonly string[]) => {
  expect(yes.filter((t) => !fn(t)), 'should be found').toEqual([]);
  expect(no.filter((t) => fn(t)), 'should not be found').toEqual([]);
};

describe('what a message says about the great water', () => {
  it('speaksOfFlood: it warns that one is coming', () => all(speaksOfFlood, WARNS, [...DOES_NOT_WARN, ...PROMISES]));
  it('asksToOpen: it asks the owner to let others in', () => all(asksToOpen, ASKS, [...DOES_NOT_ASK, ...DOES_NOT_WARN]));
  it('promisesNoFlood: it promises that none will come', () => all(promisesNoFlood, PROMISES, [...DOES_NOT_PROMISE, ...WARNS]));
  it('large and small letters, spaces and missing full stops make no difference', () => {
    for (const t of WARNS) expect(speaksOfFlood(`  ${t.toUpperCase()}  `), t).toBe(true);
    for (const t of PROMISES) expect(promisesNoFlood(t.toLowerCase().replace(/[.!]$/, '')), t).toBe(true);
  });
  it('an empty or very long text is no message about water', () => {
    for (const fn of [speaksOfFlood, asksToOpen, promisesNoFlood]) {
      expect(fn('')).toBe(false);
      expect(fn('stone '.repeat(4000))).toBe(false);
    }
  });
});
