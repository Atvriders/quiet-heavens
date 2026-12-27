// ext: r6 C-WONDERS. Every wonder stands in one table. The server checks requests against it, the page builds its
// buttons from it, the counter takes its names from it, Eco mode knows the sentences from it, and the tests walk through it.
import type { DeathCause } from './human.js';
import type { Biome } from './world.js';

/** ext: r6 C-FLOOD §10 — deaths from riseTick on that count as lost in the great water. */
export const WATER_DEATHS: readonly DeathCause[] = ['drowning', 'starvation', 'dehydration', 'exposure'];

export const WONDER_IDS = [
  'rain', 'calm', 'storm', 'dry_spell', 'dark_noon', 'guiding_light', 'rainbow',
  'spring', 'dry_way', 'high_water', 'low_water',
  'bless_harvest', 'plenty', 'wonder_tree', 'call_herd', 'turn_wolves', 'lightning', 'quake',
  'heal', 'bless_child', 'open_eyes', 'dream', 'shield',
] as const;
export type WonderId = (typeof WONDER_IDS)[number];

export const WONDER_GROUPS = ['sky', 'water', 'land', 'people'] as const;
export type WonderGroup = (typeof WONDER_GROUPS)[number];
export const WONDER_GROUP_LABELS: Record<WonderGroup, string> = { sky: 'Sky', water: 'Water', land: 'Land', people: 'People' };

export interface WonderDef {
  group: WonderGroup;
  /**
   * What the player picks first. `anyone`: the selected person or nobody; it then happens to the whole world, or to
   * whoever needs it most. `person`: somebody has to be picked. `tile`: a tile of land, given as x and y.
   */
  target: 'none' | 'anyone' | 'person' | 'tile';
  /** It works on a person's body or mind: refused under the vow "World, not people". */
  onPeople: boolean;
  /** It can kill or destroy: the page asks once more. */
  harsh: boolean;
  /** the button */
  label: string;
  /** the tooltip and the line on its card: what it really does */
  help: string;
  /**
   * Who sees it: every living person, those within WONDER_SIGHT_TILES of the place or person, or only the person.
   * With a person chosen for an `anyone` wonder it is those near them.
   */
  seen: 'all' | 'near' | 'one';
  /** The sentence people react to; {name} is the person it was done to. No other text may be used for it. */
  event: string;
  /** the Eco moment (REACT) for that sentence; it is in REACT_MOMENTS */
  moment: string;
  /** History and Ledger: "A wonder of {noun} was seen." or, when `seen` is `one`, "{name} was given {noun}." See `wonderOfNoun`. */
  noun: string;
}

/** How far people see a wonder whose `seen` is `near`. */
export const WONDER_SIGHT_TILES = 10;
/** At most this many people think about one wonder by a mind request; all others who saw it get a memory from the simulation. */
export const WONDER_MAX_REACTIONS = 12;

