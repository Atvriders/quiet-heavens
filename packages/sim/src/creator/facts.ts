import { BIOMES, TICKS_PER_DAY, clipText, type ActionKind, type FactTie, type NamedPerson, type Needs, type PersonFacts, type PlaceFacts, type Role, type Skill } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { humanById } from '../core/humansIndex.js';
import { SETTLEMENT_FOUND_DISTANCE, UNNAMED_SETTLEMENT } from '../groups/peoples.js';
import { foodUnits } from '../humans/items.js';
import { kinOf } from '../humans/life.js';
import type { Human } from '../humans/model.js';
import { regardBetween, regardsFrom, tieBetween } from '../social/relationships.js';
import { latestPromiseFor } from './promises.js';
import { PRAYER_PATIENCE_DAYS } from './prayers.js';

/** C-ASK: what is true about a person when the Creator speaks to them. It only reads the world. */

/** From this affinity on somebody is a friend, and from this one down they are not. */
const FRIEND = 30;
const RIVAL = -20;
/** A roof this near to where they live is theirs to sleep under. */
const ROOF_REACH = 6;
/** The same distances as in the prompt's place and people nearby. */
const LANDMARK_REACH = 10;
const IN_SIGHT = 6;

const far = (a: { x: number; y: number }, x: number, y: number): number => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

export const AT_TEXT: Record<string, string> = {
  ocean: 'by the sea', shallows: 'by the sea', beach: 'on the beach', grass: 'in the open grass', forest: 'in the forest',
  dense_forest: 'deep in the forest', scrub: 'in the scrub', desert: 'in the dry land', hills: 'in the hills',
  mountain: 'on the mountain', peak: 'on the mountain top', river: 'by the river', ford: 'at the ford', lake: 'by the lake',
  marsh: 'in the marsh',
};

const ACTION_PHRASE: Partial<Record<ActionKind, string>> = {
  EXPLORE: 'looking at new places', CLIMB: 'climbing', CROSS: 'crossing the river', MIGRATE: 'looking for a better place',
  DRINK: 'drinking', EAT: 'eating', WARM: 'getting warm', FORAGE: 'looking for food', HUNT: 'hunting', FISH: 'fishing',
  PLANT: 'putting seed in the ground', TEND: 'tending the grain', HARVEST: 'bringing in the grain', HERD: 'minding the animals',
  COOK: 'cooking', GATHER_WOOD: 'gathering wood', GATHER_STONE: 'picking up stones', GATHER_REEDS: 'cutting reeds',
  GATHER_CLAY: 'digging clay', CRAFT: 'making something', BUILD: 'building', REPAIR: 'mending what is broken',
  MAKE_FIRE: 'making a fire', TEND_FIRE: 'feeding the fire', CARVE: 'carving', WRITE: 'writing', READ: 'reading',
  TALK: 'talking with people', TEACH: 'teaching', TELL_STORY: 'telling a story', PLAY: 'playing', CARE: 'looking after somebody',
  COURT: 'spending time with somebody', BOND: 'making a promise', MOURN: 'mourning', BURY: 'burying the dead', PRAY: 'praying',
  WORSHIP: 'praying with others', OFFER: 'leaving a gift', PREACH: 'telling people about the voice', PROPHESY: 'speaking of what will come',
  OBSERVE_SKY: 'watching the sky', INSPECT: 'looking closely at something', BREAK: 'breaking something', DIG: 'digging',
  LOOK_REFLECTION: 'looking into the water', SIT_BY_WATER: 'sitting by the water', ARGUE: 'arguing', FIGHT: 'fighting',
  THROW_STONE: 'throwing stones', DEFEND: 'standing up for somebody', INCITE: 'rousing a crowd', JOIN_MOB: 'standing in a crowd',
  MARK_DOOR: 'marking a door', BURN: 'burning something', COPY: 'copying old words', CHECK_COPY: 'checking a copy',
};

