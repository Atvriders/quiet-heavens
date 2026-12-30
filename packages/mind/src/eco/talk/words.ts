import { TICKS_PER_DAY, WONDERS, thingText, type ActionKind, type DeathCause, type Deed, type Moment, type NamedId, type WonderId } from '@qh/contracts';
import { doingText, listOf, numberWord } from '../../facts.js';

/**
 * C-MATTERS: true facts in the words people use, for the slots of the written lines. Everything here is a piece of a
 * sentence without its full stop: {did} follows "I", {event} is a whole small sentence, {when} is a time.
 */

type Phrase = readonly [past: string, base: string];
/** "I <past>.", "I will <base>." */
const ACT: Record<ActionKind, Phrase> = {
  MOVE: ['walked a good way', 'walk'], WANDER: ['walked about', 'walk about'], EXPLORE: ['looked around', 'look around'], CLIMB: ['climbed up high', 'climb up there'],
  CROSS: ['crossed the river', 'cross the river'], FLEE: ['ran for my life', 'run'], MIGRATE: ['moved to a new place', 'look for a new place'],
  DRINK: ['drank', 'drink'], EAT: ['ate', 'eat'], SLEEP: ['slept', 'sleep'], REST: ['rested', 'rest'], SIT: ['sat for a while', 'sit for a while'], WARM: ['warmed myself', 'warm myself'],
  FORAGE: ['looked for food', 'look for food'], HUNT: ['went hunting', 'go hunting'], FISH: ['went fishing', 'go fishing'], PLANT: ['put seed in the ground', 'put seed in the ground'],
  TEND: ['tended the grain', 'tend the grain'], HARVEST: ['brought in the grain', 'bring in the grain'], HERD: ['minded the animals', 'mind the animals'], COOK: ['cooked', 'cook'],
  GATHER_WOOD: ['gathered wood', 'get wood'], GATHER_STONE: ['picked up stones', 'get stones'], GATHER_REEDS: ['cut reeds', 'cut reeds'], GATHER_CLAY: ['dug clay', 'dig clay'],
  CRAFT: ['worked on my tools', 'make something'], BUILD: ['worked on a building', 'build'], REPAIR: ['mended what was broken', 'mend what is broken'], MAKE_FIRE: ['made a fire', 'make a fire'],
  TEND_FIRE: ['kept the fire going', 'keep the fire going'], CARVE: ['carved', 'carve something'], WRITE: ['wrote', 'write it down'], READ: ['read the old marks', 'read'],
  TALK: ['talked', 'talk'], TEACH: ['taught', 'teach'], TELL_STORY: ['told a story', 'tell it to the others'], PLAY: ['played', 'play'], CARE: ['looked after somebody', 'look after somebody'],
  COURT: ['spent time with somebody', 'spend time with somebody'], BOND: ['made a promise', 'make a promise'], MOURN: ['mourned', 'mourn'], BURY: ['buried our dead', 'bury our dead'],
  PRAY: ['prayed', 'pray'], WORSHIP: ['prayed with the others', 'pray with the others'], OFFER: ['left a gift', 'leave a gift'], PREACH: ['told people about the voice', 'tell people about you'],
  PROPHESY: ['said what would come', 'say what will come'], OBSERVE_SKY: ['watched the sky', 'watch the sky'], INSPECT: ['took a close look at something', 'take a close look'],
  BREAK: ['broke something', 'break something'], LOOK_REFLECTION: ['looked at myself in the water', 'look into the water'], SIT_BY_WATER: ['sat by the water', 'sit by the water'], DIG: ['dug', 'dig'],
  ARGUE: ['quarrelled', 'quarrel'], FIGHT: ['fought', 'fight'], THROW_STONE: ['threw stones', 'throw stones'], DEFEND: ['stood up for somebody', 'stand up for somebody'],
  INCITE: ['talked the others into anger', 'talk to the others'], JOIN_MOB: ['stood in the crowd', 'stand in the crowd'], MARK_DOOR: ['marked a door', 'mark a door'], BURN: ['burned something', 'burn something'],
  COPY: ['copied the old words', 'copy the old words'], CHECK_COPY: ['checked a copy of the old words', 'check the old words'],
};
/** The same with somebody: "talked with Bay" */
const WITH: Partial<Record<ActionKind, readonly [past: string, base: string]>> = {
  TALK: ['talked with', 'talk to'], TEACH: ['taught', 'teach'], CARE: ['looked after', 'look after'], COURT: ['spent time with', 'spend time with'], BOND: ['made a promise to', 'make a promise to'],
  PLAY: ['played with', 'play with'], ARGUE: ['quarrelled with', 'quarrel with'], FIGHT: ['fought with', 'fight'], DEFEND: ['stood up for', 'stand up for'], TELL_STORY: ['told a story to', 'tell a story to'],
};
/** What was brought home: "caught three fish"; and with empty hands. */
const BROUGHT: Partial<Record<ActionKind, readonly [some: string, nothing: string]>> = {
  FISH: ['caught', 'went fishing and caught nothing'], HUNT: ['went hunting and brought home', 'went hunting and came home with nothing'], FORAGE: ['found', 'looked for food and found nothing'],
  HARVEST: ['brought in', 'went to the field for nothing'], HERD: ['got', 'minded the animals'], COOK: ['cooked', 'cooked'], GATHER_WOOD: ['fetched', 'looked for wood'], GATHER_STONE: ['picked up', 'looked for stones'],
  GATHER_REEDS: ['cut', 'cut reeds'], GATHER_CLAY: ['dug up', 'dug for clay'], CRAFT: ['made', 'worked on my tools'],
};
/** These say where they happen themselves. */
const PLACED = new Set<ActionKind>(['CROSS', 'SIT_BY_WATER', 'LOOK_REFLECTION', 'SLEEP', 'MIGRATE']);