export const WONDERS: Record<WonderId, WonderDef> = {
  // ---- sky ----
  rain: { group: 'sky', target: 'anyone', onPeople: false, harsh: false, label: 'Rain', noun: 'rain', seen: 'all', moment: 'miracle',
    help: 'It rains tomorrow, whatever the sky looked like.', event: 'Rain came out of a clear sky.' },
  calm: { group: 'sky', target: 'anyone', onPeople: false, harsh: false, label: 'Calm', noun: 'calm', seen: 'all', moment: 'miracle',
    help: 'Today\'s storm or rain stops.', event: 'The storm stopped as if it had been told to.' },
  storm: { group: 'sky', target: 'none', onPeople: false, harsh: true, label: 'Storm', noun: 'storm', seen: 'all', moment: 'storm_called',
    help: 'A storm breaks at once and lasts until tomorrow night. It wears down roofs and fills the river.', event: 'A storm rose in one breath out of a quiet sky.' },
  dry_spell: { group: 'sky', target: 'none', onPeople: false, harsh: true, label: 'Dry spell', noun: 'drought', seen: 'all', moment: 'dry_spell',
    help: 'No rain for 30 days. Little grows, and the river sinks until its bed lies open.', event: 'The clouds went away and did not come back.' },
  dark_noon: { group: 'sky', target: 'none', onPeople: false, harsh: false, label: 'Dark noon', noun: 'darkness at noon', seen: 'all', moment: 'dark_noon',
    help: 'The next noon turns dark for three hours, and the stars come out, your sign among them.', event: 'The sun went dark in the middle of the day.' },
  guiding_light: { group: 'sky', target: 'tile', onPeople: false, harsh: false, label: 'Guiding light', noun: 'light', seen: 'all', moment: 'guiding_light',
    help: 'A light stands over this place for five nights. The curious walk there to see what is under it.', event: 'A light stood still in the night sky.' },
  rainbow: { group: 'sky', target: 'none', onPeople: false, harsh: false, label: 'Rainbow', noun: 'colours', seen: 'all', moment: 'rainbow',
    help: 'A rainbow stands over the island until evening. Whoever sees it feels lighter and less afraid.', event: 'A bow of colours stood over the whole land.' },
  // ---- water ----
  spring: { group: 'water', target: 'tile', onPeople: false, harsh: false, label: 'Spring', noun: 'water from dry ground', seen: 'near', moment: 'spring',
    help: 'Fresh water comes out of the ground here and never dries up.', event: 'Water came out of dry ground.' },
  dry_way: { group: 'water', target: 'anyone', onPeople: false, harsh: false, label: 'Dry way', noun: 'a way through the water', seen: 'near', moment: 'dry_way',
    help: 'For one day people can walk through the river. In a flood, a path opens from the chosen person to the nearest larger dry land.', event: 'The water stood aside and left a way through.' },
  high_water: { group: 'water', target: 'none', onPeople: false, harsh: true, label: 'Great water', noun: 'the great water', seen: 'all', moment: 'great_water',
    help: 'After the days you choose, the sea climbs over the land, stays, and goes back. Nobody is told unless you tell them.', event: 'The sea came over the land.' },
  low_water: { group: 'water', target: 'none', onPeople: false, harsh: false, label: 'Send the water back', noun: 'the water going back', seen: 'all', moment: 'water_falls',
    help: 'The water stops rising and leaves the land within three days.', event: 'The water turned and went back.' },
  // ---- land ----
  bless_harvest: { group: 'land', target: 'anyone', onPeople: false, harsh: false, label: 'Bless the harvest', noun: 'rich harvest', seen: 'all', moment: 'good_harvest',
    help: 'Fields give half as much again until the season ends.', event: 'The fields came in heavy this season.' },
  plenty: { group: 'land', target: 'tile', onPeople: false, harsh: false, label: 'Plenty', noun: 'plenty', seen: 'near', moment: 'plenty',
    help: 'Everything wild within 8 tiles is full again: berries, fruit, roots, grain, eggs and fish, even in winter.', event: 'Everything that can be eaten was ripe overnight.' },
  wonder_tree: { group: 'land', target: 'tile', onPeople: false, harsh: false, label: 'Winter fruit', noun: 'fruit out of season', seen: 'near', moment: 'wonder_tree',
    help: 'A tree stands here from now on and bears fruit in every season.', event: 'A tree stood in fruit where none had been.' },
  call_herd: { group: 'land', target: 'tile', onPeople: false, harsh: false, label: 'Call a herd', noun: 'tame animals', seen: 'near', moment: 'herd_comes',
    help: 'The nearest wild deer or goats come to this place. If none are left alive, a pair comes from nowhere.', event: 'The animals came down to us and were not afraid.' },
  turn_wolves: { group: 'land', target: 'none', onPeople: false, harsh: false, label: 'Turn the wolves', noun: 'wolves going away', seen: 'all', moment: 'wolves_turn',
    help: 'Every pack leaves the places where people live and stays away for 20 days.', event: 'The wolves got up and went away.' },
  lightning: { group: 'land', target: 'tile', onPeople: false, harsh: true, label: 'Lightning', noun: 'lightning without a storm', seen: 'near', moment: 'lightning',
    help: 'Lightning strikes this place. It sets fire to grass and wood, breaks a building and splits an idol. It never hits a person.', event: 'Lightning struck, and there was no storm.' },
  quake: { group: 'land', target: 'tile', onPeople: false, harsh: true, label: 'Shake the ground', noun: 'shaking ground', seen: 'near', moment: 'quake',
    help: 'The ground shakes within 10 tiles. Buildings are damaged, nobody is killed, and stone and clay come to light.', event: 'The ground moved under our feet.' },
  // ---- people ----
  heal: { group: 'people', target: 'anyone', onPeople: true, harsh: false, label: 'Heal', noun: 'healing', seen: 'near', moment: 'healing',
    help: 'The chosen person is well at once. With nobody chosen, somebody who is ill.', event: '{name} was made well.' },
  bless_child: { group: 'people', target: 'person', onPeople: true, harsh: false, label: 'A child', noun: 'a child', seen: 'one', moment: 'child_promised',
    help: 'The chosen person and their partner will have a child, if their bodies allow it.', event: 'There is going to be a child.' },
  open_eyes: { group: 'people', target: 'person', onPeople: true, harsh: false, label: 'Open their eyes', noun: 'sudden knowledge', seen: 'one', moment: 'eyes_opened',
    help: 'The chosen person understands the next thing they were close to: fire, baskets, clay, writing.', event: 'It was suddenly plain how it is done.' },
  dream: { group: 'people', target: 'person', onPeople: true, harsh: false, label: 'A dream', noun: 'a dream', seen: 'one', moment: 'dream_sent',
    help: 'You choose a picture, and the person dreams it tonight. A dream shows; it does not command.', event: 'A dream came that did not feel like a dream.' },
  shield: { group: 'people', target: 'person', onPeople: true, harsh: false, label: 'Shield', noun: 'a shield', seen: 'one', moment: 'shielded',
    help: 'For ten days no illness, no stone and no cold can harm the chosen person.', event: 'Something stood around me, and nothing could hurt.' },
};

