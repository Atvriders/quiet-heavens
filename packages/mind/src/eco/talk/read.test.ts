// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). C-MATTERS: what the voice is taken to mean.
import { describe, expect, it } from 'vitest';
import type { MindRequest, TalkFacts, TalkState } from '@qh/contracts';
import { loadTalk } from './data.js';
import { indexOf, readSentence, sentencesOf, tidied, whoIsMeant, type Index } from './read.js';
import { facetOf, shapeOf } from './tokens.js';
import { factsOf, heard, people } from './testing.js';
import type { Understood } from './types.js';

const data = loadTalk();
const index = indexOf(data);
const [parent, , , , young] = people() as [MindRequest, MindRequest, MindRequest, MindRequest, MindRequest];
const read = (text: string, req: MindRequest = parent, state: Partial<TalkState> | null = null, by: Index = index): Understood => {
  const base = factsOf(req);
  const talk: TalkFacts = { ...base, state: state && { tick: base.tick - 1, matter: 'self.mood', facet: 'feel', state: 'any', who: [], moment: null, day: null, thing: null, waits: null, asked: [], name: null, you: [], words: [], hurt: null, ...state } };
  const { id, name } = req.persons[0]!;
  return readSentence(text, whoIsMeant(text, talk, { id, name }, by.isWord), talk, data, by);
};
const cell = (u: Understood): string => `${u.matter}/${u.facet}`;
/** the first of every so many ways, so that the test takes as long with ten thousand of them */
const some = <T>(list: readonly T[], most: number, from = 0): T[] => list.filter((_, i) => i % Math.max(1, Math.ceil(list.length / most)) === from);

const friend = factsOf(parent).people.find((p) => p.tie === 'friend' && p.alive)!;
const place = factsOf(parent).world.places[0]!.name;
const asAsked = (text: string): string => text.replaceAll('<x>', friend.name).replaceAll('<place>', place);
/** "Do you have a friend?" is only a question about nobody when they have none. */
const alone: MindRequest = { ...parent, payload: { ...parent.payload, talk: { ...factsOf(parent), people: [] } } };
const asker = (matter: string): MindRequest => (matter === 'person.none' ? alone : parent);

