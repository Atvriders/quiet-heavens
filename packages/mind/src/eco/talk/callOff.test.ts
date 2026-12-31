// C-ERRAND §6: the voice takes back what it asked for.
import type { MindRequest, TalkFacts } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { loadTalk } from './data.js';
import { suggestionsFor } from './suggest.js';
import { factsOf, people, talkWith } from './testing.js';

const [parent] = people() as [MindRequest];
type Errand = NonNullable<TalkFacts['errand']>;
type Deal = NonNullable<TalkFacts['deal']>;

/** Somebody who has just been asked for something and does it; `last` is what was talked about before. */
function busy(errand: Errand | null, deal: Deal | null = null, last: string | null = errand ? 'ask.fish' : 'deal') {
  const p = talkWith(parent);
  const talk = factsOf(p.req);
  Object.assign(talk, { errand, deal, lacks: [] });
  talk.world.timeOfDay = 'day';
  talk.state = last === null ? null : { tick: talk.tick, matter: last, facet: 'what', state: 'yes', who: [], moment: null, day: null, thing: null, waits: null, asked: [], name: null, you: [], words: [], hurt: null };
  return p;
}
const FISHING: Errand = { act: 'FISH', who: null, thing: null, step: 'FISH' };
const TEMPLE: Errand = { act: 'BUILD', who: null, thing: 'temple', step: 'GATHER_STONE' };
const WOOD: Errand = { act: 'GATHER_WOOD', who: null, thing: null, step: 'GATHER_WOOD' };
const RAIN_FOR_WOOD: Deal = { act: 'GATHER_WOOD', who: null, wonder: 'rain', first: 'they', done: false, tick: 0 };

