import type { Season } from './time.js';

export const DISCOVERIES = ['FIRE', 'SHELTER', 'COOKING', 'STONE_TOOLS', 'SPEAR', 'FISHING', 'BASKETRY', 'FARMING', 'HUT',
  'POTTERY', 'DOMESTICATION', 'CARVING', 'RAFT', 'COUNTING', 'MEDICINE', 'ASTRONOMY', 'WRITING', 'WEAVING', 'MASONRY', 'TOMBS'] as const;
export type Discovery = (typeof DISCOVERIES)[number];

export const ITEM_KINDS = [
  'berries', 'fruit', 'grain', 'porridge', 'roots', 'meat', 'cooked_meat', 'fish', 'cooked_fish', 'eggs', 'milk',
  'wood', 'stone', 'flint', 'reeds', 'clay', 'pot', 'basket', 'stone_knife', 'axe', 'spear', 'cloak',
  'idol', 'figure', 'tablet', 'stele',
] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

export interface StoryView { id: number; originKind: 'creator_message' | 'commandment' | 'event' | 'prophecy';
  originalText: string; originTick: number; versions: Array<{ holderId: number; text: string; fidelity: number;
  generation: number; learnedTick: number; fromId: number | null; written: boolean }> }

export interface PeopleView { id: number; name: string; gloss: string; hue: number; foundedTick: number; parentId: number | null;
  population: number; faith: number; awareness: number; settlements: Array<{ id: number; name: string; x: number; y: number }>;
  intelligibility: Array<{ peopleId: number; value: number }>;
  /** P7.4: scaled down at rematerialization (total cap 300) */
  represented?: boolean;
  /** ext: r3 C-KINGDOM — set once this people has a kingdom and a king */
  kingdom?: { kingId: number; kingName: string | null; divineRight: boolean; foundedTick: number } | null }

export const DEITY_DOMAINS = ['river', 'sun', 'stone', 'sky', 'ancestor', 'voice'] as const;
export type DeityDomain = (typeof DEITY_DOMAINS)[number];

export interface DeityView { id: number; name: string; gloss: string; domain: DeityDomain; peopleId: number; bornTick: number }

export interface ProphecyView { id: number; claimantId: number; text: string; kind: 'rain_within' | 'drought_returns' | 'other' | 'rain_on';
  dueTick: number; deityId: number | 'creator' | null; resolved: boolean; fulfilled: boolean | null;
  // ext: r2 C-CONTEST
  exactDay?: boolean; contesterId?: number | null; witnessIds?: number[] }

/** ext: r2 C-PERSECUTION */
export interface Persecution { id: number; persecutorId: number; counterId: number | null; targets: number[];
  done: number[]; startedTick: number; endedTick: number | null;
  endReason: 'list_done' | 'persecutor_dead' | 'targets_gone' | 'timeout' | null }

export interface MobView { id: number; inciterId: number; targetId: number; memberIds: number[]; formedTick: number; active: boolean }

export interface SettlementView { id: number; peopleId: number; name: string; x: number; y: number }

export type PinKind = 'idol' | 'tomb' | 'temple' | 'stele' | 'ship' | 'tablet';
export interface PinView { id: number; kind: PinKind; label: string; x: number; y: number; year: number }

export const SEASONS_FOR_RULES: Season[] = ['spring', 'summer', 'autumn', 'winter'];

