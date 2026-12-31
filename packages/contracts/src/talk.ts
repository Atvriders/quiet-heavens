import type { ActionKind, Sex, FactTie, DeathCause, LifeStage, Role } from './index.js';

/**
 * C-MATTERS (round 7): people who answer. When the voice speaks to somebody, or two people talk, an answer is about one
 * MATTER (the sea, yesterday, Bay, the storm) and one FACET of it (where, why, with whom). The simulation says what is true
 * (TalkFacts), packages/mind/src/eco/talk decides what to say, and every sentence is a written line.
 */

/** What can be asked about a matter. */
export const FACETS = ['what', 'who', 'where', 'when', 'why', 'how', 'much', 'feel', 'next', 'is', 'more', 'if'] as const;
export type Facet = (typeof FACETS)[number];

/** Something that happened in somebody's life. `did`: their own doing, `got`: it was done to them, `saw`: they were there or heard of it. */
export const MOMENT_KINDS = [
  'born', 'birth', 'death', 'bond', 'argued', 'made_up', 'fought', 'friends', 'rivals', 'fed', 'fed_me', 'taught', 'taught_me', 'learned',
  'built', 'made', 'wrote', 'fished', 'hunted', 'missed', 'cooked', 'courted', 'cared', 'cared_for_me', 'buried', 'traded', 'climbed',
  'explored', 'crossed', 'moved', 'lost_home', 'ill', 'well_again', 'hunger', 'cold', 'storm', 'drought', 'flood', 'aboard', 'turned_away',
  'voice', 'wonder', 'prayer', 'answered', 'kept', 'broken', 'came_true', 'sign', 'prophecy', 'preached', 'mob', 'rescued', 'story',
  'split', 'visitor', 'errand',
] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];

export interface NamedId {
  id: number;
  name: string;
}
export interface Moment {
  kind: MomentKind;
  tick: number;
  part: 'did' | 'got' | 'saw';
  /** whoever else was in it, the most important first */
  who: NamedId[];
  /** in the words people use: "by the river", "near the Elder Oak" */
  where: string | null;
  /** the thing in it, by its name in the program: 'fish', 'FIRE', 'wolf', 'hut', 'rain' */
  thing: string | null;
  count: number | null;
  /** 0 (forgotten tomorrow) to 10 (never forgotten) */
  weight: number;
}

/** C-QUARREL: what people fall out about. It is the `thing` of an 'argued' or 'fought' moment. */
export const QUARREL_CAUSES = ['food', 'love', 'work', 'voice'] as const;
export type QuarrelCause = (typeof QUARREL_CAUSES)[number];

export const REASONS = ['hunger', 'thirst', 'tired', 'cold', 'ill', 'lonely', 'afraid', 'plan', 'role', 'voice', 'asked', 'grief', 'love', 'habit', 'play'] as const;
/** why somebody did something */
export type Reason = (typeof REASONS)[number];

/** One kind of work on one day of their diary. */
export interface Deed {
  act: ActionKind;
  times: number;
  with: NamedId[];
  where: string | null;
  /** what they brought home: 'fish' and 3; count 0 when they came back with nothing */
  got: { thing: string; count: number } | null;
  why: Reason | null;
}
export interface DayKnown {
  /** days ago: 0 is today */
  ago: number;
  /** what they did most, at most four */
  did: Deed[];
  /** the one thing worth telling, if there was one */
  told: Moment | null;
}

/** What somebody knows about another person. */
export interface PersonKnown extends NamedId {
  tie: FactTie;
  alive: boolean;
  sex: Sex;
  age: number;
  stage: LifeStage;
  /** their strongest traits, strongest first; '-courage' is the lack of it */
  nature: string[];
  role: Role | null;
  /** what they do most: 'fishing' */
  work: string | null;
  /** can they see each other now? */
  near: boolean;
  /** where they are, in words; null when the speaker cannot know */
  where: string | null;
  /** what they are doing, only when near */
  doing: ActionKind | null;
  /** only what can be seen: ill, hungry, wounded, with child */
  ill: boolean;
  partner: string | null;
  children: string[];
  parents: string[];
  /** the speaker's own feeling, -100 to 100, and trust, 0 to 100 */
  liking: number;
  trust: number;
  /** the strongest thing between the two, and the latest one */
  because: Moment | null;
  latest: Moment | null;
  quarrel: Moment | null;
  /** C-QUARREL: true while a quarrel between these two is open */
  open?: boolean;
  death: { cause: DeathCause; tick: number } | null;
}