export const SKILL_WORD: Record<Skill, string> = {
  foraging: 'gathering food', hunting: 'hunting', fishing: 'fishing', building: 'building', crafting: 'crafting',
  farming: 'growing grain', carving: 'carving', healing: 'healing the sick', speaking: 'speaking for my people',
};
const ROLE_WORD: Record<Role, string> = {
  messenger: 'carrying words between people', chief: 'leading my people', king: 'ruling my people', priest: 'keeping the rites',
  prophet: 'speaking what is to come', elder: 'guiding the young', healer: 'healing the sick', carver: 'carving figures',
  ferryman: 'carrying people across the water', farmer: 'growing grain', hunter: 'hunting for meat',
};
const ROLE_AMBITION: Record<Role, string> = {
  messenger: 'a messenger whose words are trusted', chief: 'a chief who keeps the peace', king: 'a king whose people prosper',
  priest: 'a priest who keeps the rites true', prophet: 'a prophet whose words come true', elder: 'an elder whose counsel is kept',
  healer: 'a healer who mends every hurt', carver: 'a carver whose figures are remembered', ferryman: 'a ferryman who never loses a soul',
  farmer: 'a farmer whose fields are full', hunter: 'a hunter who feeds the people',
};
const DISCOVERY_PHRASE: Record<string, string> = {
  FIRE: 'making fire', SHELTER: 'building shelters', COOKING: 'cooking food', STONE_TOOLS: 'working stone', SPEAR: 'making spears',
  FISHING: 'fishing', BASKETRY: 'weaving baskets', FARMING: 'growing grain', HUT: 'building huts', POTTERY: 'shaping clay pots',
  DOMESTICATION: 'keeping animals', CARVING: 'carving figures', RAFT: 'making rafts', COUNTING: 'counting marks',
  MEDICINE: 'healing with herbs', ASTRONOMY: 'reading the stars', WRITING: 'writing marks', WEAVING: 'weaving cloth',
  MASONRY: 'cutting stone', TOMBS: 'building tombs for the dead',
};

function actionPhrase(kind: ActionKind): string {
  return ACTION_PHRASE[kind] ?? kind.toLowerCase().replace(/_/g, ' ');
}