/** The wonder that a sentence of the history speaks of. Older worlds wrote the id itself: "A wonder of bless_harvest was seen." */
export function wonderOfNoun(noun: string): WonderId | null {
  return WONDER_IDS.find((id) => WONDERS[id].noun === noun || id === noun) ?? null;
}

/** What a dream can show (kind `dream`). */
export const DREAM_PICTURES = ['high_ground', 'rising_water', 'ship', 'sign_place', 'lost_one', 'peace'] as const;
export type DreamPicture = (typeof DREAM_PICTURES)[number];
/** `label`: the choice on the page. `text`: the memory (kind `dream`); {name} is the dead person they miss most. */
export const DREAMS: Record<DreamPicture, { label: string; text: string }> = {
  high_ground: { label: 'The high ground', text: 'I stood on the highest ground in my dream, and everybody I know was coming up to me.' },
  rising_water: { label: 'Rising water', text: 'In my dream the sea came up past the houses, and it did not stop.' },
  ship: { label: 'A ship on dry land', text: 'I dreamed of a ship standing on dry land, and people carrying food into it.' },
  sign_place: { label: 'Where your sign is', text: 'I dreamed of a shape, and I knew where to look for it.' },
  lost_one: { label: 'Somebody they lost', text: '{name} sat beside me in my dream and was not in pain.' },
  peace: { label: 'A quiet night', text: 'I dreamed that nothing was wrong, and I woke up without fear.' },
};

/** Body of POST /api/worlds/:id/miracles and argument of `Sim.performWonder`. Fields a wonder doesn't use are left out. */
export interface WonderRequest {
  kind: WonderId;
  targetId?: number | null;
  x?: number;
  y?: number;
  /** high_water */
  size?: FloodSize;
  /** high_water: days until the water starts to rise, one of FLOOD_WAIT_DAYS */
  waitDays?: number;
  /** dream */
  picture?: DreamPicture;
}

/** Why a wonder is refused. `status` is the HTTP status, `message` the sentence for the player. */
export const WONDER_REFUSALS = {
  vow_no_wonders: { status: 403, message: 'You vowed: no wonders.' },
  vow_world_not_people: { status: 409, message: 'You vowed: world, not people.' },
  bad_kind: { status: 400, message: 'Unknown wonder.' },
  needs_person: { status: 400, message: 'Choose a person first.' },
  needs_place: { status: 400, message: 'Choose a place on land first.' },
  bad_choice: { status: 400, message: 'That choice does not exist.' },
  place_taken: { status: 409, message: 'Something already stands there. Choose another place.' },
  not_possible: { status: 409, message: 'That cannot happen for this person now.' },
  flood_running: { status: 409, message: 'The great water has already been called.' },
  no_flood: { status: 409, message: 'There is no great water to send back.' },
} as const;
export type WonderRefusal = keyof typeof WONDER_REFUSALS;

// ---- C-COUNTER: what the Creator did, counted by kind ----