/** C-LEXICON: the 118 core concepts. */
export const CONCEPTS = [
  'WATER', 'FOOD', 'HERE', 'THERE', 'FIRE', 'SUN', 'MOON', 'STAR', 'SKY', 'RAIN', 'WIND', 'COLD', 'HOT', 'NIGHT', 'DAY', 'RIVER', 'TREE', 'STONE', 'EARTH', 'MOUNTAIN',
  'SEA', 'ANIMAL', 'DEER', 'GOAT', 'WOLF', 'FISH', 'BIRD', 'FRUIT', 'BERRY', 'GRAIN', 'MEAT', 'MOTHER', 'FATHER', 'CHILD', 'BROTHER', 'SISTER', 'MAN', 'WOMAN', 'FRIEND',
  'ENEMY', 'I', 'YOU', 'WE', 'THEY', 'YES', 'NO', 'GOOD', 'BAD', 'BIG', 'SMALL', 'MANY', 'ONE', 'TWO', 'THREE', 'COME', 'GO', 'EAT', 'DRINK', 'SLEEP',
  'LOOK', 'HEAR', 'SPEAK', 'MAKE', 'GIVE', 'TAKE', 'KNOW', 'THINK', 'WANT', 'FEAR', 'LOVE', 'ANGRY', 'SAD', 'HAPPY', 'HURT', 'DIE', 'LIVE', 'BORN', 'OLD',
  'YOUNG', 'HOUSE', 'PATH', 'HAND', 'EYE', 'HEART', 'NAME', 'VOICE', 'MAKER', 'SPIRIT', 'PRAY', 'GIFT', 'PROMISE', 'FORBIDDEN', 'TRUE', 'LIE', 'WHY', 'WHERE', 'WHO', 'WHAT',
  'WHEN', 'ALWAYS', 'NEVER', 'BEFORE', 'AFTER', 'WAIT', 'HELP', 'PLEASE', 'THANKS', 'SORRY', 'HUNGRY', 'THIRSTY', 'TIRED', 'SICK', 'DREAM', 'SIGN', 'MARK', 'CARVE', 'WRITE', 'GOD',
] as const;
export type Concept = (typeof CONCEPTS)[number];

