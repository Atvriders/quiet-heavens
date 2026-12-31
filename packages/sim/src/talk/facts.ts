import {
  BIOMES, TICKS_PER_DAY, TRAITS, calendarAt, clipText, namesIn, type DayKnown, type ItemKind, type Moment, type NamedId, type PersonKnown, type Role, type Skill,
  type Biome, type TalkFacts, type VillageKnown, type VoiceKnown, type WorldKnown,
} from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { fromHome } from '../core/places.js';
import { AT_TEXT, NEAREST, SKILL_WORD, placeFacts, tieTo } from '../creator/facts.js';
import { UNNAMED_SETTLEMENT } from '../groups/peoples.js';
import { NUTRITION } from '../humans/items.js';
import { kinOf } from '../humans/life.js';
import { ageOf, stageFor, type Human } from '../humans/model.js';
import { humanById } from '../core/humansIndex.js';
import { waterFor } from '../mind/context.js';
import { regardBetween, regardsFrom, tieBetween } from '../social/relationships.js';
import { groupKnowledge } from '../tech/discoveries.js';
import { weatherNow } from '../weather/now.js';
import { WARMUP_START } from '../weather/table.js';
import { diaryDay, type DiaryDeed, type DiaryMoment } from './diary.js';
import { doubtsOf } from './doubts.js';
import { lacksOf } from './means.js';

/** C-TALKFACTS (round 7): all that a person can truthfully talk about, for one message. It only reads the world. */

const IN_SIGHT = 6;
/** somebody of the same village can say where another one is when they are not farther away than this */
const SOMEWHERE_HERE = 24;
const PEOPLE_KNOWN = 20;
const CHILDREN_TOLD = 6;
/** a dream that was sent to them is on their mind for two days */
const DREAM_FRESH = 2 * TICKS_PER_DAY;
/** after half a year nobody calls it news */
const NEWS_FRESH = 60 * TICKS_PER_DAY;
/** Satiety a person uses up in a day. */
const DAILY_HUNGER = 30;

const far = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const named = (h: Human): NamedId => ({ id: h.id, name: h.name });

/** "near the Elder Oak", "by the river" */
export function whereWords(state: WorldState, x: number, y: number): string {
  const { biome, landmark } = placeFacts(state, x, y);
  return landmark ? `near ${landmark}` : AT_TEXT[biome] ?? 'out on the land';
}

/** Their strongest traits, strongest first; '-courage' is the lack of courage. */
export function natureOf(h: Human): string[] {
  return TRAITS.map((t, i) => ({ t, i, v: h.traits[t] }))
    .filter(({ v }) => v >= 0.62 || v <= 0.32)
    .sort((a, b) => Math.abs(b.v - 0.5) - Math.abs(a.v - 0.5) || a.i - b.i)
    .slice(0, 3)
    .map(({ t, v }) => (v > 0.5 ? t : `-${t}`));
}

function toMoment(state: WorldState, m: DiaryMoment): Moment {
  return {
    kind: m.kind, tick: m.tick, part: m.part, weight: m.w,
    who: m.who.flatMap((id) => { const o = humanById(state, id); return o ? [named(o)] : []; }),
    // What was seen or heard of others is remembered without a place of its own.
    where: m.part === 'saw' && m.who.length >= 2 ? null : whereWords(state, m.x, m.y),
    thing: m.thing ?? null, count: m.qty ?? null,
  };
}

/** The strongest moments of a life, newest first. What an older save never wrote down is taken from what it does know. */
export function lifeOf(state: WorldState, h: Human): Moment[] {
  const known = [...(h.diary?.life ?? [])];
  const has = (kind: DiaryMoment['kind'], who: number): boolean => known.some((m) => m.kind === kind && m.who.includes(who));
  const add = (kind: DiaryMoment['kind'], part: DiaryMoment['part'], o: Human, tick: number, w: number, thing?: string): void => {
    if (!has(kind, o.id)) known.push({ kind, part, who: [o.id], tick, w, x: o.homeX, y: o.homeY, ...(thing ? { thing } : {}) });
  };
  for (const id of h.children) {
    const c = humanById(state, id);
    if (c) add('birth', 'got', c, c.birthTick, 9);
  }
  for (const id of [...h.parents, h.partnerId, ...h.children]) {
    const o = id === null ? undefined : humanById(state, id);
    if (o && !o.alive && o.deathTick !== null && o.deathTick >= h.birthTick) add('death', 'got', o, o.deathTick, 9, o.deathCause ?? undefined);
  }
  for (const [discovery, t] of Object.entries(h.discoveryTeachers ?? {})) {
    const o = humanById(state, t.teacherId);
    if (o && !known.some((m) => m.kind === 'taught_me' && m.thing === discovery)) add('taught_me', 'got', o, t.tick, 5, discovery);
  }
  return known.sort((a, b) => b.w - a.w || b.tick - a.tick).slice(0, 24).sort((a, b) => b.tick - a.tick).map((m) => toMoment(state, m));
}