export const namesOf = (who: readonly NamedId[]): string => listOf(who.map((w) => w.name));

/** "caught three fish by the river with Bay" */
export function didText(d: Deed): string {
  const who = d.with.slice(0, 2).map((w) => w.name);
  const paired = WITH[d.act];
  const brought = BROUGHT[d.act];
  let out: string;
  let withThem = who.length > 0 ? ` with ${listOf(who)}` : '';
  if (d.got && brought) out = d.got.count > 0 && d.got.thing ? `${brought[0]} ${thingText(d.got.thing, d.got.count)}` : brought[1];
  else if (paired && who.length > 0) [out, withThem] = [`${paired[0]} ${listOf(who)}`, ''];
  else out = ACT[d.act][0];
  return `${out}${d.where && !PLACED.has(d.act) ? ` ${d.where}` : ''}${withThem}`;
}
/** "go fishing", "look after Bay" */
export const doText = (act: ActionKind, who: string | null = null): string => (who && WITH[act] ? `${WITH[act]![1]} ${who}` : ACT[act][1]);
/** "fishing", "talking with Bay" */
export const doingWords = (act: ActionKind, who: string | null = null): string => doingText({ act, who });
/** "went fishing", as an answer to what became of a request */
export const deedText = (act: ActionKind, who: string | null = null): string => (who && WITH[act] ? `${WITH[act]![0]} ${who}` : ACT[act][0]);

type Craft = readonly [doing: string, to: string];
/** "making fire", "I learned to make fire" */
const DISCOVERY: Record<string, Craft> = {
  FIRE: ['making fire', 'make fire'], SHELTER: ['building shelters', 'build shelters'], COOKING: ['cooking food', 'cook food'], STONE_TOOLS: ['working stone', 'work stone'],
  SPEAR: ['making spears', 'make spears'], FISHING: ['fishing', 'catch fish'], BASKETRY: ['weaving baskets', 'weave baskets'], FARMING: ['growing grain', 'grow grain'], HUT: ['building huts', 'build huts'],
  POTTERY: ['shaping clay pots', 'shape clay pots'], DOMESTICATION: ['keeping animals', 'keep animals'], CARVING: ['carving figures', 'carve figures'], RAFT: ['making rafts', 'make rafts'],
  COUNTING: ['counting with marks', 'count with marks'], MEDICINE: ['healing with herbs', 'heal with herbs'], ASTRONOMY: ['reading the stars', 'read the stars'], WRITING: ['writing', 'write'],
  WEAVING: ['weaving cloth', 'weave cloth'], MASONRY: ['cutting stone', 'cut stone'], TOMBS: ['building tombs', 'build tombs'],
};
export const craftDoing = (d: string): string => DISCOVERY[d]?.[0] ?? 'that';
export const craftTo = (d: string): string => DISCOVERY[d]?.[1] ?? 'do that';