/** Everything that counts: each wonder, a moved sign, the making of the Herald, each of its ideas. Messages do not count. */
export const INTERVENTION_ACTS = [...WONDER_IDS, 'sign', 'herald', 'herald_idea'] as const;
export type InterventionAct = (typeof INTERVENTION_ACTS)[number];
export const ACT_LABELS: Record<InterventionAct, string> = {
  ...(Object.fromEntries(WONDER_IDS.map((id) => [id, WONDERS[id].label])) as Record<WonderId, string>),
  sign: 'Moved a sign', herald: 'Made the Herald', herald_idea: 'Sent an idea',
};

export interface InterventionCount { act: InterventionAct; count: number; firstTick: number | null; lastTick: number | null }
export interface InterventionTally {
  /** the same number as `interventions` in WorldSummary and StatsView */
  total: number;
  /** all INTERVENTION_ACTS in that order, those with 0 too */
  acts: InterventionCount[];
  /** total minus the sum of `acts`: done before the counter knew kinds, and not to be found in the Ledger */
  uncounted: number;
  lastTick: number | null;
}
/** One act and what came of it. */
export interface InterventionRow {
  /** its row in the Ledger */
  seq: number;
  tick: number;
  act: InterventionAct;
  /** one sentence: "Rain, for Ash." */
  summary: string;
  target: { id: number; name: string; alive: boolean } | null;
  place: { x: number; y: number } | null;
  /** how many people saw it; null when nobody counted (acts from before version 2.1) */
  witnesses: number | null;
  prayersAnswered: number;
  promisesKept: number;
  /** the world's faith, 0–100, just before and ten days later; null when not known or not yet */
  faithBefore: number | null;
  faithAfter10d: number | null;
}
/** GET /api/worlds/:id/interventions?before=<seq>&limit=<1–200, 50>: newest first. */
export interface InterventionsView { tally: InterventionTally; rows: InterventionRow[]; more: boolean }

// ---- C-FLOOD: the great water ----

/**
 * `share`: how much of the land is under water at the crest, counted in tiles from the lowest up.
 * The numbers were chosen by playing grown worlds: the largest one kills about a quarter to a half of a big village that isn't warned.
 */
export const FLOOD_SIZES = {
  shores: { label: 'The shores', help: 'About a third of the land, for a few days. The meadow stays dry.', share: 0.35, riseDays: 3, highDays: 6, fallDays: 3 },
  lowlands: { label: 'The lowlands', help: 'Two thirds of the land. Low villages have to leave.', share: 0.7, riseDays: 4, highDays: 8, fallDays: 5 },
  great: { label: 'Everything but the heights', help: 'Every village goes under. Only the highest ground stays dry.', share: 0.94, riseDays: 5, highDays: 12, fallDays: 6 },
} as const;
export type FloodSize = keyof typeof FLOOD_SIZES;
export const FLOOD_WAIT_DAYS = [10, 40, 120] as const;
export const FLOOD_PHASES = ['waiting', 'rising', 'high', 'falling'] as const;
export type FloodPhase = (typeof FLOOD_PHASES)[number];

/** In DynamicSnapshot and `delta`; null when there is no great water. */
export interface FloodView {
  size: FloodSize;
  phase: FloodPhase;
  /** ticks at which it was called, starts to rise, is highest, starts to fall, is gone */
  calledTick: number; riseTick: number; highTick: number; fallTick: number; endTick: number;
  /** Height of the water now, on the scale of StaticMap.elevation; −1 while no land is covered. See `underWater`. */
  level: number;
  /** its height at the crest */
  crest: number;
  /** tiles that stay passable although they lie under water (kind `dry_way`) */
  way: Array<[number, number]>;
  /** how many of the living know of it */
  warned: number;
  /** where the living are now, and how many the water has killed (from riseTick on: WATER_DEATHS) */
  counts: { aboard: number; inside: number; high: number; home: number; lost: number };
}
/** In DynamicSnapshot and `delta` for 60 days after the water: land up to `crest` was covered, and wild plants there grow twice as fast. */
export interface SiltView { crest: number; untilTick: number }
/** These are water already, and `elevation` holds a depth there. Everything else is land. */
export const FLOOD_WATER_BIOMES: readonly Biome[] = ['ocean', 'shallows', 'lake', 'river', 'ford'];
/** Land is under water when it isn't higher than the water. `elevation` is a byte of StaticMap.elevation. Ask only for land (FLOOD_WATER_BIOMES). */
export function underWater(elevation: number, level: number): boolean {
  return elevation <= level;
}