/** What is worth telling first, of all the work of a day. */
const TELLING: Partial<Record<string, number>> = {
  BUILD: 9, HUNT: 8, CARVE: 8, WRITE: 8, TEACH: 8, FISH: 7, HARVEST: 7, PLANT: 7, CARE: 7, BURY: 9, COURT: 7, EXPLORE: 6, CLIMB: 6, FIGHT: 8, ARGUE: 7, HERD: 6,
  CRAFT: 6, COOK: 5, TELL_STORY: 5, FORAGE: 5, MAKE_FIRE: 5, PREACH: 6, WORSHIP: 5, OFFER: 5, PRAY: 4, TEND: 4, PLAY: 4, GATHER_WOOD: 4, GATHER_STONE: 4, GATHER_REEDS: 3,
  GATHER_CLAY: 3, REPAIR: 4, OBSERVE_SKY: 3, TALK: 3, SIT_BY_WATER: 2, TEND_FIRE: 2, INSPECT: 2, MOURN: 6, SLEEP: 0, EAT: 0, DRINK: 0, REST: 0, SIT: 0, WARM: 0,
};
function daysOf(state: WorldState, h: Human, life: readonly Moment[]): DayKnown[] {
  const today = diaryDay(state.tick);
  const deed = (d: DiaryDeed): DayKnown['did'][number] => ({
    act: d.act, times: d.n, where: whereWords(state, d.x, d.y), why: d.why ?? null,
    with: d.who.flatMap((id) => { const o = humanById(state, id); return o ? [named(o)] : []; }),
    got: d.qty === undefined ? null : { thing: d.thing ?? '', count: d.thing ? d.qty : 0 },
  });
  return (h.diary?.days ?? [])
    .map((page) => ({
      ago: today - page.day,
      did: [...page.deeds].sort((a, b) => (TELLING[b.act] ?? 1) - (TELLING[a.act] ?? 1)).filter((d, i) => i === 0 || (TELLING[d.act] ?? 1) > 0).slice(0, 4).map(deed),
      told: life.filter((m) => diaryDay(m.tick) === page.day && m.weight >= 3 && m.kind !== 'voice' && m.part !== 'saw').sort((a, b) => b.weight - a.weight)[0] ?? null,
    }))
    .filter((d) => d.ago >= 0 && d.ago < 8)
    .sort((a, b) => a.ago - b.ago);
}

const GOOD = new Set(['fed_me', 'taught_me', 'friends', 'bond', 'courted', 'made_up', 'rescued', 'cared_for_me', 'story', 'fed', 'taught', 'birth']);
const BAD = new Set(['argued', 'fought', 'rivals', 'turned_away', 'mob']);

