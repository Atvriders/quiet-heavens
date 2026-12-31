import { expect, it } from 'vitest';
import { factsOf, people, talkWith } from './testing.js';

it('cannot recall yesterday or a companion from before the first dawn', () => {
  for (const person of people()) {
    const p = talkWith(person);
    Object.assign(factsOf(p.req), { tick: 0, days: [], life: [], state: null });
    for (const q of ['What did you do yesterday?', 'Were you alone?', 'Why?']) {
      const reply = p.say(q);
      expect(reply.text, q).toMatch(/nothing in my head|I don.t know|can.t remember/i);
      expect(reply.left.state?.day).toBe(1);
    }
  }
});