describe('C-MATTERS: the reader', () => {
  it('takes nearly every written way to ask for what it is', () => {
    const ways = some(index.ways, 1500);
    const wrong = ways.flatMap(({ way }) => { const u = read(asAsked(way.text), asker(way.matter)); return u.matter === way.matter && u.facet === way.facet ? [] : [`${way.cell} <- ${way.text} (${cell(u)})`]; });
    expect(wrong.length / ways.length, wrong.slice(0, 20).join('\n')).toBeLessThan(0.03);
  }, 60_000);

  it('understands more than half of the ways it has not seen', () => {
    // Each of them is taken out of the index and read from what the others teach.
    const ways = some(index.ways, 400, 1);
    let right = 0;
    for (const way of ways) {
      const at = index.ways.indexOf(way);
      const out = [...index.by.values()].filter((list) => list.includes(at)).map((list) => { const i = list.indexOf(at); list.splice(i, 1); return () => list.splice(i, 0, at); });
      if (read(asAsked(way.way.text), asker(way.way.matter)).matter === way.way.matter) right++;
      for (const back of out) back();
    }
    expect(right / ways.length).toBeGreaterThan(0.5);
  }, 60_000);

  it('reads what people really type', () => {
    const all = heard(data, index);
    expect(all.length).toBeGreaterThan(80);
    const wrong = all.filter((h) => !h.ok).map((h) => `${h.text} -> ${h.took}, not ${h.want}`);
    expect(wrong, wrong.join('\n')).toEqual([]);
  });

  it('knows whom a sentence names', () => {
    const { id, name } = parent.persons[0]!;
    const them = (text: string, talk = factsOf(parent)) => whoIsMeant(text, talk, { id, name }, index.isWord);
    expect(them(`How is ${friend.name}?`)).toMatchObject({ text: 'How is <x>?', who: [friend.id] });
    expect(them(`${name}, how are you?`)).toMatchObject({ text: ', how are you?', who: [] });
    expect(them(`Who is ${name}?`)).toMatchObject({ text: 'Who is you?', who: [] });
    const partner = factsOf(parent).people.find((p) => p.tie === 'partner')!;
    expect(them('Do you love your partner?')).toMatchObject({ text: 'Do you love <x>?', who: [partner.id] });
    expect(them('Is your mother alive?', { ...factsOf(parent), people: [] })).toMatchObject({ who: [], none: 'mother' });
    // "she" is whoever was talked about
    const talk = { ...factsOf(parent), state: { ...({ tick: 0, matter: 'person', facet: 'what', state: 'any', moment: null, day: null, thing: null, waits: null, asked: [], name: null, you: [], words: [], hurt: null } as const), who: [partner.id], asked: [], you: [], words: [] } } as TalkFacts;
    expect(them('Where are they?', talk)).toMatchObject({ who: [partner.id] });
  });

  it('takes a short question for another side of what was said', () => {
    const last = { matter: 'day.before', facet: 'what', state: 'did', day: 1 } as const;
    expect(read('Why?', parent, last)).toMatchObject({ by: 'follow', matter: 'day.before', facet: 'why', day: 1 });
    expect(read('Where was that?', parent, last)).toMatchObject({ matter: 'day.before', facet: 'where', day: 1 });
    expect(read('Who was with you?', parent, last)).toMatchObject({ matter: 'day.before', facet: 'who' });
    expect(read('And then?', parent, last)).toMatchObject({ matter: 'day.before', facet: 'more' });
    // ... but not when it was long ago, or when nothing was said
    expect(read('Why?', parent, { ...last, tick: factsOf(parent).tick - 144 * 9 }).by).not.toBe('follow');
    expect(read('Why?').by).not.toBe('follow');
  });

  it('knows what became of a request when it is asked for it', () => {
    for (const text of ['How did it go?', 'Did you do it?', 'What happened?', 'Did it work?']) expect(read(text, parent, { matter: 'ask.fish' }), text).toMatchObject({ matter: 'event.errand', facet: 'is' });
    expect(read('How did it go?', parent, { matter: 'day.before', day: 1 }).matter).toBe('day.before');
  });

  it('hears an answer to a question of their own', () => {
    const asked = { matter: 'self.mood', waits: { turn: 'turn.lonely', tick: factsOf(parent).tick - 1, who: null } } as const;
    expect(read('Yes, very much.', parent, asked)).toMatchObject({ by: 'waits', matter: 'turn.lonely', word: 'yes' });
    expect(read('No.', parent, asked)).toMatchObject({ by: 'waits', word: 'no' });
    expect(read('What is your name?', parent, asked).by).not.toBe('waits');
  });

  it('notices a word that nobody here can know', () => {
    expect(read('Do you have a telephone?')).toMatchObject({ matter: 'play.strange_word', word: 'telephone' });
    expect(read('An airplane is a bird made of stone.')).toMatchObject({ matter: 'play.strange_word', facet: 'more', word: 'airplane', said: 'a bird made of stone' });
    expect(read('It is a small house that moves.', parent, { matter: 'play.strange_word', thing: 'car' })).toMatchObject({ word: 'car', said: 'a small house that moves' });
  });

  it('reads chat spelling and typing errors, and leaves names and real words alone', () => {
    const talk = factsOf(parent);
    const t = (text: string): string => tidied(text, talk, parent.persons[0]!.name, index);
    expect(t('im bored, r u there')).toBe("I'm bored, are you there");
    expect(t('whats ur name')).toBe("what's your name");
    expect(t('cuz i dont kno why u cry')).toContain("because i don't");
    expect(t('do u wanna go tmrw?')).toBe('do you want to go tomorrow?');
    expect(t('wich freind do you beleive?')).toBe('which friend do you believe?');
    expect(t('heyyy, pleeease tell me')).toBe('hey, please tell me');
    // real words that look like a slip of another one
    for (const word of ['plane', 'desert', 'angel', 'whale', 'steel', 'curve', 'woman']) expect(t(`the ${word} was there`), word).toBe(`the ${word} was there`);
    // people and places are never "corrected"
    for (const { name } of talk.people) expect(t(`Is ${name} there?`)).toBe(`Is ${name} there?`);
    const im = { ...talk, people: [{ ...talk.people[0]!, name: 'Tho Im' }] };
    expect(tidied('Is Tho there, tho?', im, 'Ur', index)).toBe('Is Tho there, though?');
  });

  it('knows what "it", "one", "each other" and "the youngest" stand for', () => {
    const sea = { matter: 'world.sea', facet: 'feel' } as const;
    expect(read('is it dangerous?', parent, sea)).toMatchObject({ matter: 'world.sea', facet: 'feel' });
    expect(read('How deep is it?', parent, sea).matter).toBe('world.sea');
    expect(read('Did you ever see one?', parent, { matter: 'world.wolves', facet: 'is' }).matter).toBe('world.wolves');
    expect(read('how long does it take?', parent, { matter: 'work.build', facet: 'how' })).toMatchObject({ matter: 'work.build', facet: 'much' });
    // the weather is nothing that was said before
    expect(read('Is it raining?', parent, sea).matter).not.toBe('world.sea');
    const three = factsOf(parent).people.filter((p) => p.alive).slice(0, 3);
    const about = { matter: 'person', facet: 'who', who: three.map((p) => p.id) } as const;
    const youngest = [...three].sort((a, b) => a.age - b.age)[0]!;
    expect(read('How old is the youngest?', parent, { ...about, who: [...about.who] })).toMatchObject({ who: [youngest.id], facet: 'much' });
    expect(read('Do you ever fight?', parent, { ...about, who: [three[0]!.id] })).toMatchObject({ matter: 'person.quarrel', who: [three[0]!.id] });
    expect(read('When did you last see each other?', parent, { ...about, who: [three[0]!.id] })).toMatchObject({ who: [three[0]!.id], facet: 'when' });
    // out of the blue it is the partner
    const partner = factsOf(parent).people.find((p) => p.tie === 'partner')!;
    expect(read('How long have you two been together?')).toMatchObject({ matter: 'person.met', who: [partner.id] });
    expect(read('and the worst?', parent, { matter: 'self.best_day', facet: 'what' })).toMatchObject({ matter: 'self.worst_day', facet: 'what' });
  });

  it('hears a threat, a warning, a name, a sum and an opinion as what they are', () => {
    expect(cell(read('Build me a temple or I will drown you all.'))).toBe('act.threat/what');
    expect(cell(read('If you do not pray, I will punish you.'))).toBe('act.threat/what');
    expect(read('If you do not know, I will tell you.').matter).not.toBe('act.threat');
    expect(cell(read('Do not swim in the river tonight.'))).toBe('claim.danger/what');
    expect(cell(read('be careful with the snakes'))).toBe('claim.danger/what');
    expect(read("Hi, I'm Theo.")).toMatchObject({ matter: 'you.name', word: 'Theo' });
    expect(read("I'm Tired.").matter).not.toBe('you.name');
    expect(cell(read('what is two times three'))).toBe('play.sum/what');
    expect(cell(read('i really love the rain'))).toBe('world.rain/feel');
    expect(cell(read('You look tired today.'))).toBe('self.mood/why');
    expect(read('entertain me').by).not.toBe('waits');
    expect(cell(read('thank you so much'))).toBe('act.thanks/what');
  });

  it('answers something for anything at all', () => {
    for (const text of ['?', '...', 'asdf qwer', 'a'.repeat(600), 'Why why why', '1 2 3', 'ÄÖÜ ß 日本', '<x>', '{who}', "don't", '\n\n', 'I I I I']) {
      for (const s of sentencesOf(text)) { const u = read(s, young); expect(data.matters.has(u.matter), `${text} -> ${u.matter}`).toBe(true); }
    }
  });

  it('keeps the kinds of sentences apart', () => {
    const form = (text: string) => { const s = shapeOf(text); return `${s.form} ${s.asks ? '?' : '.'} ${facetOf(s)}`; };
    expect(form('Why do you fish?')).toBe('why ? why');
    expect(form('why is the sky blue')).toBe('why ? how');
    expect(form('How many are you?')).toBe('much ? much');
    expect(form('What a beautiful day!')).toBe('tells . what');
    expect(form('please tell me where the river is')).toBe('where ? where');
    expect(form('Do you like fish')).toBe('yesno ? feel');
    expect(form('What would you do if I left?')).toBe('if ? if');
    expect(form('Follow the river.').slice(0, 7)).toBe('tells .');
  });
});