export function personKnown(state: WorldState, h: Human, o: Human, life: readonly Moment[]): PersonKnown {
  const tie = tieTo(state, h, o);
  const kin = kinOf(state, h, o) !== 'none';
  const regard = regardBetween(state, h.id, o.id);
  // What somebody only saw or heard is knowledge of them, not what passed between
  // the speaker and them.
  const between = life.filter((m) => m.who.some((w) => w.id === o.id) && m.part !== 'saw');
  const liking = Math.round(regard?.affinity ?? (kin ? 40 : 0));
  const heavy = [...between].sort((a, b) => b.weight - a.weight || b.tick - a.tick);
  const near = o.alive && far(o, h) <= IN_SIGHT;
  const names = (ids: ReadonlyArray<number | null>): string[] => ids.flatMap((id) => { const p = id === null ? undefined : humanById(state, id); return p?.alive ? [p.name] : []; });
  const skills = (Object.keys(o.skills) as Skill[]).sort((a, b) => o.skills[b] - o.skills[a] || a.localeCompare(b));
  const stranger = tie === 'stranger';
  return {
    ...named(o), tie, alive: o.alive, sex: o.sex, age: Math.max(0, Math.floor(ageOf(o, o.alive ? state.tick : o.deathTick ?? state.tick))),
    stage: stageFor(ageOf(o, state.tick)), nature: stranger ? [] : natureOf(o), role: o.roles[0] ?? null,
    work: !stranger && o.skills[skills[0]!] >= 5 ? SKILL_WORD[skills[0]!] : null,
    near, where: !o.alive ? null : near || kin || (far(o, h) <= SOMEWHERE_HERE && !stranger) ? whereWords(state, o.x, o.y) : null,
    doing: near ? o.action?.kind ?? null : null,
    ill: o.alive && (near || kin) && o.illUntilTick !== null && o.illUntilTick > state.tick,
    // Nobody knows the family of somebody they have never met.
    partner: stranger ? null : names([o.partnerId])[0] ?? null, children: stranger ? [] : names(o.children).slice(0, CHILDREN_TOLD), parents: stranger ? [] : names(o.parents),
    liking, trust: Math.round(regard?.trust ?? (kin ? 50 : 0)),
    because: heavy.find((m) => (liking >= 0 ? GOOD : BAD).has(m.kind)) ?? null,
    latest: between[0] ?? null,
    quarrel: between.find((m) => m.kind === 'argued' || m.kind === 'fought') ?? null,
    open: tieBetween(state, h.id, o.id)?.quarrel !== undefined,
    death: o.alive ? null : { cause: o.deathCause ?? 'old_age', tick: o.deathTick ?? state.tick },
  };
}

/** From this level on somebody is known for a skill. */
const KNOWN_FOR = 12;
/** Whoever stands out among those they know: the bravest, the laziest, the best at fishing. */
function bestOf(state: WorldState, h: Human, mine: readonly Human[]): VillageKnown['best'] {
  const known = mine.filter((o) => ageOf(o, state.tick) >= 14 && (o.id === h.id || tieTo(state, h, o) !== 'stranger'));
  if (known.length < 3) return [];
  const out: VillageKnown['best'] = [];
  const top = (what: string, value: (o: Human) => number, least: number): void => {
    const [first] = [...known].sort((a, b) => value(b) - value(a) || a.id - b.id);
    if (first && value(first) >= least) out.push({ what, who: named(first), sex: first.sex });
  };
  for (const t of TRAITS) { top(t, (o) => o.traits[t], 0.62); top(`-${t}`, (o) => 1 - o.traits[t], 0.68); }
  for (const s of Object.keys(SKILL_WORD) as Skill[]) top(SKILL_WORD[s], (o) => o.skills[s], KNOWN_FOR);
  return out;
}