const BUILT: Record<string, string> = {
  fire_pit: 'a fire pit', lean_to: 'a shelter', hut: 'a hut', granary: 'a store for grain', temple: 'the temple', raft: 'a raft', ship: 'a ship', grave: 'a grave', cairn: 'a pile of stones',
  workbench: 'a bench to work at', loom: 'a loom', kiln: 'a kiln', shrine: 'a shrine', tomb: 'a tomb', dock: 'a landing for boats', field: 'a field', pen: 'a pen for the animals', stockade: 'a fence of poles',
  tablet: 'a tablet', stele: 'a standing stone', canal: 'a ditch for water', well: 'a well', high_house: 'a house on high ground',
};
const PREY: Record<string, string> = { deer: 'a deer', goat: 'a goat', wolf: 'a wolf' };
export function thingWord(thing: string | null, count: number | null = 1): string {
  if (!thing) return 'something';
  const key = thing.toLowerCase();
  if (DISCOVERY[thing]) return craftDoing(thing);
  if (WONDER[key]) return WONDER[key]![0];
  if (count === null || count === 1) return BUILT[key] ?? PREY[key] ?? thingText(thing);
  return thingText(thing, count);
}

/** the wonder as the voice's part of a deal: "First I go fishing, then I want to see the rain." */
const ASKED: Record<string, string> = {
  rain: 'the rain', storm: 'the storm', calm: 'the calm sky', dry_spell: 'the dry days', dark_noon: 'the dark at noon', guiding_light: 'the light in the night', rainbow: 'the rainbow',
  spring: 'the new spring', dry_way: 'the way through the water', high_water: 'the great water', low_water: 'the end of the great water', bless_harvest: 'the rich harvest', plenty: 'the full bushes',
  wonder_tree: 'the tree with the fruit', call_herd: 'the herd', turn_wolves: 'the end of the wolves', lightning: 'the lightning', quake: 'the shaking ground', heal: 'the healing', bless_child: 'the child',
  open_eyes: 'the new knowledge', dream: 'the dream', shield: 'your protection',
};
export const askedWonder = (wonder: string): string => ASKED[wonder] ?? 'your part of it';

/** the wonder as a thing, and as something that happened */
const WONDER: Record<string, readonly [thing: string, happened: string]> = {
  rain: ['the rain out of a clear sky', 'it rained out of a clear sky'], storm: ['the storm out of a quiet sky', 'a storm came out of a quiet sky'], calm: ['the end of the storm', 'the storm stopped all at once'], dry_spell: ['the dry time', 'the clouds went away and stayed away'],
  dark_noon: ['the dark at noon', 'the sun went dark at noon'], guiding_light: ['the light in the night', 'a light stood still in the night sky'], rainbow: ['the colours in the sky', 'the colours stood over the whole land'],
  spring: ['the water out of dry ground', 'water came out of dry ground'], dry_way: ['the way through the water', 'the water stood aside and left a way'], high_water: ['the great water', 'the sea came over the land'],
  low_water: ['the water going back', 'the water turned and went back'], bless_harvest: ['the heavy harvest', 'the fields came in heavy'], plenty: ['the night when all fruit was ripe', 'everything was ripe overnight'],
  wonder_tree: ['the tree that stood in fruit', 'a tree stood in fruit where none had been'], call_herd: ['the animals that came to us', 'the animals came to us and were not afraid'],
  turn_wolves: ['the wolves that turned away', 'the wolves got up and went away'], lightning: ['the lightning without a storm', 'lightning struck without a storm'], quake: ['the shaking ground', 'the ground moved under our feet'],
  heal: ['the healing', 'somebody was made well'], bless_child: ['the promise of a child', 'we were promised a child'], open_eyes: ['the day I suddenly knew how', 'I suddenly knew how it is done'],
  dream: ['the dream that was more than a dream', 'I had a dream that was more than a dream'], shield: ['the thing that stood around me', 'something stood around me and nothing could hurt me'],
};
void (WONDERS satisfies Record<WonderId, unknown>);

const CAUSE: Record<DeathCause, readonly [of: string, died: string]> = {
  starvation: ['of hunger', 'starved'], dehydration: ['of thirst', 'died of thirst'], exposure: ['of the cold', 'froze to death'], injury: ['of a wound', 'died of a wound'], illness: ['of a sickness', 'died of a sickness'],
  old_age: ['of old age', 'died of old age'], violence: ['by the hands of others', 'was killed'], drowning: ['in the water', 'drowned'],
};
export const causeOf = (cause: string | null): string => CAUSE[cause as DeathCause]?.[0] ?? 'and nobody knows why';

