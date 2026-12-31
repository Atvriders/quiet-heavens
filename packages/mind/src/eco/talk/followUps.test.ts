import { VOICE_WORKS } from '@qh/contracts';
import { expect, it } from 'vitest';
import { factsOf, people, talkWith } from './testing.js';

it('remembers the hurt it just mentioned when asked what the voice did', () => {
  const p = talkWith(people()[0]!);
  p.say('I hate you.');
  p.say('Do you trust me?');
  p.say('Why?');
  const answer = p.say('What have I done to you?');
  expect(answer.ids.some((id) => id.includes('voice.trust/why/hurt'))).toBe(true);
});

it('hears an offer to help as a new question after a declaration of love', () => {
  const p = talkWith(people()[0]!);
  p.say('Do you believe in me?');
  p.say('Why?');
  p.say('What do you think of me?');
  p.say('Do you love me?');
  expect(p.say('What would you like me to do?').left.state?.matter).toBe('self.wish');
});

it.each([
  ['Can I help?', 'self.wish'],
  ['how can i help', 'self.wish'],
  ['got any news', 'village.news'],
  ['Have you quarrelled?', 'event.argued'],
  ['Have you fought anyone?', 'event.fought'],
])('understands a short question about a new subject: %s', (question, matter) => {
  const p = talkWith(people()[0]!);
  const answer = p.say(question);
  expect(answer.left.state?.matter).toBe(matter);
  expect(answer.ids.some((id) => id.includes('voice.want/'))).toBe(false);
});

it('does not answer an injury question with an inventory', () => {
  const answer = talkWith(people()[0]!).say('have you been hurt');
  expect(answer.ids.some((id) => id.includes('self.things'))).toBe(false);
});

it.each(['field', 'ship'])('checks for an unfinished field or existing ship before trading rain for a boat (%s)', (kind) => {
  const person = people()[0]!;
  const village = factsOf(person).village;
  village.known = VOICE_WORKS.ship[0]!.needs.slice();
  village.building = kind === 'field' ? kind : null;
  village.stands = kind === 'ship' ? [kind] : [];
  const reply = talkWith(person).say('If I send rain, will you build a boat?');
  expect(reply.left.deal).toBeNull();
  expect(reply.ids.some((id) => id.includes(kind === 'ship' ? 'what/there' : 'what/busy'))).toBe(true);
});