function villageOf(state: WorldState, h: Human): VillageKnown {
  const mine = state.humans.filter((o) => o.alive && o.peopleId === h.peopleId);
  const people = state.people.find((p) => p.id === h.peopleId);
  const settlement = state.settlements.filter((s) => s.peopleId === h.peopleId).sort((a, b) => far(a, { x: h.homeX, y: h.homeY }) - far(b, { x: h.homeX, y: h.homeY }))[0];
  const withRole = (role: Role): NamedId | null => { const o = mine.find((x) => x.roles.includes(role)); return o ? named(o) : null; };
  const king = people?.kingId ? humanById(state, people.kingId) : undefined;
  const chief = withRole('chief');
  const elder = withRole('elder');
  const home = { x: h.homeX, y: h.homeY };
  const stored = [...mine.flatMap((o) => o.inventory), ...state.structures.flatMap((s) => (s.storage && far(s, home) <= SOMEWHERE_HERE ? s.storage : []))];
  const food = stored.reduce((n, slot) => n + slot.qty * (NUTRITION[slot.item as ItemKind] ?? 0), 0);
  const byAge = [...mine].sort((a, b) => a.birthTick - b.birthTick || a.id - b.id);
  const met = new Set(regardsFrom(state, h.id).map((r) => humanById(state, r.to)?.peopleId));
  const messenger = state.messengerId === null ? undefined : humanById(state, state.messengerId);
  const gods = h.belief.devotions.filter((d) => d.devotion > 0.1).sort((a, b) => b.devotion - a.devotion).flatMap((d) => state.deities.find((g) => g.id === d.deityId)?.name ?? []);
  const pending = state.structures
    .filter((s) => s.builtTick === null && far(s, home) <= 18 && (s.progress > 0 || (s.delivered?.length ?? 0) > 0 || s.data.plannedTick !== undefined || s.data.forVoice !== undefined))
    .sort((a, b) => far(a, home) - far(b, home) || a.id - b.id);
  const building = pending[0]?.kind ?? null;
  const stands = ['temple', 'shrine', 'ship', 'raft'].filter((kind) => state.structures.some((s) => s.kind === kind && s.builtTick !== null && s.condition > 0 && far(s, home) <= 18));
  return {
    people: people?.name ?? 'the people',
    village: settlement && settlement.name !== UNNAMED_SETTLEMENT && settlement.name !== people?.name ? settlement.name : null,
    count: mine.length, children: mine.filter((o) => ageOf(o, state.tick) < 12).length,
    houses: state.structures.filter((s) => (s.kind === 'hut' || s.kind === 'lean_to') && s.builtTick !== null && far(s, home) <= SOMEWHERE_HERE).length,
    oldest: byAge[0] ? named(byAge[0]) : null,
    newest: byAge.at(-1) && byAge.at(-1)!.parents.some((p) => p !== null) ? { who: named(byAge.at(-1)!), tick: byAge.at(-1)!.birthTick } : null,
    leader: king?.alive ? { who: named(king), as: 'king' } : chief ? { who: chief, as: 'chief' } : elder ? { who: elder, as: 'elder' } : null,
    messenger: messenger?.alive && h.belief.messenger.status !== 'unaware' ? named(messenger) : null,
    healer: withRole('healer'), priest: withRole('priest'), prophet: withRole('prophet'),
    storeDays: mine.length === 0 ? null : Math.floor(food / (mine.length * DAILY_HUNGER)),
    rules: h.belief.knownRules.flatMap((k) => (state.rules as Array<{ id: number; text: string }>).find((r) => r.id === k.ruleId)?.text ?? []).slice(0, 6),
    gods: gods.slice(0, 4),
    temple: state.structures.some((s) => ((s.kind as string) === 'temple' || s.kind === 'shrine') && s.builtTick !== null && far(s, home) <= SOMEWHERE_HERE),
    building,
    stands,
    others: state.people.filter((p) => p.id !== h.peopleId && state.humans.some((o) => o.alive && o.peopleId === p.id)).map((p) => ({ name: p.name, met: met.has(p.id) })).slice(0, 4),
    known: groupKnowledge(state, h.peopleId),
    news: (state.tidings?.[h.peopleId] ?? []).filter((m) => state.tick - m.tick < NEWS_FRESH).slice(-8).reverse().map((m) => toMoment(state, m)),
    winters: Math.max(0, Math.floor((state.tick - (people?.foundedTick ?? 0)) / (120 * TICKS_PER_DAY))),
    best: bestOf(state, h, mine),
  };
}

const todWord = (hour: number): string => (hour >= 5 && hour < 11 ? 'morning' : hour >= 11 && hour < 15 ? 'midday' : hour >= 15 && hour < 18 ? 'afternoon' : hour >= 18 && hour < 22 ? 'evening' : 'night');

const LAND: Partial<Record<Biome, string>> = {
  ocean: 'sea', shallows: 'sea', beach: 'sea', river: 'river', ford: 'river', lake: 'lake', forest: 'forest', dense_forest: 'forest', hills: 'mountain', mountain: 'mountain', peak: 'mountain', marsh: 'marsh', desert: 'dry',
};
const GROWS: Readonly<Record<string, string>> = { berry_bush: 'fruit', fruit_tree: 'fruit', wonder_tree: 'fruit', roots: 'roots', wild_grain: 'grain', stone: 'stone', flint: 'stone', timber: 'wood', reeds: 'reeds', clay: 'clay', fish: 'fish', spring: 'spring' };
const NAMED: Readonly<Record<string, string>> = { echo_cave: 'cave', twin_springs: 'spring', hot_spring: 'spring' };
/** As far as people go from their home and still know their way. */
const KNOWN_LAND = 45;
/** The nearest of everything that somebody can ask the way to. */
function aroundOf(state: WorldState, h: Human): WorldKnown['around'] {
  const home = { x: h.homeX, y: h.homeY };
  const nearest = new Map<string, { x: number; y: number; d: number }>();
  const see = (thing: string | undefined, x: number, y: number): void => {
    if (!thing) return;
    const d = far({ x, y }, home);
    if (d <= KNOWN_LAND && d < (nearest.get(thing)?.d ?? Infinity)) nearest.set(thing, { x, y, d });
  };
  const map = state.map;
  if (map) for (let i = 0; i < map.biome.length; i++) see(LAND[BIOMES[map.biome[i]!]!], i % map.size, Math.floor(i / map.size));
  for (const n of state.nodes) if (n.qty > 0) see(GROWS[n.kind], n.x, n.y);
  for (const a of state.herds) if (a.size > 0) see(a.kind, a.x, a.y);
  for (const l of map?.landmarks ?? []) see(NAMED[l.kind], l.x, l.y);
  return [...nearest].map(([thing, p]) => ({ thing, way: fromHome(p.x, p.y, home.x, home.y), far: far(p, h) <= 4 ? 'here' as const : p.d <= 14 ? 'near' as const : 'far' as const }));
}