export interface VillageKnown {
  /** the people's name, and the village's when it has one of its own */
  people: string;
  village: string | null;
  count: number;
  children: number;
  houses: number;
  oldest: NamedId | null;
  newest: { who: NamedId; tick: number } | null;
  /** who leads, and how */
  leader: { who: NamedId; as: 'chief' | 'king' | 'elder' } | null;
  messenger: NamedId | null;
  healer: NamedId | null;
  priest: NamedId | null;
  prophet: NamedId | null;
  /** how many days the stores last; null when there are none */
  storeDays: number | null;
  /** the rules of the voice this person knows, as they know them */
  rules: string[];
  gods: string[];
  temple: boolean;
  /** what stands half built near their home, if anything */
  building?: string | null;
  /** which of the four voice works stand within 18 tiles of their home */
  stands?: string[];
  others: Array<{ name: string; met: boolean }>;
  /** what they can do as a people, and what nobody has found out yet */
  known: string[];
  /** the village's own news, newest first, at most eight */
  news: Moment[];
  /** how many winters since the people began */
  winters: number;
  /** who stands out among those this person knows: 'courage' the bravest, '-courage' the most fearful, 'hunting' the best at it */
  best: Array<{ what: string; who: NamedId; sex: 'F' | 'M' }>;
}

export interface WorldKnown {
  season: string;
  timeOfDay: string;
  sky: string;
  cold: boolean;
  /** days since the last rain */
  dryDays: number;
  /** wolves, deer, goats: how far the nearest are */
  animals: Record<string, 'near' | 'far' | 'none'>;
  /** the places with names, and whether this person has been there */
  places: Array<{ name: string; been: boolean; way: string }>;
  /** the nearest sea, forest, stones, deer ... they know of, seen from their home: "south of home" */
  around: Array<{ thing: string; way: string; far: 'here' | 'near' | 'far' }>;
  water: 'before' | 'during' | 'after' | null;
}

/** C-FORETOLD: what the voice can announce so that the world proves it right or wrong. `thing`: what they look out for; `came`: how they tell of it. */
export const FORETOLD = {
  rain: { thing: 'the rain', came: 'it rained' },
  storm: { thing: 'the storm', came: 'the storm came' },
  dry: { thing: 'the dry days', came: 'not a drop of rain fell' },
  dark: { thing: 'the darkness', came: 'it grew dark at noon' },
  light: { thing: 'the light', came: 'there was a light in the night' },
  rainbow: { thing: 'the rainbow', came: 'the rainbow came' },
  water: { thing: 'the great water', came: 'the great water came' },
  birth: { thing: 'the child', came: '{who} had a child' },
  death: { thing: 'the death', came: '{who} died' },
  wolves: { thing: 'the wolves', came: 'the wolves came' },
  herd: { thing: 'the herd', came: 'the herd came' },
} as const;
export type ForetoldKind = keyof typeof FORETOLD;
export interface ForetoldKnown {
  what: ForetoldKind;
  /** whose child or death */
  who: NamedId | null;
  /** when the voice said so, and until when it can still come true */
  tick: number;
  dueTick: number;
  status: 'open' | 'came' | 'not';
}

