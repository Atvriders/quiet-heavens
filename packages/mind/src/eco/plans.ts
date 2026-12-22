import type { ActionKind, Discovery, Rng } from '@qh/contracts';
import type { EcoWorldView } from './types.js';

/**
 * C-DAYS §4 without a model: what somebody means to do today. The day of a curious person is not the day of a diligent
 * one, nor an elder's a child's; winter, rain and what they already carry count too. People follow these plans.
 */

type When = 'morning' | 'midday' | 'afternoon' | 'evening' | 'night';
export interface Intention { action: ActionKind; target: null; when: When; why: string }

const ORDER: readonly When[] = ['morning', 'midday', 'afternoon', 'evening', 'night'];
const WET: ReadonlySet<string> = new Set(['rain', 'storm', 'snow']);

interface Wish {
  action: ActionKind;
  when: readonly When[];
  /** How much each character wants it; whoever is not named wants it a little (1). */
  drawn: Partial<Record<string, number>>;
  /** 0 leaves it out today; anything else multiplies how much they want it. */
  today: (view: EcoWorldView) => number;
  why: readonly string[];
}

const holds = (view: EcoWorldView, item: string): number => view.carries?.[item] ?? 0;
const knows = (view: EcoWorldView, d: Discovery): boolean => view.known?.has(d) ?? false;
const grown = (view: EcoWorldView): boolean => view.stage === 'adult' || view.stage === 'elder';

const WISHES: readonly Wish[] = [
  {
    action: 'EXPLORE',
    when: ['morning'],
    drawn: { curious: 7, curious_proud: 6, brave: 5, proud_brave: 5, proud: 2, balanced: 2, quiet: 2, anxious: 0.2 },
    today: (v) => (v.season === 'winter' || WET.has(v.weather) || v.stage === 'elder' ? 0 : v.stage === 'adolescent' ? 1.5 : 1),
    why: [
      'there is ground here nobody has walked',
      'I want to see what is past the trees',
      'my feet want a long walk',
      'someone should know what is out there',
      'I will go further than I ever have',
      'the island is bigger than what we know of it',
    ],
  },
  {
    action: 'GATHER_WOOD',
    when: ['morning', 'midday'],
    drawn: { diligent: 5, anxious: 4, gentle_anxious: 3, brave: 2, balanced: 2 },
    today: (v) => (holds(v, 'wood') >= 6 ? 0 : v.season === 'winter' ? 2.5 : v.season === 'autumn' ? 1.8 : 1),
    why: [
      'there is never enough wood',
      'an armful now saves a walk in the dark',
      'wood first, then the rest of the day',
      'I feel easier with some wood laid by',
      'dry wood does not wait for anyone',
    ],
  },
  {
    action: 'GATHER_STONE',
    when: ['morning', 'midday'],
    drawn: { diligent: 3, proud: 3, curious_proud: 2, proud_brave: 2, brave: 2 },
    today: (v) => (holds(v, 'stone') >= 2 || v.stage === 'elder' ? 0 : v.season === 'winter' ? 0.5 : 1),
    why: [
      'a good stone is worth a long look',
      'I want a stone with an edge to it',
      'good stones do not come to you',
      'my hands know the right stone when they find it',
    ],
  },
  {
    action: 'FORAGE',
    when: ['morning', 'midday'],
    drawn: { gentle: 4, gentle_anxious: 4, anxious: 4, diligent: 3, sociable: 2, balanced: 2 },
    today: (v) => (v.season === 'autumn' ? 2 : 1),
    why: [
      'I want full hands before noon',
      'food first, while the morning is cool',
      'whoever comes first gets the best of it',
      'what I bring home, everyone can share',
      'I like to know there is something to eat tomorrow',
    ],
  },
  {
    action: 'CRAFT',
    when: ['midday', 'afternoon'],
    drawn: { diligent: 4, proud: 4, curious_proud: 4, proud_brave: 3, quiet: 3, curious: 2, balanced: 2 },
    today: (v) => (WET.has(v.weather) ? 2 : v.season === 'winter' ? 1.6 : 1),
    why: [
      'my hands want something to make',
      'I have an idea and two good hands',
      'I want to finish something today',
      'a thing you made yourself is worth more',
      'there must be a better way to do it',
    ],
  },
  {
    action: 'TALK',
    when: ['midday', 'afternoon'],
    drawn: { sociable: 8, gentle: 5, gentle_anxious: 3, balanced: 3, proud: 2, quiet: 0.3 },
    today: (v) => (v.stage === 'elder' ? 2 : 1),
    why: [
      'I want to hear how the others are',
      'a day without a word is a long day',
      'there is something I have been meaning to say',
      'company makes the work lighter',
      'I miss a good long talk',
    ],
  },
  {
    action: 'TEACH',
    when: ['afternoon'],
    drawn: { gentle: 3, sociable: 2, proud: 2, balanced: 2, diligent: 2 },
    today: (v) => (!grown(v) || (v.known?.size ?? 0) === 0 ? 0 : v.stage === 'elder' ? 4 : 0.7),
    why: [
      'what I know should not end with me',
      'someone should learn this from me',
      'I can show somebody how it is done',
      'what you know is only half yours until you pass it on',
    ],
  },
  {
    action: 'SIT_BY_WATER',
    when: ['midday', 'afternoon'],
    drawn: { quiet: 6, gentle: 2, gentle_anxious: 3, curious: 2, anxious: 2, balanced: 2 },
    today: (v) => (v.weather === 'storm' || v.season === 'winter' ? 0 : v.stage === 'elder' ? 2 : 1),
    why: [
      'the water is good company',
      'I think better beside the water',
      'I want an hour to myself',
      'nobody asks anything of me down by the water',
    ],
  },
  {
    action: 'OBSERVE_SKY',
    when: ['night'],
    drawn: { curious: 4, curious_proud: 3, quiet: 3, gentle: 1 },
    today: (v) => (v.weather !== 'clear' ? 0 : knows(v, 'ASTRONOMY') ? 2 : 0.7),
    why: [
      'I want to lie back and look up tonight',
      'I will stay up a little and watch the sky',
      'the night sky has not told me everything',
    ],
  },
  {
    action: 'HUNT',
    when: ['morning'],
    drawn: { brave: 6, proud_brave: 6, proud: 3, anxious: 0.2, gentle: 0.3, gentle_anxious: 0.1 },
    today: (v) => (v.stage === 'adult' && holds(v, 'spear') > 0 ? 1.5 : 0),
    why: ['my spear has been idle too long', 'meat for everyone, if I am quiet enough', 'I know where they come down to drink'],
  },
  {
    action: 'WORSHIP',
    when: ['evening'],
    drawn: {},
    today: (v) => (v.role === 'priest' ? 8 : 0),
    why: ['the holy place should not stand empty', 'I will say what must be said there'],
  },
  {
    action: 'PLAY',
    when: ['morning', 'afternoon'],
    drawn: {},
    today: (v) => (v.stage === 'child' ? 10 : 0),
    why: ['I am faster than everybody', 'somebody has to chase me', 'I want to run until I fall over', 'the grass is good for rolling'],
  },
];