/** C-LEXICON: 1–4 lowercase keywords per concept; no keyword maps to two concepts. */
export const CONCEPT_KEYWORDS: Record<Concept, string[]> = {
  WATER: ['water', 'drink-water', 'wet'],
  FOOD: ['food', 'eat-food', 'meal'],
  HERE: ['here', 'this-place'],
  THERE: ['there', 'that-place', 'far'],
  FIRE: ['fire', 'flame', 'burn'],
  SUN: ['sun', 'day-star', 'warmth-light'],
  MOON: ['moon', 'night-light'],
  STAR: ['star', 'sky-light'],
  SKY: ['sky', 'above', 'heaven'],
  RAIN: ['rain', 'falling-water', 'wet-sky'],
  WIND: ['wind', 'air-moving', 'breeze'],
  COLD: ['cold', 'chill', 'freeze'],
  HOT: ['hot', 'heat', 'burning-hot'],
  NIGHT: ['night', 'dark-time'],
  DAY: ['day', 'light-time'],
  RIVER: ['river', 'flowing-water', 'stream'],
  TREE: ['tree', 'wood-tree', 'trunk'],
  STONE: ['stone', 'rock'],
  EARTH: ['earth', 'soil', 'ground'],
  MOUNTAIN: ['mountain', 'high-hill', 'peak'],
  SEA: ['sea', 'great-water', 'salt-water'],
  ANIMAL: ['animal', 'beast', 'creature'],
  DEER: ['deer', 'antler-beast'],
  GOAT: ['goat', 'horn-beast'],
  WOLF: ['wolf', 'howler', 'dog-beast'],
  FISH: ['fish', 'water-beast'],
  BIRD: ['bird', 'flyer', 'wing-beast'],
  FRUIT: ['fruit', 'sweet-food', 'tree-food'],
  BERRY: ['berry', 'small-fruit', 'bush-food'],
  GRAIN: ['grain', 'seed-food', 'grass-seed'],
  MEAT: ['meat', 'flesh-food', 'kill-food'],
  MOTHER: ['mother', 'bearer', 'mama'],
  FATHER: ['father', 'sire', 'papa'],
  CHILD: ['child', 'young-one', 'little-one'],
  BROTHER: ['brother', 'male-sibling'],
  SISTER: ['sister', 'female-sibling'],
  MAN: ['man', 'male-person'],
  WOMAN: ['woman', 'female-person'],
  FRIEND: ['friend', 'dear-one', 'ally'],
  ENEMY: ['enemy', 'foe', 'foe-person'],
  I: ['i', 'me', 'myself'],
  YOU: ['you', 'yourself', 'thou'],
  WE: ['we', 'us', 'our-group'],
  THEY: ['they', 'them', 'others'],
  YES: ['yes', 'agree', 'true-word'],
  NO: ['no', 'refuse', 'not'],
  GOOD: ['good', 'well', 'right'],
  BAD: ['bad', 'wrong', 'ill'],
  BIG: ['big', 'large', 'great'],
  SMALL: ['small', 'little', 'tiny'],
  MANY: ['many', 'much', 'lots'],
  ONE: ['one', 'single', 'first-number'],
  TWO: ['two', 'pair', 'second-number'],
  THREE: ['three', 'third-number'],
  COME: ['come', 'approach', 'near-move'],
  GO: ['go', 'walk-away', 'depart'],
  EAT: ['eat', 'swallow', 'feed'],
  DRINK: ['drink', 'sip', 'swallow-water'],
  SLEEP: ['sleep', 'rest-dark', 'dream-sleep'],
  LOOK: ['look', 'see', 'watch'],
  HEAR: ['hear', 'listen', 'sound-catch'],
  SPEAK: ['speak', 'talk', 'say'],
  MAKE: ['make', 'build-thing', 'create'],
  GIVE: ['give', 'hand-over', 'offer-gift'],
  TAKE: ['take', 'seize', 'hold'],
  KNOW: ['know', 'understand', 'sure'],
  THINK: ['think', 'mind-work', 'ponder'],
  WANT: ['want', 'wish', 'desire'],
  FEAR: ['fear', 'afraid', 'dread'],
  LOVE: ['love', 'cherish', 'hold-dear'],
  ANGRY: ['angry', 'wrath', 'rage'],
  SAD: ['sad', 'sorrow', 'grief'],
  HAPPY: ['happy', 'joy', 'glad'],
  HURT: ['hurt', 'pain', 'wound'],
  DIE: ['die', 'death', 'end-life'],
  LIVE: ['live', 'alive', 'breathe'],
  BORN: ['born', 'birth', 'begin-life'],
  OLD: ['old', 'aged', 'ancient-one'],
  YOUNG: ['young', 'youthful', 'new-grown'],
  HOUSE: ['house', 'home', 'dwelling'],
  PATH: ['path', 'road', 'trail'],
  HAND: ['hand', 'fingers', 'grasp-hand'],
  EYE: ['eye', 'sight', 'see-organ'],
  HEART: ['heart', 'inner-self', 'spirit-core'],
  NAME: ['name', 'called', 'word-name'],
  VOICE: ['voice', 'sound-voice', 'speech-sound'],
  MAKER: ['maker', 'made', 'creator', 'voice-maker'],
  SPIRIT: ['spirit', 'soul', 'unseen-one'],
  PRAY: ['pray', 'beg-god', 'kneel-speak'],
  GIFT: ['gift', 'present', 'offering'],
  PROMISE: ['promise', 'oath', 'vow'],
  FORBIDDEN: ['forbidden', 'not-allowed', 'ban'],
  TRUE: ['true', 'real', 'so'],
  LIE: ['lie', 'false', 'deceive'],
  WHY: ['why', 'for-what', 'reason-question'],
  WHERE: ['where', 'what-place', 'place-question'],
  WHO: ['who', 'what-person', 'person-question'],
  WHAT: ['what', 'which-thing', 'thing-question'],
  WHEN: ['when', 'what-time', 'time-question'],
  ALWAYS: ['always', 'forever', 'all-times'],
  NEVER: ['never', 'not-ever', 'no-time'],
  BEFORE: ['before', 'earlier', 'past-time'],
  AFTER: ['after', 'later', 'future-time'],
  WAIT: ['wait', 'stay-here', 'patience'],
  HELP: ['help', 'aid', 'assist'],
  PLEASE: ['please', 'beg', 'kindly'],
  THANKS: ['thanks', 'grateful', 'thank-you'],
  SORRY: ['sorry', 'regret', 'forgive-me'],
  HUNGRY: ['hungry', 'need-food', 'empty-belly'],
  THIRSTY: ['thirsty', 'need-water', 'dry-throat'],
  TIRED: ['tired', 'weary', 'need-rest'],
  SICK: ['sick', 'ill-body', 'illness'],
  DREAM: ['dream', 'sleep-vision', 'night-mind'],
  SIGN: ['sign', 'omen', 'signal'],
  MARK: ['mark', 'symbol', 'drawn-sign'],
  CARVE: ['carve', 'cut-shape', 'shape-stone'],
  WRITE: ['write', 'mark-words', 'scribe'],
  GOD: ['god', 'deity', 'power-above'],
};
