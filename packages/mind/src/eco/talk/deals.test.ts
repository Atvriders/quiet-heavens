// LOCKED FILE (Quiet Heavens round 7, written by Claude 2026-12-29). Do not change it, make it pass.
// C-DEAL §1: "you do this, I do that". scripts/eco/locked-corpus.json holds its hash.
import { WONDERS } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { loadTalk } from './data.js';
import { dealIn } from './deals.js';
import { indexFor } from './talk.js';
import { factsOf, people } from './testing.js';
import { askedWonder } from './words.js';

const data = loadTalk();
const [parent] = people();
const talk = { ...factsOf(parent!), state: null };
const me = { id: parent!.persons[0]!.id, name: parent!.persons[0]!.name };
/** the friend stands for "Bay" */
const friend = talk.people.find((p) => p.tie === 'friend' && p.alive)!;
/** "they build rain": who begins, what the voice asks for, and the wonder it offers */
const read = (text: string): string | null => {
  const deal = dealIn(text.replaceAll('Bay', friend.name), talk, me, data, indexFor(data));
  if (!deal) return null;
  expect(Object.keys(WONDERS), text).toContain(deal.wonder);
  expect(data.matters.get(deal.ask)?.act ?? deal.ask, text).toBeTruthy();
  return `${deal.first} ${deal.ask.replace('ask.', '')}${deal.who === null ? '' : deal.who === friend.id ? ':Bay' : `:${deal.who}`} ${deal.wonder}`;
};

describe('C-DEAL: you do this, I do that', () => {
  it.each([
    ['If you build a hut, I will send rain.', 'they build rain'], ['Build me a temple and I will make it rain.', 'they temple rain'], ["I'll send you rain if you pray to me.", 'they pray rain'],
    ['Pray to me every day and I will heal your sick.', 'they pray heal'], ['Give me a gift and I will call the deer.', 'they offer call_herd'], ['First you go fishing, then I will send the rain.', 'they fish rain'],
    ["If you teach Bay to fish, I'll give you a spring.", 'they teach:Bay spring'], ['Climb the mountain and I will show you a light.', 'they climb guiding_light'],
    ['If you gather wood today, I will keep the wolves away.', 'they wood turn_wolves'], ['I will bless your harvest if you preach about me.', 'they preach bless_harvest'],
    ['if you go fishing i will send rain', 'they fish rain'], ['Go fishing. Then I will send you rain.', 'they fish rain'],
  ])('they begin: %s', (text, what) => expect(read(text)).toBe(what));

  it.each([
    ['If I send rain, will you build a hut?', 'voice build rain'], ['When I make it rain, will you leave me a gift?', 'voice offer rain'], ['I will heal you. In return, tell the others about me.', 'voice tell heal'],
    ['First I send rain, then you go and talk to Bay.', 'voice talk:Bay rain'], ['If I send rain, will you build me a temple?', 'voice temple rain'], ['Would you build a hut if I sent you rain?', 'voice build rain'],
  ])('the voice begins: %s', (text, what) => expect(read(text)).toBe(what));

  it.each([
    'Do this for me and I will do something for you.', 'If you are good, I will be good to you.', // nothing that can be counted on
    'If you are hungry, go fishing.', 'If you see Bay, tell them hello.', 'If it rains, stay inside.', 'If you pray, do you feel better?', 'If you build a boat, will you leave?', // only one side
    'I will send rain.', 'Will you build a hut?', 'Go fishing.', 'I sent you rain, and you prayed to me.', 'When I sent you rain, you prayed to me.', 'I will send rain. Go fishing.',
    'If you do not pray, I will send a storm.', 'Stop praying or I will send wolves.', 'Build me a temple or I will drown you all.', 'I will send the wolves if you pray.', // threats and harm
  ])('no deal: %s', (text) => expect(read(text)).toBeNull());

  it('every wonder has its word in a deal: "First I go fishing, then I want to see the rain."', () => {
    const words = Object.keys(WONDERS).map(askedWonder);
    expect(new Set(words).size).toBe(words.length);
    expect(words.filter((word) => !/^(the|your) [a-z ]+$/.test(word) || word === askedWonder('nothing of the kind'))).toEqual([]);
  });
});