/** What presses comes first, whoever they are. */
function pressing(view: EcoWorldView): Array<[ActionKind, readonly string[]]> {
  switch (view.need) {
    case 'hungry':
      return [['FORAGE', ['food comes first', 'my belly is louder than my head']]];
    case 'thirsty':
      return [['DRINK', ['water before anything else', 'my mouth is dry as sand']]];
    case 'tired':
      return [['REST', ['the body asks for rest', 'I will start slowly today']]];
    case 'cold':
      return holds(view, 'wood') < 2 && knows(view, 'FIRE')
        ? [['GATHER_WOOD', ['the fire must not die']], ['WARM', ['warmth before work']]]
        : [['WARM', ['I want to be warm before I do anything', 'warmth before work']]];
    case 'lonely':
      return [['TALK', ['it has been too quiet', 'a word with someone, before anything else']]];
    case 'afraid':
      return [['SIT', ['I would rather stay close to the others today']]];
    default:
      return [];
  }
}

export function intentionsFor(view: EcoWorldView, rng: Rng): Intention[] {
  const say = (why: readonly string[]) => why[Math.floor(rng.next() * why.length)]!;
  const out: Intention[] = pressing(view).map(([action, why]) => ({ action, target: null, when: 'morning', why: say(why) }));
  const wanted = WISHES.map((wish) => ({ wish, weight: (wish.drawn[view.profile] ?? 1) * wish.today(view) })).filter(
    (w) => w.weight > 0 && !out.some((i) => i.action === w.wish.action),
  );
  const total = out.length + (rng.next() < 0.6 ? 2 : 1) + (out.length === 0 && rng.next() < 0.4 ? 1 : 0);
  while (out.length < total && wanted.length > 0) {
    let left = rng.next() * wanted.reduce((sum, w) => sum + w.weight, 0);
    const at = Math.max(0, wanted.findIndex((w) => (left -= w.weight) < 0));
    const { wish } = wanted.splice(at, 1)[0]!;
    out.push({ action: wish.action, target: null, when: wish.when[Math.floor(rng.next() * wish.when.length)]!, why: say(wish.why) });
  }
  if (out.length === 0) out.push({ action: 'WANDER', target: null, when: 'morning', why: 'I will see what the day brings' });
  // what presses stays first; the wishes follow in the order of the day
  return out.sort((a, b) => ORDER.indexOf(a.when) - ORDER.indexOf(b.when));
}