/** GET /api/worlds/:id/flood/estimate?size=: what the page shows before the player confirms. Counted now, from the real world; nothing in it is a forecast. */
export interface FloodEstimate {
  size: FloodSize;
  days: { rise: number; high: number; fall: number };
  /** height of the water at the crest, for `underWater` */
  crest: number;
  /** tiles of land that stay dry at the crest */
  dryTiles: number;
  villages: Array<{ id: number; name: string; people: number; underWater: boolean;
    /** steps on foot from its centre to land that stays dry; null when no path leads there */
    stepsToDryLand: number | null }>;
  /** whole days that all stored and carried food would last if everybody ate only that */
  foodDays: number;
  /** who can be taken in now: 30 a ship, 40 a high house, only finished ones */
  places: { ships: number; houses: number };
  people: number;
  /** how many of them already know */
  warned: number;
}

// ---- C-REFUGE: preparing for it ----

/** DECIDE `great_water`: what somebody does who has heard of it. Only options they can carry out are offered. */
export const GREAT_WATER_CHOICES = ['build_ship', 'build_house', 'carry_up', 'stay'] as const;
export type GreatWaterChoice = (typeof GREAT_WATER_CHOICES)[number];
/** DECIDE `door_rule`: whom the owner of a finished ship or high house lets in. */
export const DOOR_RULES = ['everyone', 'own_people', 'same_belief', 'helpers'] as const;
export type DoorRule = (typeof DOOR_RULES)[number];
export const DOOR_RULE_LABELS: Record<DoorRule, string> = {
  everyone: 'Everyone may come in', own_people: 'Only their own people', same_belief: 'Only those who believe as they do', helpers: 'Only those who helped to build it',
};
export const HIGH_HOUSE_CAPACITY = 40;
/** units of food a ship or a high house can hold */
export const REFUGE_STORE = 240;
/** In StructureView, on finished great ships and high houses. */
export interface RefugeView {
  rule: DoorRule;
  ownerId: number | null;
  /** ids of the people on board or inside */
  inside: number[];
  capacity: number;
  /** how many were sent away from the door */
  turnedAway: number;
}
/**
 * ext: r6 C-ECO-R6 — what people react to around a great water, besides the wonders themselves. `event` is the only sentence that may be used
 * for it ({name}: the other person); Eco mode knows the moment by it. `side`: it happened to them, or it was their own doing.
 */
export const WATER_MOMENTS = {
  warning: { moment: 'water_warning', side: null, event: '{name} said that a great water is coming.' },
  home_lost: { moment: 'home_lost', side: 'to_me', event: 'The water took your home.' },
  came_aboard: { moment: 'came_aboard', side: 'to_me', event: 'You went aboard the great ship.' },
  let_in: { moment: 'let_in', side: 'to_me', event: 'The door of the high house was opened for you.' },
  turned_away: { moment: 'turned_away', side: 'to_me', event: '{name} sent you away from the door.' },
  sent_away: { moment: 'turned_away', side: 'by_me', event: 'You sent {name} away from the door.' },
  land_back: { moment: 'land_back', side: null, event: 'The great water has gone, and the land is dry again.' },
} as const satisfies Record<string, { moment: string; side: 'to_me' | 'by_me' | null; event: string }>;
/** ext: r6 — what the history says about it; the Eco chronicle reads exactly these sentences ({count} is a number, also 1). */
export const WATER_HISTORY = {
  came: 'The great water came over the land.',
  gone: 'The great water went back, and it had taken {count} of the people.',
  spared: 'The great water went back, and nobody was lost.',
  house: 'A high house was finished on high ground.',
  landed: 'The great ship came to rest on dry land.',
  door: '{name} kept the door shut for {count} of those who came.',
} as const;
/** ext: r6 C-ECO-R6 — what the great water is to somebody: they know that it comes, it stands over the land, it went back less than 30 days ago. */
export type WaterTime = 'before' | 'during' | 'after';

/** How somebody came to know of the great water. */
export type WarnedBy = 'voice' | 'dream' | 'idea' | 'person' | 'sight';
/** In HumanDetail: what somebody knows of the great water and has decided to do. `sure` is from 0 to 1. */
export interface WarnedView { by: WarnedBy; fromId: number | null; sure: number; choice: GreatWaterChoice | null }