function listPhrase(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function wherePhrase(state: WorldState, o: Human): string {
  const settlement = state.settlements
    .filter((s) => s.name !== UNNAMED_SETTLEMENT && far(s, o.x, o.y) <= SETTLEMENT_FOUND_DISTANCE)
    .sort((a, b) => far(a, o.x, o.y) - far(b, o.x, o.y))[0];
  if (settlement && settlement.name !== state.people.find((p) => p.id === o.peopleId)?.name) return `in ${settlement.name}`;
  const place = placeFacts(state, o.x, o.y);
  return `${AT_TEXT[place.biome] ?? 'on the land'}${place.landmark ? `, near ${place.landmark}` : ''}`;
}

/** A sentence as the second half of one: "because the hungry are still hungry". Names and "I" keep their capital. */
function afterBecause(state: WorldState, sentence: string): string {
  const first = /^[\w-]+/.exec(sentence)?.[0] ?? '';
  return first === 'I' || state.humans.some((h) => h.name === first) ? sentence : sentence.charAt(0).toLowerCase() + sentence.slice(1);
}

function beliefFacts(state: WorldState, h: Human): NonNullable<PersonFacts['belief']> {
  const open = state.prayers.filter((p) => p.humanId === h.id && p.status === 'open');
  const unanswered = open.filter((p) => Math.floor((state.tick - p.tick) / TICKS_PER_DAY) >= PRAYER_PATIENCE_DAYS);
  const latest = [...unanswered].sort((a, b) => a.tick - b.tick).at(-1);
  const prayerReason = latest ? `you never answered when I asked: "${clipText(latest.text, 50)}"` : null;
  const doubt = h.belief.doubts.at(-1);
  // r7: "You have been silent when I called" only from somebody who has called. The others have simply not known the voice for long.
  const called = state.prayers.some((p) => p.humanId === h.id && p.status !== 'answered');
  const doubtReason =
    prayerReason ??
    (doubt ? afterBecause(state, doubt) : null) ??
    (h.belief.heardVoice && h.belief.trustInVoice < 0.35 ? (called ? 'you have been silent when I called' : 'I hardly know you yet') : null);
  return {
    heardVoice: h.belief.heardVoice,
    faith: Math.round(h.belief.faith * 10) / 10,
    trust: Math.round(h.belief.trustInVoice * 1000) / 1000,
    stance: Math.round(h.belief.stance * 1000) / 1000,
    doubtReason,
    unansweredPrayers: unanswered.length,
  };
}

export function placeFacts(state: WorldState, x: number, y: number): PlaceFacts {
  const near = (state.map?.landmarks ?? []).filter((l) => far(l, x, y) <= LANDMARK_REACH).sort((a, b) => far(a, x, y) - far(b, x, y))[0];
  return { biome: BIOMES[state.map!.biome[y * state.map!.size + x]!] ?? 'grass', landmark: near?.displayName ?? null };
}

export function tieTo(state: WorldState, h: Human, o: Human): FactTie {
  if (o.id === h.id) return 'self';
  const kin = kinOf(state, h, o);
  if (kin !== 'none' && kin !== 'grandparent') return kin;
  const regard = regardBetween(state, h.id, o.id);
  if (!regard) return 'stranger';
  if (regard.affinity <= RIVAL || tieBetween(state, h.id, o.id)?.bond === 'rival') return 'rival';
  return regard.affinity >= FRIEND ? 'friend' : 'known';
}

/** " are you fond of briar " */
const plain = (text: string): string => ` ${text.toLowerCase().replace(/\u2019/g, "'").replace(/'s\b/g, '').replace(/[^a-z0-9'-]+/g, ' ').trim()} `;

export const NEAREST: readonly FactTie[] = ['self', 'partner', 'child', 'parent', 'sibling', 'friend', 'rival', 'known', 'stranger'];

const LESSONS: readonly [RegExp, string][] = [
  [/\b(?:fire|flame)\b/, 'FIRE'], [/\bshelters?\b/, 'SHELTER'], [/\bcook/, 'COOKING'],
  [/\b(?:masonry|cut stone)\b/, 'MASONRY'], [/\b(?:stone|tools?|axe|knife)\b/, 'STONE_TOOLS'],
  [/\bspears?\b/, 'SPEAR'], [/\bfish/, 'FISHING'], [/\bbasket/, 'BASKETRY'],
  [/\b(?:farm|plant|grain|crop)/, 'FARMING'], [/\bhuts?\b/, 'HUT'], [/\b(?:pot|clay)/, 'POTTERY'],
  [/\b(?:tame|goat|animal|herd|domestic)/, 'DOMESTICATION'], [/\bcarv/, 'CARVING'], [/\brafts?\b/, 'RAFT'],
  [/\b(?:count|tally)/, 'COUNTING'], [/\b(?:medicin|heal|herb)/, 'MEDICINE'],
  [/\b(?:star|sky|astronom)/, 'ASTRONOMY'], [/\b(?:writ|read|mark)/, 'WRITING'],
  [/\b(?:weav|cloth)/, 'WEAVING'], [/\b(?:tomb|bury|grave)/, 'TOMBS'],
];

function teacherFor(state: WorldState, h: Human, message: string): string | null {
  const teachers = Object.entries(h.discoveryTeachers ?? {});
  const lesson = /\b(?:taught you|showed you|did you learn|told you how to) (.+)/.exec(plain(message).trim())?.[1];
  const specific = lesson && !/^(?:it|that|this|(?:to |how to )?do (?:it|this|that))$/.test(lesson);
  const skill = specific ? LESSONS.find(([pattern]) => pattern.test(lesson))?.[1] : undefined;
  const teacher = specific
    ? teachers.find(([key]) => key === skill)?.[1]
    : teachers.sort((a, b) => b[1].tick - a[1].tick)[0]?.[1];
  return teacher ? humanById(state, teacher.teacherId)?.name ?? null : null;
}

function rememberedEvent(state: WorldState, h: Human, message: string): string | null {
  // Public log participants are human IDs. Older entries have no kind.
  const important = /\b(?:remember|important|most)\b/i.test(message);
  const village = /\b(?:people|village|home|here)\b/i.test(message);
  const family = new Set([h.id, ...h.parents, ...h.children, h.partnerId]);
  let best = -1;
  let text = '';
  for (const event of state.publicLog) {
    const local = event.people.some((id) => family.has(id) || humanById(state, id)?.peopleId === h.peopleId);
    if (!event.text.trim() || (event.people.length && !local)) continue;
    const personal = event.people.some((id) => family.has(id));
    if (!village && event.people.length && !personal) continue;
    const major = /\b(?:born|died|death|rescued|founded|led a new people|fled|married)\b/i.test(event.text);
    const score = important ? (major ? 4 : event.kind ? 2 : 0) + Number(personal) : 0;
    if (score < best) continue;
    best = score;
    text = event.text;
  }
  return text ? clipText(text, 140) : null;
}

/** Everybody whose name is in the message, in that order. Of two people with one name: the living, then the closer one. */
export function namedIn(state: WorldState, h: Human, message: string): Array<{ who: Human; tie: FactTie }> {
  const said = plain(message);
  const found = new Map<string, { who: Human; tie: FactTie }>();
  for (const who of state.humans) {
    const name = plain(who.name);
    if (!said.includes(name)) continue;
    const tie = tieTo(state, h, who);
    const other = found.get(name);
    const better = !other || (who.alive !== other.who.alive ? who.alive : NEAREST.indexOf(tie) < NEAREST.indexOf(other.tie));
    if (better) found.set(name, { who, tie });
  }
  return [...found].sort(([a], [b]) => said.indexOf(a) - said.indexOf(b)).map(([, one]) => one);
}

export function factsFor(state: WorldState, h: Human, message: string): PersonFacts {
  const person = (id: number | null | undefined): NamedPerson | null => {
    const o = id === null || id === undefined ? undefined : humanById(state, id);
    return o ? { name: o.name, alive: o.alive } : null;
  };
  const parentId = (sex: Human['sex']): number | null =>
    h.parents.find((id) => id !== null && humanById(state, id)?.sex === sex) ?? null;
  const parent = (sex: Human['sex']): NamedPerson | null => person(parentId(sex));
  const others = regardsFrom(state, h.id).flatMap((r) => {
    const o = humanById(state, r.to);
    if (!o?.alive || o.id === h.id || kinOf(state, h, o) !== 'none') return [];
    return [{ name: o.name, id: o.id, affinity: r.affinity, familiarity: tieBetween(state, h.id, o.id)?.familiarity ?? 0 }];
  });
  const people = state.people.find((p) => p.id === h.peopleId);
  const village = state.settlements
    .filter((s) => s.peopleId === h.peopleId && far(s, h.homeX, h.homeY) <= SETTLEMENT_FOUND_DISTANCE)
    .sort((a, b) => far(a, h.homeX, h.homeY) - far(b, h.homeX, h.homeY))[0];
  const target = h.action?.target;
  const dayStart = Math.floor((state.tick + 36) / TICKS_PER_DAY) * TICKS_PER_DAY - 36;
  const todayCounts = new Map<ActionKind, number>();
  for (const a of h.recentActions) {
    if (a.tick < dayStart || ['MOVE', 'WANDER', 'SLEEP', 'SIT', 'REST'].includes(a.kind)) continue;
    todayCounts.set(a.kind, (todayCounts.get(a.kind) ?? 0) + 1);
  }
  const todayText = todayCounts.size
    ? listPhrase([...todayCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3).map(([k]) => actionPhrase(k)))
    : null;
  const remainingPlan = h.planSteps.filter((s) => s.fate !== 'done' && s.fate !== 'dropped');
  const tomorrowText = remainingPlan.length > 0 ? actionPhrase(remainingPlan[0]!.action) : null;
  const skills = Object.keys(h.skills) as Skill[];
  const topSkill = [...skills].sort((a, b) => h.skills[b] - h.skills[a] || a.localeCompare(b))[0];
  const ambitionText =
    topSkill && h.skills[topSkill] >= 15
      ? `known for my ${topSkill}`
      : h.roles.length > 0
        ? ROLE_AMBITION[h.roles[0]!]
        : h.knowledge.length > 0
          ? `known for ${DISCOVERY_PHRASE[h.knowledge[0]!] ?? 'my craft'}`
          : null;
  const occupation =
    h.roles.length > 0
      ? ROLE_WORD[h.roles[0]!]
      : topSkill && h.skills[topSkill] >= 5
        ? SKILL_WORD[topSkill]
        : h.knowledge.length > 0
          ? (DISCOVERY_PHRASE[h.knowledge[0]!] ?? null)
          : null;
  const skillList = [...skills]
    .filter((s) => h.skills[s] >= 5)
    .sort((a, b) => h.skills[b] - h.skills[a] || a.localeCompare(b))
    .slice(0, 3)
    .map((s) => SKILL_WORD[s]);
  const teacherText = teacherFor(state, h, message);
  const memory = rememberedEvent(state, h, message);
  const eventText = memory ? clipText(memory.replace(/\b[A-Z][A-Z_]{2,}\b/g, (key) => key.toLowerCase().replace(/_/g, ' ')), 140) : null;
  const heldStory = [...state.stories]
    .filter((s) =>
      (s.originKind === 'creator_message' || s.originKind === 'commandment') &&
      s.originalText !== message &&
      !s.originalText.trim().endsWith('?') &&
      s.versions.some((v) => v.holderId === h.id),
    )
    .sort((a, b) => a.originTick - b.originTick)
    .at(-1);
  const toldVersion = heldStory?.versions.filter((v) => v.holderId === h.id).at(-1);
  const creatorToldText = heldStory ? clipText(toldVersion?.text ?? heldStory.originalText, 140) : null;
  const latestProphecy = state.prophecies.filter((p) => p.claimantId === h.id).sort((a, b) => a.claimTick - b.claimTick).at(-1);
  const deadNames = [
    ...(h.parents.map((id) => (id === null ? undefined : humanById(state, id))).filter((o): o is Human => Boolean(o && !o.alive))),
    ...h.children.map((id) => humanById(state, id)).filter((o): o is Human => Boolean(o && !o.alive)),
    ...(h.partnerId === null ? [] : [humanById(state, h.partnerId)].filter((o): o is Human => Boolean(o && !o.alive))),
    ...state.humans.filter((o) => o.id !== h.id && !o.alive && kinOf(state, h, o) === 'sibling'),
  ].map((o) => o.name);
  const promise = latestPromiseFor(state, h.id);
  const kinWhere: NonNullable<PersonFacts['kinWhere']> = {};
  const placeKin = (key: keyof NonNullable<PersonFacts['kinWhere']>, id: number | null | undefined): void => {
    const o = id === null || id === undefined ? undefined : humanById(state, id);
    if (o?.alive) kinWhere[key] = wherePhrase(state, o);
  };
  const motherId = parentId('F');
  const fatherId = parentId('M');
  const livingChild = h.children.map((id) => humanById(state, id)).find((o) => o?.alive)?.id ?? null;
  const livingSibling = state.humans.find((o) => o.id !== h.id && o.alive && kinOf(state, h, o) === 'sibling')?.id ?? null;
  placeKin('mother', motherId);
  placeKin('father', fatherId);
  placeKin('parents', motherId ?? fatherId);
  placeKin('partner', h.partnerId);
  placeKin('child', livingChild);
  placeKin('children', livingChild);
  placeKin('siblings', livingSibling);
  placeKin('family', h.partnerId ?? motherId ?? fatherId ?? livingChild ?? livingSibling);
  const fearText = h.illUntilTick !== null && h.illUntilTick > state.tick
    ? 'sickness'
    : h.needs.satiety < 35
      ? 'hunger'
      : h.needs.hydration < 35
        ? 'thirst'
        : h.needs.warmth < 35
          ? 'the cold'
          : state.herds.some((x) => x.kind === 'wolf' && x.size > 0 && far(x, h.x, h.y) <= 12)
            ? 'wolves'
            : null;
  return {
    needs: Object.fromEntries(Object.entries(h.needs).map(([k, v]) => [k, Math.round(v)])) as Needs,
    ill: h.illUntilTick !== null && h.illUntilTick > state.tick,
    pregnant: h.pregnantUntilTick !== null && h.pregnantUntilTick > state.tick,
    doing: h.action ? { act: h.action.kind, who: target?.kind === 'human' ? (person(target.id)?.name ?? null) : null } : null,
    at: placeFacts(state, h.x, h.y),
    home: {
      ...placeFacts(state, h.homeX, h.homeY),
      roof: state.structures.some((s) => (s.kind === 'lean_to' || s.kind === 'hut') && s.builtTick !== null && s.condition > 0 && far(s, h.homeX, h.homeY) <= ROOF_REACH),
      // The first village has no name but its people's.
      village: village && village.name !== UNNAMED_SETTLEMENT && village.name !== people?.name ? village.name : null,
    },
    partner: person(h.partnerId),
    mother: parent('F'),
    father: parent('M'),
    children: h.children.map(person).filter((c): c is NamedPerson => c !== null),
    siblings: state.humans.filter((o) => o.id !== h.id && kinOf(state, h, o) === 'sibling').map(({ name, alive }) => ({ name, alive })),
    friends: others
      .filter((o) => o.affinity >= FRIEND)
      .sort((a, b) => b.familiarity - a.familiarity || b.affinity - a.affinity || a.id - b.id)
      .slice(0, 3)
      .map((o) => o.name),
    rivals: others
      .filter((o) => o.affinity <= RIVAL)
      .sort((a, b) => a.affinity - b.affinity || a.id - b.id)
      .slice(0, 2)
      .map((o) => o.name),
    peopleCount: state.humans.filter((o) => o.alive && o.peopleId === h.peopleId).length,
    food: foodUnits(h) > 0,
    about: namedIn(state, h, message)
      .slice(0, 2)
      .map(({ who, tie }) => ({ name: who.name, alive: who.alive, tie, near: who.alive && far(who, h.x, h.y) <= IN_SIGHT })),
    todayText,
    tomorrowText,
    ambitionText,
    fearText,
    eventText,
    creatorToldText,
    teacherText,
    occupation,
    skills: skillList,
    dead: [...new Set(deadNames)],
    ...(Object.keys(kinWhere).length > 0 ? { kinWhere } : {}),
    promise: promise ? { text: promise.text, status: promise.status } : null,
    prediction: latestProphecy
      ? {
          text: clipText(latestProphecy.text, 140),
          status: latestProphecy.resolved ? (latestProphecy.fulfilled ? 'fulfilled' : 'failed') : 'open',
        }
      : null,
    belief: beliefFacts(state, h),
  };
}
