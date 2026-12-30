// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-MATTERS: questions that compare, and questions for the way.
import { describe, expect, it } from 'vitest';
import type { MindRequest } from '@qh/contracts';
import { asksTheWay, choiceIn, comparativeIn, gradeAnyway, landIn, superlativeIn } from './picks.js';
import { factsOf, people, talkWith } from './testing.js';

const [parent] = people() as [MindRequest];
const [bay, ash] = factsOf(parent).people.filter((p) => p.alive && p.tie !== 'stranger').map((p) => p.name) as [string, string];

describe('C-MATTERS: who, which and where', () => {
  it('hears what somebody can be the first in', () => {
    const cases: Record<string, [string | null, string]> = {
      'Who is the bravest of you?': ['courage', 'the bravest of us'], 'who is the laziest': ['-diligence', 'the laziest of us'], 'Who is the best hunter here?': ['hunting', 'the best at hunting'],
      'Who is the best at finding food?': [null, 'the best at finding'], 'Who fishes the best?': ['fishing', 'the best at fishing'], 'Who is the most curious?': ['curiosity', 'the most curious of us'], 'Who is the least brave?': ['-courage', 'the least brave of us'],
      'Who is the tallest?': [null, 'the tallest of us'], 'Who works the hardest?': ['diligence', 'the hardest worker'], 'Who is the oldest?': ['age', 'the oldest of us'], 'Who is the best cook?': [null, 'the best cook'],
    };
    for (const [text, [what, words]] of Object.entries(cases)) expect(superlativeIn(text), text).toEqual({ what, words });
    for (const text of ['Do you like the forest?', 'Who is that guest?', 'Where is the nest?', 'Get some rest.', 'Are you honest?']) expect(superlativeIn(text), text).toBeNull();
    expect(gradeAnyway('Who is good at building?')).toEqual({ what: 'building', words: 'the best at building' });
  });

  it('hears what is compared', () => {
    const cases: Record<string, [string | null, string]> = {
      'Are you braver than Bay?': ['courage', 'braver'], 'Is Bay older than you?': ['age', 'older'], 'Is Bay younger than you?': ['-age', 'younger'], 'Is Bay a better hunter than you?': ['hunting', 'better at hunting'],
      'Who fishes better, you or Bay?': ['fishing', 'better at fishing'], 'Is Bay less curious than you?': ['-curiosity', 'less curious'], 'Is Bay taller than you?': [null, 'taller'],
    };
    for (const [text, [what, words]] of Object.entries(cases)) expect(comparativeIn(text), text).toEqual({ what, words });
    for (const text of ['Is your father a hunter?', 'Do you remember the other one?', 'Do you like the river in winter?', 'Where is the water?', 'Did you ever see your mother?']) expect(comparativeIn(text), text).toBeNull();
  });

  it('hears what there is to choose from, and only when there is something to choose', () => {
    const cases: Record<string, string[]> = {
      'Sea or mountains?': ['sea', 'mountains'], 'What do you like more, the sun or the moon?': ['the sun', 'the moon'], 'Would you rather be a bird or a fish?': ['a bird', 'a fish'], 'Do you prefer summer or winter?': ['summer', 'winter'],
      'Which is better, fishing or hunting?': ['fishing', 'hunting'], 'Red, green or blue?': ['red', 'green', 'blue'], 'Do you like fish or berries more?': ['fish', 'berries'], 'FISH OR MEAT?': ['fish', 'meat'],
    };
    for (const [text, options] of Object.entries(cases)) expect(choiceIn(text), text).toEqual(options);
    for (const text of ['Yes or no?', 'Are you happy or sad?', 'Is it day or night?', 'Are you coming or not?', 'Is Bay alive or dead?', 'Do you want something to eat or drink?', 'Obey me or I will send a storm.', 'Did you sleep or work?', 'or', 'A or', '']) expect(choiceIn(text), text).toBeNull();
  });

  it('hears that somebody wants to know the way', () => {
    expect(landIn('Where can I find clay?')).toEqual({ thing: 'clay', said: 'clay' });
    expect(landIn('Is there a pond around here?')).toEqual({ thing: 'lake', said: 'the lake' });
    expect(landIn('Where are you?')).toBeNull();
    for (const [facet, text] of [['much', 'How far is the sea?'], ['is', 'Is there a river near here?'], ['how', 'How do I get to the forest?'], ['what', 'Which way is the sea?']] as const) expect(asksTheWay({ facet, text }), text).toBe(true);
    for (const [facet, text] of [['what', 'What do you find in the forest?'], ['how', 'How do you catch fish?'], ['is', 'Is the sea dangerous?'], ['why', 'Why is the sea so far away?']] as const) expect(asksTheWay({ facet, text }), text).toBe(false);
  });

  it('names the one who is the first in it, and stays with it', () => {
    const req = structuredClone(parent);
    const talk = factsOf(req);
    const id = (name: string): number => talk.people.find((p) => p.name === name)!.id;
    talk.village.best = [{ what: 'courage', who: { id: id(bay), name: bay }, sex: 'F' }, { what: 'hunting', who: { id: req.persons[0]!.id, name: req.persons[0]!.name }, sex: 'M' }];
    const p = talkWith(req);
    p.say('Hello!');
    const who = p.say('Who is the bravest of you?');
    expect(who.text).toContain(bay);
    expect(who.left.state).toMatchObject({ matter: 'village.best', facet: 'who', state: 'one', who: [id(bay)] });
    expect(p.say('Why?').left.state).toMatchObject({ matter: 'village.best', facet: 'why', state: 'one' });
    expect(p.say('Who is the best hunter?').left.state).toMatchObject({ matter: 'village.best', state: 'self' });
    expect(p.say(`Is ${ash} the bravest of you?`).left.state).toMatchObject({ matter: 'village.best', facet: 'is', state: 'no' });
    expect(p.say('Who is the tallest?').left.state).toMatchObject({ matter: 'village.best', state: 'none' });
  });

  it('compares two people by what is known of them', () => {
    const req = structuredClone(parent);
    const talk = factsOf(req);
    const [one, two] = [bay, ash].map((name) => talk.people.find((x) => x.name === name)!) as [(typeof talk.people)[number], (typeof talk.people)[number]];
    Object.assign(one, { nature: ['courage'], age: 40, liking: 60, tie: 'friend' });
    Object.assign(two, { nature: ['-courage'], age: 12, liking: 5, tie: 'known' });
    talk.nature = [];
    const p = talkWith(req);
    p.say('Hello!');
    expect(p.say(`Who is braver, ${bay} or ${ash}?`).left.state).toMatchObject({ matter: 'person.compare', state: 'one', who: [one.id, two.id] });
    expect(p.say(`Is ${ash} braver than you?`).left.state).toMatchObject({ matter: 'person.compare', state: 'self' });
    expect(p.say(`Who is older, you or ${bay}?`).left.state).toMatchObject({ matter: 'person.compare', state: 'one', who: [one.id] });
    expect(p.say(`Who do you like more, ${ash} or ${bay}?`).left.state).toMatchObject({ matter: 'person.compare', facet: 'feel', state: 'one', who: [one.id, two.id] });
  });

  it('chooses, and chooses the same tomorrow', () => {
    for (const question of ['Sea or mountains?', 'Would you rather be a bird or a fish?', 'Red or blue?']) {
      const thing = (minutes: number): string | null => { const p = talkWith(parent); p.say('Hello!', minutes); return p.say(question, minutes).left.state.thing; };
      expect(thing(10), question).toMatch(/.+\|.+/);
      expect(thing(3000), question).toBe(thing(10));
    }
    const p = talkWith(parent);
    p.say('Hello!');
    expect(p.say('Would you rather die or kill?').left.state).toMatchObject({ matter: 'play.choice', state: 'cannot' });
    expect(p.say('Are you happy or sad?').left.state.matter).not.toBe('play.choice');
  });

  it('shows the way to what is there, and says so when there is nothing', () => {
    const req = structuredClone(parent);
    factsOf(req).world.around = [{ thing: 'sea', way: 'south of home', far: 'near' }, { thing: 'wolf', way: 'east of home', far: 'far' }];
    const p = talkWith(req);
    p.say('Hello!');
    const sea = p.say('Where is the sea?');
    expect(sea.text.toLowerCase()).toContain('south of home');
    expect(sea.left.state).toMatchObject({ matter: 'world.sea', facet: 'where', state: 'near' });
    expect(p.say('Is it far?').left.state).toMatchObject({ matter: 'world.sea', facet: 'where' });
    expect(p.say('Where are the wolves?').text.toLowerCase()).toContain('east of home');
    expect(p.say('Where can I find clay?').left.state).toMatchObject({ matter: 'world.any', facet: 'where', state: 'none', thing: 'clay' });
  });

  it('knows what a quarrel was about, when that is known', () => {
    const req = structuredClone(parent);
    const talk = factsOf(req);
    const p1 = talk.people.find((x) => x.name === bay)!;
    p1.quarrel = { kind: 'argued', tick: talk.tick - 100, part: 'got', who: [{ id: p1.id, name: bay }], where: null, thing: 'food', count: null, weight: 4 };
    const p = talkWith(req);
    p.say('Hello!');
    expect(p.say(`Did you argue with ${bay}?`).left.state).toMatchObject({ matter: 'person.quarrel', state: 'did' });
    expect(p.say('Why?').ids.join()).toContain('person.quarrel/why/food');
  });

  it('has an answer to whatever is typed', () => {
    const odd = [
      '???', '…', '😀😀', '<x>', '{who}', '$& $1', '\\', 'a'.repeat(600), `Go and ${'carry the stones '.repeat(34)}`, `Would you rather ${'swim in the sea and '.repeat(12)} or fly?`, `I am ${'very '.repeat(110)}tired.`,
      `An airplane is ${'a very big bird '.repeat(30)}`, 'WHO IS THE BRAVEST OR THE BEST OR THE WORST?', 'or or or', 'Who is better better better?', 'my name is', '1 + ', '漢字 Ω ñ', 'Who\nis\nthe\nbest', '- - -', `Is ${bay} or ${ash} or ${bay} better?`,
    ];
    const p = talkWith(parent);
    p.say('Hello!');
    for (const text of odd) { const a = p.say(text); expect(a.text.length, text).toBeGreaterThan(0); expect(a.text, text).not.toMatch(/[{}<>]|undefined|\[object/); }
  });
});
