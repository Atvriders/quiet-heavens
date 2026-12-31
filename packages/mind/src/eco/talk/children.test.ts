import { expect, it } from 'vitest';
import type { MindRequest } from '@qh/contracts';
import { factsOf, people, talkWith } from './testing.js';

/** Children speak in short sentences. Where only longer ones are written, they say one of those, and not "Huh?". */
const child = people()[2]!;
const as = (stage: string): MindRequest => { const req = structuredClone(child); req.persons[0]!.stage = stage as (typeof req.persons)[0]['stage']; return req; };

it.each([
  ['Tell me a story.', 'play.story'],
  ['What was your happiest day?', 'self.best_day'],
  ['What was the worst day of your life?', 'self.worst_day'],
  ['Why are you lonely?', 'self.mood'],
  ['Where are your things?', 'self.things'],
])('a child of eight has an answer to "%s"', (question, matter) => {
  expect(child.persons[0]!.stage).toBe('child');
  for (let seed = 1; seed <= 4; seed++) {
    const p = talkWith(child, seed);
    p.say('Hello!');
    const { left, ids } = p.say(question);
    expect(left.state.matter, `seed ${seed}`).toBe(matter);
    expect(ids.length).toBeGreaterThan(0);
  }
});

it('still says something short where something short is written', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const { text } = talkWith(child, seed).say('Are you afraid of wolves?');
    expect(text.split(/\s+/).length, text).toBeLessThanOrEqual(20);
  }
});

it('a baby tells no stories', () => {
  const { left } = talkWith(as('infant')).say('Tell me a story.');
  expect(left.state.matter).toBe('lost');
  expect(factsOf(child).life.length).toBeGreaterThan(0);
});
