// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). Names in a message, words turned round, and things as people name them.
import { describe, expect, it } from 'vitest';
import { fitsAsName, namesIn, thingText, turnedRound } from './index.js';

const people = ['Ae Ash', 'Ash', 'He', 'Rain', 'To Ash', 'I Bay', 'Rowan', 'You', 'Yiu Bay', 'Yiu Ash', 'Mary-Ann'].map((name, id) => ({ id, name }));
const found = (text: string, isWord?: (w: string) => boolean): string[] => namesIn(text, people, isWord).map((h) => `${people[h.id]!.name}=${text.slice(h.from, h.to)}`);

describe('R7 names in a message', () => {
  it('finds whole names, first names and names in small letters', () => {
    expect(found('How is Ae Ash today?')).toEqual(['Ae Ash=Ae Ash']);
    expect(found('How is Ae?')).toEqual(['Ae Ash=Ae']);
    expect(found('how is ash')).toEqual(['Ash=ash']);
    expect(found('rowan and ash, come here')).toEqual(['Rowan=rowan', 'Ash=ash']);
    expect(found("Is Rowan's mother well?")).toEqual(["Rowan=Rowan's"]);
    expect(found('Where is Mary-Ann?')).toEqual(['Mary-Ann=Mary-Ann']);
  });

  it('takes the first of two people with the same first name, and the right one when the whole name is said', () => {
    expect(found('Tell Yiu to sleep.')).toEqual(['Yiu Bay=Yiu']);
    expect(found('Tell Yiu Ash to sleep.')).toEqual(['Yiu Ash=Yiu Ash']);
  });

  it('leaves everyday words alone unless they are written like a name', () => {
    for (const text of ['He is ill.', 'Did it rain?', 'You are kind.', 'Do I know you?', 'I gave it to them.', 'Rain! Come here!']) expect(found(text), text).toEqual([]);
    expect(found('Do you like He?')).toEqual(['He=He']);
    expect(found('Did Rain sleep well?')).toEqual(['Rain=Rain']);
    expect(found('I gave fire to Ash.')).toEqual(['Ash=Ash']);
    expect(found('Ask To Ash.')).toEqual(['To Ash=To Ash']);
    // A word that players use when they ask something is one of them, too.
    expect(found('look at the ash', (w) => w === 'ash')).toEqual([]);
    expect(found('Look at Ash.', (w) => w === 'ash')).toEqual(['Ash=Ash']);
  });

  it('nobody new is called by such a word', () => {
    expect(['He', 'You', 'I', 'To'].filter(fitsAsName)).toEqual([]);
  });
});

describe('R7 what the voice says about itself, turned round', () => {
  it.each([
    ['I am lonely.', 'you are lonely'], ['I made you.', 'you made me'], ["I'm a teacher", "you're a teacher"], ['My house is big.', 'your house is big'],
    ['I know you are there.', 'you know I am there'], ['We live in the sky', 'you live in the sky'], ['I was tired', 'you were tired'],
  ])('%s', (text, turned) => expect(turnedRound(text)).toBe(turned));
  it.each(['Are you there?', 'Go home.', 'I am tired, but I will stay.', 'I', 'The sea is big.'])('leaves "%s"', (text) => expect(turnedRound(text)).toBeNull());
});

describe('R7 things as people name them', () => {
  it.each([
    ['fish', 1, 'a fish'], ['fish', 3, 'three fish'], ['wood', 2, 'two pieces of wood'], ['stone_knife', 1, 'a stone knife'], ['axe', 1, 'an axe'], ['basket', 4, 'four baskets'], ['roots', 40, 'many roots'],
  ])('%s, %i', (thing, count, text) => expect(thingText(thing, count)).toBe(text));
});
