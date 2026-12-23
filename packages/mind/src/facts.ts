import type { ActionKind, Biome, FactTie, NamedPerson, PersonFacts, PlaceFacts } from '@qh/contracts';

/** C-ASK: the facts about a person (PersonFacts) in plain words, for the Eco answers and for the prompt of an AI model. */

const ONES = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen',
  'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** 34 -> "thirty-four"; whole numbers from 0 to 999. */
export function numberWord(n: number): string {
  if (n < 20) return ONES[n]!;
  if (n < 100) return `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ''}`;
  const rest = n % 100;
  return `${ONES[Math.floor(n / 100)]} hundred${rest ? ` and ${numberWord(rest)}` : ''}`;
}

/** "Tam", "Tam and Ivo", "Tam, Ivo and Nia", "Tam, Ivo, Nia and two more" */
export function listOf(names: readonly string[]): string {
  const shown = names.length > 3 ? [...names.slice(0, 3), `${numberWord(names.length - 3)} more`] : names;
  return shown.length < 2 ? (shown[0] ?? '') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}

const AT: Record<Biome, string> = {
  ocean: 'by the sea', shallows: 'by the sea', beach: 'on the beach', grass: 'in the open grass', forest: 'in the forest',
  dense_forest: 'deep in the forest', scrub: 'in the scrub', desert: 'in the dry land', hills: 'in the hills',
  mountain: 'on the mountain', peak: 'on the mountain top', river: 'by the river', ford: 'at the ford', lake: 'by the lake',
  marsh: 'in the marsh',
};

/** "in the forest, near the Elder Oak" */
export function hereText(at: PlaceFacts): string {
  return `${AT[at.biome]}${at.landmark ? `, near ${at.landmark}` : ''}`;
}

/** "in Naruvo", "near the Elder Oak" or "in the forest" */
export function homeText(home: PersonFacts['home']): string {
  if (home.village) return `in ${home.village}`;
  return home.landmark ? `near ${home.landmark}` : AT[home.biome];
}

/** What follows "I am …"; the second text when they do it with somebody, whose name comes after it. */
const DOING: Record<ActionKind, string | [string, string]> = {
  MOVE: 'walking', WANDER: 'walking about', EXPLORE: 'looking at places I have never been', CLIMB: 'climbing',
  CROSS: 'crossing the river', FLEE: 'running away', MIGRATE: 'looking for a better place to live',
  DRINK: 'drinking', EAT: 'eating', SLEEP: 'sleeping', REST: 'resting', SIT: 'sitting for a while', WARM: 'getting warm',
  FORAGE: 'looking for food', HUNT: 'hunting', FISH: 'fishing', PLANT: 'putting seed in the ground', TEND: 'tending the grain',
  HARVEST: 'bringing in the grain', HERD: 'minding the animals', COOK: 'cooking',
  GATHER_WOOD: 'gathering wood', GATHER_STONE: 'picking up stones', GATHER_REEDS: 'cutting reeds', GATHER_CLAY: 'digging clay',
  CRAFT: 'making something', BUILD: 'building', REPAIR: 'mending what is broken', MAKE_FIRE: 'making a fire', TEND_FIRE: 'feeding the fire',
  CARVE: 'carving', WRITE: 'writing', READ: 'reading',
  TALK: ['talking', 'talking with'], TEACH: ['teaching', 'teaching'], TELL_STORY: 'telling a story', PLAY: ['playing', 'playing with'],
  CARE: ['looking after somebody', 'looking after'], COURT: ['spending time with somebody', 'spending time with'],
  BOND: ['making a promise', 'making a promise to'], MOURN: 'mourning', BURY: 'burying the dead',
  PRAY: 'praying', WORSHIP: 'praying with the others', OFFER: 'leaving a gift', PREACH: 'telling people about the voice',
  PROPHESY: 'telling people what will come',
  OBSERVE_SKY: 'watching the sky', INSPECT: 'taking a close look at something', BREAK: 'breaking something',
  LOOK_REFLECTION: 'looking into the water', SIT_BY_WATER: 'sitting by the water', DIG: 'digging',
  ARGUE: ['arguing', 'arguing with'], FIGHT: ['fighting', 'fighting with'], THROW_STONE: 'throwing stones',
  DEFEND: ['standing up for somebody', 'standing up for'], INCITE: 'talking the others into anger', JOIN_MOB: 'standing in a crowd',
  MARK_DOOR: 'marking a door', BURN: 'burning something down', COPY: 'copying the old words', CHECK_COPY: 'checking a copy of the old words',
};