/** C-ERRAND §5: why somebody cannot do now what the voice asks for, as they say it. */
export const LACKS = {
  how: 'nobody ever showed me how', young: 'I am too young for that', tool: 'I have nothing to do it with', stuff: 'I would need things for it that I cannot find around here',
  game: 'there are no animals to hunt near here', fish: 'there are no fish near here', food: 'nothing grows around here that we could eat now', raw: 'there is nothing raw to cook', fire: 'no fire is burning',
  ripe: 'nothing is ripe yet', sown: 'nothing has been sown here', field: 'no field is waiting for seed', seed: 'we have no seed left', pen: 'we keep no animals here',
  site: 'there is nothing to build just now', whole: 'nothing here is broken', made: 'there is nothing left to make that I know how to make',
  holy: 'there is no holy place near here', gift: 'I have nothing to give', written: 'nothing is written down near here', pupil: 'there is nobody near who could learn something from me',
  cold: 'it is too cold to go that far', way: 'there is no way to get there', late: 'it is too late in the day to go that far',
} as const;
export type Lack = keyof typeof LACKS;

/** C-WORKS: what may be asked for, and in order what the people can offer for it, with the discoveries it needs. */
export const VOICE_WORKS = {
  temple: [
    { kind: 'temple', needs: ['MASONRY'] },
    { kind: 'shrine', needs: ['CARVING'] },
  ],
  shrine: [{ kind: 'shrine', needs: ['CARVING'] }],
  ship: [
    { kind: 'ship', needs: ['CARVING', 'RAFT'] },
    { kind: 'raft', needs: ['RAFT'] },
  ],
  raft: [{ kind: 'raft', needs: ['RAFT'] }],
} as const;
export type VoiceWork = keyof typeof VOICE_WORKS;

/** C-DEAL: what this person and the voice have agreed on. */
export interface DealKnown {
  act: ActionKind;
  who: string | null;
  /** the wonder that is the voice's part, as in WONDERS */
  wonder: string;
  /** who begins */
  first: 'they' | 'voice';
  /** their own part is done, and they wait for the voice */
  done: boolean;
  tick: number;
}

/** C-DEAL §5: how the last deal between them ended: both did their part, the voice never did its own, they could not do theirs, or it was called off */
export interface DealEnded extends Pick<DealKnown, 'act' | 'who' | 'wonder'> {
  ended: 'kept' | 'broken' | 'failed' | 'off';
  tick: number;
}

/** C-ADVICE: what somebody really has on their mind today and could ask the voice about: turn.advice_makeup and so on. */
export const DOUBTS = ['makeup', 'court', 'gift', 'teach', 'build', 'hunt', 'rest', 'explore'] as const;
export interface Doubt {
  what: (typeof DOUBTS)[number];
  who: NamedId | null;
  /** what they would teach: 'FIRE' */
  thing: string | null;
}

/** C-GOSSIP: what one of two people can tell the other. It goes with CONVERSE_SCENE as `payload.news` and never into a prompt. */
export interface NewsKnown {
  /** who tells it */
  teller: number;
  moment: Moment;
  /** the other one knows it already */
  known: boolean;
  /** how the other one feels about whoever it is about, -100 to 100; null when they do not know each other */
  liking: number | null;
}

export interface VoiceKnown {
  /** how often it has spoken to them, and when first and last */
  times: number;
  firstTick: number | null;
  lastTick: number | null;
  /** what it said, newest first, at most six, without questions */
  told: Array<{ text: string; tick: number }>;
  prayers: Array<{ text: string; tick: number; open: boolean }>;
  /** the wonders they saw, newest first */
  wonders: Moment[];
  promises: Array<{ text: string; status: 'open' | 'kept' | 'broken'; tick: number }>;
  /** what it announced, newest first, at most six; what this very message announces is the first and has the tick of now */
  foretold: ForetoldKnown[];
}