/** Something that happened, as a small sentence in the words of `me`: "Bay and I quarrelled", "Rowan built a hut". */
export function momentText(m: Moment, me: string, to: 'voice' | 'neighbour' = 'voice'): string {
  const [first, second] = m.who.map((w) => w.name);
  const who = first ?? 'somebody';
  const thing = thingWord(m.thing, m.count);
  // News is about somebody else: the first one in it did it.
  const news = m.part === 'saw' && first !== undefined && !['wonder', 'flood', 'sign', 'storm', 'death'].includes(m.kind);
  const pair = (verb: string): string => (news ? `${who} and ${second ?? 'somebody'} ${verb}` : `${who} and I ${verb}`);
  const by = (theirs: string, mine: string): string => (news ? `${who} ${theirs}` : `I ${mine}`);
  void me;
  switch (m.kind) {
    case 'born': return 'I was born';
    case 'birth': return news ? `${who} had a child, ${second ?? 'a small one'}` : `${who} was born`;
    case 'death': return `${who} ${CAUSE[m.thing as DeathCause]?.[1] ?? 'died'}`;
    case 'bond': return pair('became partners');
    case 'argued': return pair('quarrelled');
    case 'made_up': return pair('made up');
    case 'fought': return pair('came to blows');
    case 'friends': return pair('became friends');
    case 'rivals': return pair('fell out');
    case 'fed': return `I gave ${who} ${thing}`;
    case 'fed_me': return `${who} gave me ${thing}`;
    case 'taught': return `I taught ${who} to ${craftTo(m.thing ?? '')}`;
    case 'taught_me': return `${who} taught me to ${craftTo(m.thing ?? '')}`;
    case 'learned': return by(`found out how to ${craftTo(m.thing ?? '')}`, `learned to ${craftTo(m.thing ?? '')}`);
    case 'built': return by(`built ${thing}`, `built ${thing}`);
    case 'made': return by(`made ${thing}`, `made ${thing}`);
    case 'wrote': return by('wrote something down', 'wrote something down');
    case 'fished': return `I caught ${thing}`;
    case 'hunted': return `I brought down ${PREY[m.thing ?? ''] ?? 'an animal'}`;
    case 'missed': return m.thing === 'fish' ? 'the fish did not bite' : `${PREY[m.thing ?? ''] ?? 'an animal'} got away from me`;
    case 'cooked': return `I cooked ${thing}`;
    case 'courted': return `I spent an evening with ${who}`;
    case 'cared': return `I looked after ${who}`;
    case 'cared_for_me': return `${who} looked after me`;
    case 'buried': return `we buried ${who}`;
    case 'traded': return `I got ${thing} from ${who}`;
    case 'climbed': return 'I climbed up high';
    case 'explored': return m.where ? `I found my way to a new place ${m.where}` : 'I saw a new place';
    case 'crossed': return 'I crossed the river';
    case 'moved': return 'we moved to a new place';
    case 'lost_home': return 'I lost my home';
    case 'ill': return 'I fell ill';
    case 'well_again': return 'I got well again';
    case 'hunger': return 'I went hungry';
    case 'cold': return 'I nearly froze';
    case 'storm': return 'the storm came';
    case 'drought': return 'the rain stayed away';
    case 'flood': return 'the great water came';
    case 'aboard': return 'I found a place the water could not reach';
    case 'turned_away': return m.part === 'got' ? `${who} sent me away from the door` : `I sent ${who} away from the door`;
    case 'voice': return to === 'neighbour' ? 'I heard the voice for the first time' : 'I heard you for the first time';
    case 'wonder': return m.thing === 'heal' && first ? `${who} was made well` : WONDER[m.thing ?? '']?.[1] ?? 'we saw a wonder';
    case 'prayer': return 'I prayed';
    case 'answered': return 'my prayer was answered';
    case 'kept': return to === 'neighbour' ? 'the voice kept its word' : 'you kept your word';
    case 'broken': return to === 'neighbour' ? 'the voice did not keep its word' : 'you did not keep your word';
    case 'came_true': return to === 'neighbour' ? 'what the voice had foretold came true' : 'what I had foretold came true';
    case 'sign': return `I saw the shape${m.thing ? ` ${SIGHT[m.thing] ?? ''}`.trimEnd() : ''}`;
    case 'prophecy': return by('said what would come', 'said what would come');
    case 'preached': return m.part === 'got'
      ? `${who} told us about ${to === 'neighbour' ? 'the voice' : 'you'}`
      : `I told the others about ${to === 'neighbour' ? 'the voice' : 'you'}`;
    case 'mob': return m.part === 'got' ? 'the crowd came for me' : m.part === 'did' ? `I stood in the crowd against ${who}` : `a crowd came for ${who}`;
    case 'rescued': return m.part === 'got' ? `${who} pulled me out of the crowd` : m.part === 'did' ? `I pulled ${who} out of the crowd` : `${second ?? 'somebody'} pulled ${who} out of the crowd`;
    case 'story': return m.part === 'got' ? `${who} told me a story` : `I told ${who} a story`;
    case 'split': return 'we left and became a people of our own';
    case 'visitor': return 'a stranger came to us';
    case 'errand': {
      const asked = to === 'neighbour' ? 'the voice' : 'you';
      return m.count === 0 ? `I could not do what ${asked} asked` : `I did what ${asked} asked`;
    }
  }
}
/** where a sign was seen (the event's `where`) */
const SIGHT: Record<string, string> = { sky: 'in the sky', riverbed: 'in the river bed', summit: 'up on the summit' };
export const sightWords = (where: string | null): string => SIGHT[where ?? ''] ?? 'where I did not expect it';