function worldOf(state: WorldState, h: Human): WorldKnown {
  const cal = calendarAt(state.tick);
  const now = weatherNow(state);
  const today = diaryDay(state.tick) - WARMUP_START;
  let dryDays = 0;
  while (dryDays < 60 && (state.weatherTable[today - dryDays]?.precipMm ?? 1) < 1) dryDays++;
  const animals: WorldKnown['animals'] = {};
  for (const kind of ['wolf', 'deer', 'goat'] as const) {
    const d = Math.min(...state.herds.filter((x) => x.kind === kind && x.size > 0).map((x) => far(x, h)));
    animals[kind] = d <= 12 ? 'near' : d <= 40 ? 'far' : 'none';
  }
  const been = h.visited.map((v) => { const [x, y] = v.split(','); return { x: Number(x), y: Number(y) }; });
  return {
    season: cal.season, timeOfDay: todWord(cal.hour), sky: now.day.sky, cold: now.tempC < 6, dryDays, animals,
    places: (state.map?.landmarks ?? []).map((l) => ({
      name: l.displayName, been: far(l, { x: h.homeX, y: h.homeY }) <= 8 || far(l, h) <= 4 || been.some((v) => far(v, l) <= 4), way: fromHome(l.x, l.y, h.homeX, h.homeY),
    })),
    around: aroundOf(state, h),
    water: waterFor(state, h) ?? null,
  };
}

function voiceOf(state: WorldState, h: Human, message: string, life: readonly Moment[]): VoiceKnown {
  const said = state.stories.filter((s) => s.messageId !== undefined && s.versions.some((v) => v.holderId === h.id));
  if (said.at(-1)?.originalText === clipText(message, 600)) said.pop();
  return {
    times: said.length, firstTick: h.belief.firstHeardTick, lastTick: said.at(-1)?.originTick ?? null,
    told: said.filter((s) => !s.originalText.trim().endsWith('?')).slice(-6).reverse().map((s) => ({ text: clipText(s.originalText, 140), tick: s.originTick })),
    prayers: state.prayers.filter((p) => p.humanId === h.id).slice(-4).reverse().map((p) => ({ text: clipText(p.text, 120), tick: p.tick, open: p.status === 'open' })),
    wonders: life.filter((m) => m.kind === 'wonder'),
    promises: (state.creatorPromises ?? []).filter((p) => p.humanId === h.id).slice(-4).reverse().map((p) => ({ text: p.text, status: p.status, tick: p.madeTick })),
    foretold: [...(h.foretold ?? [])].reverse().sort((a, b) => b.tick - a.tick).map((f) => {
      const who = f.who === null ? undefined : humanById(state, f.who);
      return { what: f.what, who: who ? named(who) : null, tick: f.tick, dueTick: f.dueTick, status: f.status };
    }),
  };
}

/** How the living of their own people stand to them, on average. */
function standingOf(state: WorldState, h: Human): number {
  let sum = 0;
  let n = 0;
  for (const o of state.humans) {
    if (!o.alive || o.id === h.id || o.peopleId !== h.peopleId) continue;
    const regard = regardBetween(state, o.id, h.id);
    if (regard) [sum, n] = [sum + regard.affinity, n + 1];
  }
  return n === 0 ? 0 : Math.round(sum / n);
}