export function doingText(doing: NonNullable<PersonFacts['doing']>): string {
  const text = DOING[doing.act];
  if (typeof text === 'string') return text;
  return doing.who ? `${text[1]} ${doing.who}` : text[0];
}

const TIE: Partial<Record<FactTie, string>> = {
  known: 'someone you know a little', rival: 'someone you do not get along with', stranger: 'someone you have never met',
};

/** One line for an AI model, so that it does not have to invent what the simulation knows (P-REPLY). */
export function factsText(f: PersonFacts): string {
  const alive = (p: NamedPerson): string => `${p.name}${p.alive ? '' : ' (dead)'}`;
  // The living first, and at most eight names: some families are large.
  const all = (list: readonly NamedPerson[]): string => {
    const names = [...list].sort((a, b) => Number(b.alive) - Number(a.alive)).map(alive);
    return [...names.slice(0, 8), ...(names.length > 8 ? [`${numberWord(names.length - 8)} more`] : [])].join(', ');
  };
  const about = f.about.filter((p) => p.tie !== 'self').map((p) => `${alive(p)} is ${TIE[p.tie] ?? `your ${p.tie}`}${p.near ? ', and near you now' : ''}`);
  const extra: string[] = [];
  if (f.todayText !== undefined) extra.push(f.todayText ? `today you were ${f.todayText}` : 'today you did little worth naming');
  if (f.tomorrowText !== undefined) extra.push(f.tomorrowText ? `tomorrow you mean to be ${f.tomorrowText}` : 'you have no plan for tomorrow');
  if (f.ambitionText !== undefined) extra.push(f.ambitionText ? `you hope one day to be ${f.ambitionText}` : 'you have no settled ambition');
  if (f.fearText !== undefined) extra.push(f.fearText ? `you fear ${f.fearText}` : 'you can name no fear');
  if (f.eventText !== undefined) extra.push(f.eventText ? `what you remember most is: ${f.eventText}` : 'nothing important happened to your people lately');
  if (f.creatorToldText !== undefined) extra.push(f.creatorToldText ? `the voice last told you: "${f.creatorToldText}"` : 'the voice has not spoken to you before');
  if (f.teacherText !== undefined) extra.push(f.teacherText ? `your teacher was ${f.teacherText}` : 'nobody taught you what you know');
  if (f.occupation !== undefined) extra.push(f.occupation ? `your daily work is ${f.occupation}` : 'you have no settled work');
  if (f.skills && f.skills.length > 0) extra.push(`your skills: ${f.skills.join(', ')}`);
  if (f.dead !== undefined) extra.push(f.dead.length ? `your dead: ${f.dead.join(', ')}` : 'none of your close family has died');
  if (f.promise !== undefined) extra.push(f.promise ? `the voice made you this promise (${f.promise.status}): "${f.promise.text}"` : 'the voice has made you no promise');
  if (f.prediction !== undefined) extra.push(f.prediction ? `your last prophecy was ${f.prediction.status}: "${f.prediction.text}"` : 'you have never prophesied');
  if (f.belief) {
    const b = f.belief;
    extra.push(
      b.heardVoice
        ? `you have heard the voice; faith ${b.faith}, trust ${b.trust}${b.doubtReason ? `; your doubt says: ${b.doubtReason}` : ''}`
        : 'you have never heard the voice',
    );
  }
  const parts = [
    f.doing ? `you are ${doingText(f.doing).replace(' I have ', ' you have ')}` : 'you are between two tasks',
    `you live ${homeText(f.home)}, ${f.home.roof ? 'under a roof' : 'without a roof'}`,
    f.partner ? `your partner: ${alive(f.partner)}` : 'you have no partner',
    f.children.length ? `your children: ${all(f.children)}` : 'you have no children',
    ...(f.mother ? [`your mother: ${alive(f.mother)}`] : []),
    ...(f.father ? [`your father: ${alive(f.father)}`] : []),
    ...(f.siblings.length ? [`your brothers and sisters: ${all(f.siblings)}`] : []),
    ...(f.friends.length ? [`closest to you: ${f.friends.join(', ')}`] : []),
    `your people are ${f.peopleCount}`,
    ...(f.ill ? ['you are ill'] : []),
    ...(f.pregnant ? ['you are pregnant'] : []),
    ...about,
    ...extra,
  ];
  return `True at this moment, if it asks: ${parts.join('; ')}.`;
}