const YEAR = 120;
/** "today", "yesterday", "four days ago", "a season ago", "two winters ago" */
export function whenText(now: number, tick: number): string {
  const day = (t: number): number => Math.floor((t + 36) / TICKS_PER_DAY);
  const ago = Math.max(0, day(now) - day(tick));
  if (ago === 0) return 'today';
  if (ago === 1) return 'yesterday';
  if (ago <= 12) return `${numberWord(ago)} days ago`;
  if (ago < 25) return 'some time ago';
  if (ago < 50) return 'a season ago';
  if (ago < YEAR - 15) return `${numberWord(Math.max(2, Math.round(ago / 30)))} seasons ago`;
  const winters = Math.max(1, Math.round(ago / YEAR));
  return winters === 1 ? 'a winter ago' : `${numberWord(winters)} winters ago`;
}

/** good to be, or not so good; the words with it and without it */
const NATURE: Record<string, readonly [is: string, good: boolean, without: string, goodWithout: boolean]> = {
  curiosity: ['curious', true, 'set in old ways', false], diligence: ['hard-working', true, 'a little lazy', false], sociability: ['friendly', true, 'quiet', true], empathy: ['kind', true, 'hard', false],
  anxiety: ['easily worried', false, 'calm', true], pride: ['proud', false, 'modest', true], courage: ['brave', true, 'timid', false],
};
/** "kind but timid", from their two strongest traits; null for somebody without any strong ones */
export function natureText(nature: readonly string[]): string | null {
  const words = nature.slice(0, 2).flatMap((n) => {
    const row = NATURE[n.replace(/^-/, '')];
    return row ? [n.startsWith('-') ? ([row[2], row[3]] as const) : ([row[0], row[1]] as const)] : [];
  });
  const [a, b] = words;
  if (!a) return null;
  return b ? `${a[0]} ${a[1] === b[1] ? 'and' : 'but'} ${b[0]}` : a[0];
}
/** What a word for somebody's nature asks about: "lazy" is the lack of diligence. */
const ADJECTIVES: ReadonlyArray<readonly [words: string, trait: string]> = [
  ['kind nice gentle caring loving generous helpful warm sweet good-hearted compassionate good', 'empathy'], ['cruel mean cold-hearted selfish heartless bad evil unkind greedy', '-empathy'],
  ['brave courageous bold fearless strong tough', 'courage'], ['coward cowardly timid fearful weak', '-courage'],
  ['curious smart clever wise intelligent bright interested', 'curiosity'], ['boring dull stupid dumb foolish', '-curiosity'],
  ['hardworking hard-working diligent reliable busy industrious', 'diligence'], ['lazy idle', '-diligence'],
  ['friendly sociable talkative outgoing funny cheerful loud', 'sociability'], ['shy quiet silent withdrawn', '-sociability'],
  ['anxious nervous worried jumpy restless', 'anxiety'], ['calm patient relaxed peaceful', '-anxiety'],
  ['proud arrogant stubborn vain ambitious', 'pride'], ['humble modest', '-pride'],
];
const BY_WORD = new Map(ADJECTIVES.flatMap(([words, trait]) => words.split(' ').map((w) => [w, trait] as const)));
/** "Are you brave?" -> { word: "brave", trait: "courage" } */
export function traitIn(words: readonly string[]): { word: string; trait: string } | null {
  for (let i = 0; i < words.length; i++) {
    const two = `${words[i]}-${words[i + 1] ?? ''}`;
    const word = BY_WORD.has(two) ? two : words[i]!;
    const trait = BY_WORD.get(word);
    if (trait) return { word, trait };
  }
  return null;
}
/** What somebody can look like: "You look tired." */
const MOODS: ReadonlyArray<readonly [mood: string, words: string]> = [
  ['sad', 'sad unhappy down upset depressed miserable gloomy crying worried troubled lost sorry heartbroken low bad terrible awful'], ['happy', 'happy glad cheerful smiling laughing joyful good great well content pleased'],
  ['angry', 'angry mad furious cross annoyed grumpy'], ['tired', 'tired exhausted sleepy weary weak'], ['hungry', 'hungry starving thin skinny'], ['thirsty', 'thirsty'], ['cold', 'cold freezing frozen'],
  ['ill', 'ill sick pale unwell feverish'], ['afraid', 'afraid scared frightened nervous anxious terrified'], ['lonely', 'lonely alone bored'],
];
const BY_MOOD = new Map(MOODS.flatMap(([mood, words]) => words.split(' ').map((w) => [w, mood] as const)));
export const moodIn = (word: string): string | null => BY_MOOD.get(word) ?? null;