describe('R7 C-ERRAND: taken back', () => {
  it.each([
    'Stop.', 'Stop fishing.', 'Stop it, please.', "Don't go fishing.", 'Never mind.', "Never mind, don't go.", 'Nevermind the fish.', "You don't have to go fishing any more.",
    "You don't need to go.", "You don't have to do that.", 'Forget what I asked you.', 'Forget it.', 'Forget the fish.', 'I changed my mind.', "I've changed my mind, stay here.",
    'Stay here instead.', 'Cancel that.', 'Come back.', 'You can stop now.', "Don't do it.", "Don't bother.", 'Leave it.', "No, don't.", "Actually, don't go.", "I don't need any fish.",
    'There is no need to fish.', "That's not needed any more.", "Don't worry about the fish.", 'Go home.', "Oh, don't worry about it.",
    'I want you to stop fishing.', 'Could you stop fishing, please?', 'Can you stop that?',
  ])('"%s" and they leave it', (text) => {
    const a = busy(FISHING).say(text);
    expect(a.left.off, a.text).toBe('errand');
    expect(a.left.errand).toBeNull();
    expect(a.ids.join(), a.text).toMatch(/ask\.stop\/what|ask\.any\/is/);
  });

  it.each([
    'Stop fighting with everybody.', "Don't be afraid.", 'Stop crying.', "Don't build a hut.", 'Thank you.', 'What is your name?', 'Never forget me.', "Don't you like fish?",
    'When do you stop?', 'Did you stop?', 'How is the fishing?', 'Come back to me when you are done.', 'Forget your brother.', "I don't need a hut.", 'I will never leave you.',
    "Don't eat the fish.", "Don't worry.", 'Go home and tell me about your mother.', "Don't stop.", "You can't stop now.", 'Can you stop the rain?', 'Why did you stop?',
  ])('"%s" is about something else, and they go on', (text) => {
    expect(busy(FISHING).say(text).left.off).toBeUndefined();
  });

  it('"Never mind" can mean anything: it counts only while they talk about it, "Stop" always', () => {
    expect(busy(FISHING, null, 'self.name').say('Never mind.').left.off).toBeUndefined();
    expect(busy(FISHING, null, null).say('Forget it.').left.off).toBeUndefined();
    expect(busy(FISHING, null, 'self.name').say('Stop.').left.off).toBe('errand');
    expect(busy(FISHING, null, 'self.name').say("You don't have to go fishing.").left.off).toBe('errand');
  });

  it('asked for advice, "No, don\'t" is the answer to that', () => {
    const p = busy(FISHING);
    const talk = factsOf(p.req);
    talk.state!.waits = { turn: 'turn.advice_gift', tick: talk.tick, who: null };
    expect(p.say("No, don't.").left.off).toBeUndefined();
    talk.state!.waits = { turn: 'turn.advice_gift', tick: talk.tick, who: null };
    expect(p.say("Don't go fishing any more.").left.off).toBe('errand');
  });

  it('making peace is left in the same way', () => {
    const peace: Errand = { act: 'TALK', who: 'Ash', thing: null, step: 'TALK' };
    for (const text of ["Don't make up with them.", 'Stop talking to Ash.', "You don't have to make peace any more."]) expect(busy(peace, null, 'self.name').say(text).left.off, text).toBe('errand');
  });

  it('whoever does nothing for the voice has nothing to leave', () => {
    for (const text of ['Stop.', 'Never mind.', "Don't go fishing."]) expect(busy(null, null, 'ask.fish').say(text).left.off).toBeUndefined();
  });

  it('a building is left as well, by its name', () => {
    for (const text of ['Stop building.', "Don't build the temple.", 'Forget the temple.', 'You can stop building the temple now.']) expect(busy(TEMPLE, null, 'self.name').say(text).left.off, text).toBe('errand');
  });

  it('another wish in the same breath takes its place', () => {
    const a = busy(FISHING).say('Stop fishing. Gather some wood, please.');
    expect(a.left.errand?.act ?? a.text).toBe('GATHER_WOOD');
    expect(a.left.off).toBeUndefined();
  });

  it('a deal is off when the voice says so, but not after they have done their part', () => {
    for (const text of ['Forget our deal.', 'The deal is off.', "I won't send the rain after all.", 'No deal.', 'Never mind.', "You don't have to get the wood."]) {
      const a = busy(WOOD, RAIN_FOR_WOOD, 'deal').say(text);
      expect(a.left.off, `${text} ${a.text}`).toBeDefined();
      expect(a.ids.join(), a.text).toMatch(/ask\.stop\/what|ask\.any\/is/);
    }
    expect(busy(null, { ...RAIN_FOR_WOOD, first: 'voice' }, 'deal').say('The deal is off.').left.off).toBe('deal');
    const late = busy(null, { ...RAIN_FOR_WOOD, done: true }, 'deal').say('Forget our deal.');
    expect(late.left.off).toBeUndefined();
    expect(late.ids.join(), late.text).toContain('deal/next/late');
    // Nobody is reminded of a debt by a "Stop" that is about something else.
    expect(busy(null, { ...RAIN_FOR_WOOD, done: true }, 'self.name').say('Stop.').ids.join()).not.toContain('deal/');
  });

  it('the page offers it while they are busy for the voice, and what it offers works', () => {
    const offers = (p: ReturnType<typeof busy>, seed: number): string[] => suggestionsFor(factsOf(p.req), { id: p.req.persons[0]!.id, name: p.req.persons[0]!.name }, loadTalk(), seed);
    for (let seed = 1; seed <= 10; seed++) {
      const ask = offers(busy(FISHING), seed);
      expect(ask.length).toBeLessThanOrEqual(5);
      expect(busy(FISHING, null, 'self.name').say(ask.at(-1)!).left.off, ask.at(-1)).toBe('errand');
      expect(offers(busy(null), seed).join('|')).not.toMatch(/any more/);
    }
  });

  it('"What about our deal?" afterwards: it was called off', () => {
    const p = busy(null, null, 'self.name');
    const talk = factsOf(p.req);
    talk.lastDeal = { act: 'GATHER_WOOD', who: null, wonder: 'rain', ended: 'off', tick: talk.tick };
    const a = p.say('What about our deal?');
    expect(a.ids.join(), a.text).toContain('deal/is/off');
  });
});