/** Everything a person can truthfully talk about at this moment. It goes with a request as `payload.talk` and never into a prompt. */
export interface TalkFacts {
  tick: number;
  /** their strongest traits, strongest first; '-courage' is the lack of it */
  nature: string[];
  /** made: the voice put them here grown up; born: they have a mother here */
  origin: 'made' | 'born';
  things: Array<{ thing: string; count: number }>;
  skills: Array<{ skill: string; level: number }>;
  /** who built the roof over them, when they know it */
  builder: NamedId | null;
  /** how the others stand to them, -100 to 100 */
  standing: number;
  /** what the voice asked for and they are about to do; `thing`: what they build for it, 'temple'; `step`: what has to be done for it first */
  errand: { act: ActionKind; who: string | null; thing: string | null; step: ActionKind | null } | null;
  /** what they could not do now if the voice asked for it, and why not */
  lacks: Array<{ act: ActionKind; lack: Lack }>;
  deal: DealKnown | null;
  /** missing: there never was one that ended */
  lastDeal?: DealEnded;
  /** at most three, the most pressing one first */
  doubts: Doubt[];
  days: DayKnown[];
  /** `dream`: the one that was sent to them in the last two days, as they would tell it: a whole sentence */
  night: { slept: boolean; dream: string | null };
  plans: Array<{ act: ActionKind; who: string | null; why: Reason | null }>;
  /** the strongest moments of their life, newest first, at most 24 */
  life: Moment[];
  /** whoever the message names, family, friends, rivals, leaders; at most 20 */
  people: PersonKnown[];
  village: VillageKnown;
  world: WorldKnown;
  voice: VoiceKnown;
  /** how the conversation stands; null when they have not talked yet */
  state: TalkState | null;
}

/** What a person keeps of a conversation. The engine writes it, the simulation only stores it. */
export interface TalkState {
  tick: number;
  /** what the last answer was about */
  matter: string;
  facet: Facet;
  state: string;
  /** the people it was about, newest first, at most three */
  who: number[];
  /** what happened, when it was about something that happened: enough to find it again */
  moment: { kind: MomentKind; tick: number } | null;
  /** the day it was about, as days ago; null for no day */
  day: number | null;
  /** what it was about, by name: a place, a strange word, the kind of relative they do not have */
  thing: string | null;
  /** a question of their own that waits for an answer, and whom it is about */
  waits: { turn: string; tick: number; who: number | null } | null;
  /** what was asked lately: "day.yesterday/what", newest first, at most twelve */
  asked: Array<{ about: string; tick: number }>;
  /** the voice's own name, if it told them one */
  name: string | null;
  /** what it told them about itself, turned round: "you live in the sky"; at most six */
  you: string[];
  /** words it explained: "airplane" -> "a bird made of metal"; at most twelve */
  words: Array<{ word: string; means: string }>;
  /** C-ATTITUDE: the cruel things it said that are not made good yet: how many, and when the last was; null when there are none */
  hurt: { times: number; tick: number } | null;
}

/** Something the voice asked for and this person agreed to do. The words are chosen when they agree, the simulation says them later. */
export interface ErrandAsked {
  act: ActionKind;
  /** a name of a person, place or thing, or null; with BUILD what they begin for the voice: 'temple' */
  target: string | null;
  /** tomorrow morning instead of now */
  later: boolean;
  /** what they do when they have reached the person: end a quarrel, or give them something to eat */
  then: 'peace' | 'gift' | null;
  /** what they tell the voice when it is done; {got} is what they brought ("three fish") */
  done: string;
  /** ... when it could not be done, and when something was missing for it; {why} is one of LACKS ("nothing is ripe yet") */
  failed: string;
  lacking: string;
}

/** What an Eco answer to the voice leaves behind, besides its words. AI answers have none of it. */
export interface TalkLeft {
  state: TalkState;
  errand: ErrandAsked | null;
  deal: DealAsked | null;
  /** C-ERRAND §6: the voice has taken back what it asked for, or its deal, and they leave it */
  off?: 'errand' | 'deal';
  /** the words for what this message announced: when it has come, and when it has not */
  foretold: { came: string; not: string } | null;
  /** C-ATTITUDE: how it felt to hear this message, from −0.9 (cruel) to 0.6 (warm) */
  tone: number;
}
/** A message at or below this tone hurts. */
export const CRUEL = -0.5;