/** Is that word true of somebody of this nature? */
export const isTrue = (nature: readonly string[], trait: string): 'yes' | 'no' | 'middle' => {
  const opposite = trait.startsWith('-') ? trait.slice(1) : `-${trait}`;
  return nature.includes(trait) ? 'yes' : nature.includes(opposite) ? 'no' : 'middle';
};

/** "some wood, an axe and a pot" */
export function thingsText(things: ReadonlyArray<{ thing: string; count: number }>): string {
  return listOf(things.slice(0, 3).map((t) => (t.count > 1 && !/^(?:a|the) /.test(t.thing) ? `some ${thingText(t.thing, 2).replace(/^two (?:pieces of |handfuls of |measures of |bundles of |lumps of |skins of )?/, '').replace(/^fruits$/, 'fruit')}` : thingText(t.thing))));
}
/** "My name is James." -> "James" */
export function nameIn(text: string): string | null {
  const m = /\b(?:my name is|my name's|i am called|call me|you (?:can|may) call me|the name is)\s+([\p{L}][\p{L}'-]{1,18})\b/iu.exec(text);
  return m && !/^(?:a|an|the|not|god|whatever|what|anything|by)$/i.test(m[1]!) ? m[1]!.charAt(0).toUpperCase() + m[1]!.slice(1) : null;
}
/** "Hi, I'm Theo.": a word nobody uses otherwise, written like a name */
export function introduced(text: string, isWord: (word: string) => boolean): string | null {
  const name = /\b(?:i am|i'm|this is|it's me,?)\s+(\p{Lu}[\p{Ll}'-]{1,18})\s*[.!]*$/iu.exec(text)?.[1];
  return name && /^\p{Lu}/u.test(name) && !isWord(name.toLowerCase()) ? name : null;
}

const NUMBER = new Map(['zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(' ')].flat().map((w, i) => [w, i] as const));
/** "2 + 2", "three times four", "what is 10 minus 3" */
export function sumIn(text: string): number | null {
  const t = text.toLowerCase().replace(/\bplus\b|\band\b/g, '+').replace(/\bminus\b|\bless\b/g, '-').replace(/\btimes\b|\bmultiplied by\b|\s+x\s+/g, '*').replace(/\bdivided by\b/g, '/').replace(/[a-z]+/g, (w) => (NUMBER.has(w) ? String(NUMBER.get(w)) : w));
  const m = /(\d{1,6})\s*([-+*/])\s*(\d{1,6})(?:\s*([-+*/])\s*(\d{1,6}))?/.exec(t);
  if (!m) return null;
  const [a, b, c] = [Number(m[1]), Number(m[3]), m[5] === undefined ? null : Number(m[5])];
  const calc = (x: number, op: string, y: number): number => (op === '+' ? x + y : op === '-' ? x - y : op === '*' ? x * y : y === 0 ? NaN : x / y);
  const first = c !== null && /[*/]/.test(m[4]!) && /[-+]/.test(m[2]!) ? calc(a, m[2]!, calc(b, m[4]!, c)) : calc(a, m[2]!, b);
  const out = c !== null && !(/[*/]/.test(m[4]!) && /[-+]/.test(m[2]!)) ? calc(first, m[4]!, c) : first;
  return Number.isFinite(out) ? out : null;
}
export { listOf, numberWord };
