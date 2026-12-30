// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-FORETOLD §1: what the voice announces.
// scripts/eco/locked-corpus.json holds its hash.
import { describe, expect, it } from 'vitest';
import { FORETOLD, foretoldIn } from './index.js';

const people = ['Ash', 'Bay', 'Rowan'].map((name, id) => ({ id, name }));
/** "birth Ash 7": the kind, whose child or death, and the days until then; "-" when the voice does not say when */
const read = (text: string): string | null => {
  const f = foretoldIn(text, people);
  if (!f) return null;
  expect(Object.keys(FORETOLD), text).toContain(f.what);
  return [f.what, ...(f.who === null ? [] : [f.who === 'you' ? 'you' : people[f.who]!.name]), f.days ?? '-'].join(' ');
};

describe('C-FORETOLD: what the voice announces', () => {
  it.each([
    ['It will rain tomorrow.', 'rain 1'], ['Rain is coming.', 'rain -'], ['Tomorrow there will be rain.', 'rain 1'], ['I say it will rain within three days.', 'rain 3'],
    ["It's going to rain tonight.", 'rain 0'], ['You will have rain before the week is over.', 'rain 7'], ['The rain comes back in two days.', 'rain 2'], ['Expect rain soon.', 'rain -'],
    ['I will send you rain.', 'rain -'], ["I'll make it rain tomorrow.", 'rain 1'], ['I promise it will rain tomorrow.', 'rain 1'], ['it will rain tomorrow', 'rain 1'],
    ['Listen to me. It will rain tomorrow.', 'rain 1'],
  ])('rain: %s', (text, what) => expect(read(text)).toBe(what));

  it.each([
    ['It will not rain for many days.', 'dry -'], ['A dry time is coming.', 'dry -'], ['There will be a drought.', 'dry -'], ['No rain will fall for ten days.', 'dry 10'],
    ['A storm is coming.', 'storm -'], ['I will send you a storm.', 'storm -'], ['Stay inside tomorrow, a storm will come.', 'storm 1'], ['Tonight the thunder will shake your houses.', 'storm 0'],
    ['Great winds and thunder will come in two days.', 'storm 2'], ['The sky will go dark at noon tomorrow.', 'dark 1'], ['The sun will hide tomorrow.', 'dark 1'],
    ['Darkness will come in the middle of the day.', 'dark -'], ['You will see a light in the night.', 'light -'], ['Follow the light that will shine tonight.', 'light 0'],
    ['A rainbow will stand over the island tomorrow.', 'rainbow 1'], ['A great flood is coming.', 'water -'], ['The water will rise.', 'water -'],
    ['The sea will rise and cover the land in twenty days.', 'water 20'],
  ])('sky and water: %s', (text, what) => expect(read(text)).toBe(what));

  it.each([
    ['Ash will have a child.', 'birth Ash -'], ['Ash is going to be a mother.', 'birth Ash -'], ['A child will be born to Ash before winter.', 'birth Ash -'], ['ash will have a child', 'birth Ash -'],
    ['You will have a child.', 'birth you -'], ['You will be a father.', 'birth you -'], ['A baby will be born this week.', 'birth 7'],
    ['Bay will die.', 'death Bay -'], ['Bay will be dead by tomorrow.', 'death Bay 1'], ['You will die soon.', 'death you -'], ['Somebody will die tonight.', 'death 0'],
    ['The wolves will come tonight.', 'wolves 0'], ['Wolves are on their way.', 'wolves -'], ['A herd of deer is coming.', 'herd -'], ['Deer will come to you tomorrow.', 'herd 1'],
  ])('people and animals: %s', (text, what) => expect(read(text)).toBe(what));

  it.each([
    'Will it rain tomorrow?', 'Do you think it will rain?', 'Is a storm coming?', // questions
    'If you build a temple, it will rain.', 'If it rains tomorrow, stay inside.', 'I could make it rain.', 'I can send you rain.', // conditions, and what is only possible
    'I hope it rains soon.', 'It rained yesterday.', 'It is raining.', 'The storm yesterday was not my doing.', // wishes, memories, and what is there already
    'Rain is good for the grain.', 'I love the rain.', 'The light of your fire is beautiful.', 'You will find fish at the river.', 'Do you want a child?', // only talk about it
    'One day everybody will die.', 'You will not die.', 'Bay will not die.', 'Bay will live.', "Don't be afraid of the wolves.", 'The wolves will not come.', 'The great water will not come again.', // comfort
    'There will be peace.', 'The sun will shine on you.', 'Tomorrow will be a good day.', 'Winter is coming.', '', // nothing that anybody could look out for
  ])('announces nothing: %s', (text) => expect(read(text)).toBeNull());
});