/** Everybody a message names. Of two people with one name: the living, then the closer one. */
export function meantIn(state: WorldState, h: Human, message: string): Human[] {
  const said = new Set(message.toLowerCase().replace(/['\u2019]s\b/g, '').split(/[^\p{L}\p{N}'\u2019-]+/u));
  const some = state.humans.filter((o) => o.id !== h.id && said.has(o.name.toLowerCase().split(/\s+/)[0]!))
    .map((o) => ({ o, tie: NEAREST.indexOf(tieTo(state, h, o)) }))
    .sort((a, b) => Number(b.o.alive) - Number(a.o.alive) || a.tie - b.tie || a.o.id - b.o.id)
    .map(({ o }) => o);
  return [...new Set(namesIn(message, some).map(({ id }) => id))].flatMap((id) => humanById(state, id) ?? []);
}

export function talkFacts(state: WorldState, h: Human, message: string): TalkFacts {
  const life = lifeOf(state, h);
  const village = villageOf(state, h);
  const ids = new Set<number>();
  const add = (...list: Array<number | null | undefined>): void => { for (const id of list) if (typeof id === 'number' && id !== h.id && ids.size < PEOPLE_KNOWN) ids.add(id); };
  add(...meantIn(state, h, message).map((o) => o.id), ...(h.talk?.who ?? []), h.partnerId, ...h.children, ...h.parents);
  const others = [...regardsFrom(state, h.id)].sort((a, b) => b.affinity - a.affinity || a.to - b.to).filter((r) => humanById(state, r.to)?.alive);
  add(...others.slice(0, 5).map((r) => r.to), ...others.slice(-3).filter((r) => r.affinity < 0).map((r) => r.to));
  add(village.leader?.who.id, village.messenger?.id, village.healer?.id, village.oldest?.id, village.newest?.who.id);
  add(...life.slice(0, 6).flatMap((m) => m.who.map((w) => w.id)));
  const dream = h.diary?.dream;
  const slept = h.diary?.days.some((p) => diaryDay(state.tick) - p.day <= 1 && p.deeds.some((d) => d.act === 'SLEEP')) ?? true;
  const near = state.structures.filter((s) => (s.kind === 'hut' || s.kind === 'lean_to') && s.builtTick !== null && far(s, { x: h.homeX, y: h.homeY }) <= 6)
    .sort((a, b) => far(a, { x: h.homeX, y: h.homeY }) - far(b, { x: h.homeX, y: h.homeY }))[0];
  const builder = near?.builderId === undefined || near.builderId === null ? undefined : humanById(state, near.builderId);
  const buildKind = h.errand?.act === 'BUILD'
    ? (h.errand.target?.kind === 'resourceKind' ? h.errand.target.id
      : h.errand.siteId !== null ? state.structures.find((s) => s.id === h.errand!.siteId)?.kind ?? null : null)
    : null;
  return {
    tick: state.tick, nature: natureOf(h), origin: h.parents.some((p) => p !== null) ? 'born' : 'made',
    things: h.inventory.map((s) => ({ thing: s.relic?.label ?? s.item, count: s.qty })),
    skills: (Object.entries(h.skills) as Array<[Skill, number]>).filter(([, v]) => v >= 3).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([s, v]) => ({ skill: SKILL_WORD[s], level: Math.round(v) })),
    builder: builder ? named(builder) : null, standing: standingOf(state, h),
    errand: h.errand ? { act: h.errand.act, who: h.errand.target?.kind === 'human' && h.errand.target.id !== undefined ? humanById(state, h.errand.target.id)?.name ?? null : null, thing: buildKind, step: h.errand.step } : null,
    lacks: lacksOf(state, h), deal: h.deal ? { act: h.deal.act, who: h.deal.who, wonder: h.deal.wonder, first: h.deal.first, done: h.deal.done, tick: h.deal.tick } : null, ...(h.lastDeal ? { lastDeal: { ...h.lastDeal } } : {}), doubts: doubtsOf(state, h),
    days: daysOf(state, h, life), night: { slept, dream: dream && state.tick - dream.tick < DREAM_FRESH ? dream.text : null },
    plans: h.planSteps.filter((s) => s.fate !== 'done' && s.fate !== 'dropped').slice(0, 3).map((s) => ({
      act: s.action, who: s.target?.kind === 'human' && s.target.id !== undefined ? humanById(state, s.target.id)?.name ?? null : null, why: null,
    })),
    life,
    people: [...ids].flatMap((id) => { const o = humanById(state, id); return o ? [personKnown(state, h, o, life)] : []; }),
    village, world: worldOf(state, h), voice: voiceOf(state, h, message, life), state: h.talk ?? null,
  };
}