/** "If I send rain, will you leave a gift?" — agreed. `done` and `failed` are about their own part. */
export interface DealAsked extends ErrandAsked {
  /** the wonder that is the voice's part, as in WONDERS */
  wonder: string;
  /** who begins */
  first: 'they' | 'voice';
  /** what they say when the voice has let the time go by, and when it has done its part after theirs */
  late: string;
  kept: string;
}

/** C-TALK-PAGE: what the page shows beside a conversation with one person. GET /api/worlds/:id/humans/:hid/talk */
export interface TalkView {
  humanId: number;
  /** what they are doing, or will do tomorrow, because the voice asked for it: "going fishing" */
  errand: { act: ActionKind; text: string; later: boolean } | null;
  /** the last thing they said was a question, and it is not a day old: "Yes." and "No." are good answers */
  waits: boolean;
  /** three to five things worth saying to this person now, first those about what was said last; each of them is understood */
  ask: string[];
  /** what the voice still owes them ("I will send you rain"), agreed on ("rain for building") or said would come ("the rain") */
  open: Array<{ kind: 'promise' | 'deal' | 'foretold'; text: string; sinceTick: number }>;
}

const REFLECTED: Record<string, string> = {
  i: 'you', me: 'you', my: 'your', mine: 'yours', myself: 'yourself', am: 'are', "i'm": "you're", "i've": "you've", "i'll": "you'll", "i'd": "you'd",
  you: 'me', your: 'my', yours: 'mine', yourself: 'myself', we: 'you', us: 'you', our: 'your', ours: 'yours',
};
/** "I am lonely" -> "you are lonely"; "I made you" -> "you made me". Null when it cannot be turned round safely. */
export function turnedRound(text: string): string | null {
  const words = text.trim().replace(/[.!…]+$/u, '').replace(/[\u2018\u2019]/g, "'").split(/\s+/);
  if (words.length < 2 || words.length > 14 || /[?,;:"]/.test(text)) return null;
  const first = words[0]!.toLowerCase();
  if (!/^(?:i|i'm|i've|i'll|i'd|my|we)$/.test(first)) return null;
  const out = words.map((word, i) => {
    const w = word.toLowerCase();
    if (w === 'was' && words[i - 1]?.toLowerCase() === 'i') return 'were';
    // "you" before a verb is somebody who does something: "I know you are there" -> "you know I am there"
    if (w === 'you' && /^(?:are|were|have|will|can|do|did|must|should|know|think|want|need|see|hear)$/i.test(words[i + 1] ?? '')) return 'I';
    if (/^(?:are|were)$/.test(w) && words[i - 1]?.toLowerCase() === 'you') return w === 'are' ? 'am' : 'was';
    return REFLECTED[w] ?? word;
  });
  return out.join(' ');
}

/** Things as people name them: one of it, and more than one. */
export const THING_WORDS: Readonly<Record<string, readonly [string, string]>> = {
  fish: ['a fish', 'fish'], meat: ['a piece of meat', 'pieces of meat'], roots: ['a root', 'roots'], berries: ['a handful of berries', 'handfuls of berries'],
  fruit: ['a fruit', 'fruits'], grain: ['a measure of grain', 'measures of grain'], wood: ['a piece of wood', 'pieces of wood'], stone: ['a stone', 'stones'],
  reeds: ['a bundle of reeds', 'bundles of reeds'], clay: ['a lump of clay', 'lumps of clay'], water: ['some water', 'skins of water'],
};
const COUNTED = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** "three fish", "a stone_knife" as "a stone knife", "many roots" */
export function thingText(thing: string, count = 1): string {
  const plain = thing.toLowerCase().replace(/_/g, ' ');
  const [one, more] = THING_WORDS[thing.toLowerCase()] ?? [`${/^[aeiou]/.test(plain) ? 'an' : 'a'} ${plain}`, /s$/.test(plain) ? plain : `${plain}s`];
  return count === 1 ? one : `${COUNTED[count] ?? 'many'} ${more}`;
}
