import { fromHome } from '../core/places.js';
import {
  TICKS_PER_DAY,
  TRAITS,
  calendarAt,
  type Discovery,
  type PersonContext,
  type Situation,
  type TraitName,
  type WaterTime,
} from '@qh/contracts';
import { waterStands } from '../flood/level.js';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf, needsText, stageFor } from '../humans/model.js';
import { kinOf } from '../humans/life.js';
import { regardBetween, regardsFrom, relationshipTextVersion, tieBetween } from '../social/relationships.js';
import { lexOf } from '../lexicon/coin.js';
import { intelligibility, sharedWords as sharedBetween } from '../lexicon/intelligibility.js';
import { STRUCTURE_NAMES } from '../build/basic.js';
import { weatherNow } from '../weather/now.js';
import { forEachHumanWithin } from '../social/spatial.js';
import { groupKnowledge } from '../tech/discoveries.js';
import { placeFacts } from '../creator/facts.js';


const TRAIT_WORD: Record<TraitName, string> = {
  curiosity: 'curious',
  diligence: 'hardworking',
  sociability: 'sociable',
  empathy: 'kind',
  anxiety: 'afraid',
  pride: 'proud',
  courage: 'brave',
};

/** "very curious, patient, rarely afraid" — deterministic, built from traits. */
export function traitsText(h: Human): string {
  const ranked = TRAITS.map((t, i) => ({ t, i, v: h.traits[t] }))
    .filter((x) => x.v >= 0.7 || x.v <= 0.3)
    .sort((a, b) => Math.abs(b.v - 0.5) - Math.abs(a.v - 0.5) || a.i - b.i)
    .slice(0, 3);
  if (ranked.length === 0) return 'even-tempered';
  return ranked
    .map((x) => `${x.v >= 0.7 ? 'very ' : x.v <= 0.3 ? 'rarely ' : ''}${TRAIT_WORD[x.t]}`)
    .join(', ');
}

function stanceWord(stance: number): string {
  if (stance > 0.3) return 'devoted';
  if (stance > 0.05) return 'grateful';
  if (stance < -0.3) return 'hostile';
  if (stance < -0.05) return 'doubtful';
  return 'unsure';
}

export function creatorText(h: Human): string {
  if (!h.belief.heardVoice) return 'You have never heard the voice.';
  const conception = h.belief.conception.trim() || 'You do not know what it was.';
  const rules = h.belief.knownRules.length;
  const tail = rules > 0 ? ` You keep ${rules === 1 ? 'its one rule' : `its ${rules} rules`}.` : '';
  return `${conception} You feel ${stanceWord(h.belief.stance)} toward it.${tail}`;
}

function trustWord(trust: number): string {
  if (trust >= 70) return 'trusts deeply';
  if (trust >= 50) return 'trusts';
  if (trust >= 30) return 'is unsure of';
  return 'does not trust';
}

const humanIndex = new WeakMap<WorldState, { arr: WorldState['humans']; len: number; map: Map<number, Human> }>();
function humansById(state: WorldState): Map<number, Human> {
  let hit = humanIndex.get(state);
  if (!hit || hit.arr !== state.humans || hit.len !== state.humans.length) {
    const map = new Map<number, Human>();
    for (const o of state.humans) map.set(o.id, o);
    hit = { arr: state.humans, len: state.humans.length, map };
    humanIndex.set(state, hit);
  }
  return hit.map;
}

const relTextCache = new WeakMap<WorldState, Map<number, { version: number; text: string }>>();
export function relationshipsText(state: WorldState, h: Human): string {
  const version = relationshipTextVersion(state, h.id);
  let cache = relTextCache.get(state);
  if (!cache) {
    cache = new Map();
    relTextCache.set(state, cache);
  }
  const hit = cache.get(h.id);
  if (hit && hit.version === version) return hit.text;
  const byId = humansById(state);
  // P8.3: top-6 selection with flat lanes, skipping candidates that cannot
  // enter the list before any name comparison. Dense villages can have 100+
  // regards per person; only six labels are ever rendered.
  const top: Array<{ other: Human; score: number; trust: number; kin: string }> = [];
  const limit = 6;
  const beats = (aScore: number, aName: string, bScore: number, bName: string) =>
    aScore > bScore || (aScore === bScore && aName < bName);
  const offer = (other: Human, score: number, trust: number, kin: string) => {
    const len = top.length;
    if (len === limit) {
      const worst = top[limit - 1]!;
      if (!beats(score, other.name, worst.score, worst.other.name)) return;
    }
    let pos = len;
    for (let i = 0; i < len; i++) {
      const cur = top[i]!;
      if (beats(score, other.name, cur.score, cur.other.name)) {
        pos = i;
        break;
      }
    }
    if (len === limit) top.pop();
    top.splice(pos, 0, { other, score, trust, kin });
  };
  for (const r of regardsFrom(state, h.id)) {
    const other = byId.get(r.to);
    if (!other || !other.alive) continue;
    offer(other, r.affinity, r.trust, '');
  }
  const seenKinNames = new Set<string>();
  for (const id of [h.partnerId, ...h.parents, ...h.children]) {
    if (id === null || id === undefined) continue;
    const other = byId.get(id);
    if (!other || !other.alive || seenKinNames.has(other.name)) continue;
    if (regardBetween(state, h.id, other.id)) continue;
    seenKinNames.add(other.name);
    const kin = other.id === h.partnerId ? 'partner' : h.parents.includes(other.id) ? 'parent' : 'child';
    offer(other, 100, 0, kin);
  }
  if (top.length === 0) {
    cache.set(h.id, { version, text: 'no one close yet' });
    return 'no one close yet';
  }
  const parts: string[] = [];
  for (const e of top) {
    if (e.kin) {
      parts.push(`${e.other.name} (${e.kin})`);
      continue;
    }
    const tie = tieBetween(state, h.id, e.other.id);
    const bond = tie?.bond ?? 'none';
    // A person's own child is their child here, not a "friend"; only a quarrel says more than that.
    const kin = kinOf(state, h, e.other);
    const label = bond === 'rival' ? bond : kin !== 'none' ? kin : bond !== 'none' ? bond : 'friend';
    parts.push(`${e.other.name} (${label}, ${trustWord(e.trust)})`);
  }
  const text = parts.join('; ');
  cache.set(h.id, { version, text });
  return text;
}

function moodNumber(h: Human): number {
  // PersonContext.mood is the 0..100 mood scaled onto -100..100 for chat words.
  return Math.round((h.mood - 50) * 2);
}

export function planText(h: Human): string | null {
  const ahead = h.planSteps.filter((s) => s.fate !== 'done' && s.fate !== 'dropped');
  if (ahead.length === 0) return null;
  return ahead
    .map((s) => `${s.when}: ${s.action}${s.target ? ` at ${describeTarget(s.target, h)}` : ''}`)
    .join('; ');
}

function describeTarget(t: NonNullable<Human['planSteps'][number]['target']>, h: Human): string {
  switch (t.kind) {
    case 'human':
      return `a person`;
    case 'landmark':
      return t.id ?? 'a place';
    case 'resourceKind':
      return t.id ?? 'a thing';
    case 'node':
      return `a resource`;
    case 'structure':
      return `a structure`;
    case 'artifact':
      return `an artifact`;
    case 'tile':
      return 'a place ' + fromHome(t.x, t.y, h.homeX, h.homeY);
  }
}

export function inventoryText(h: Human): string {
  if (h.inventory.length === 0) return 'nothing';
  return h.inventory.map((i) => `${i.item} (${i.qty})`).join(', ');
}

function todWord(hour: number): string {
  if (hour >= 5 && hour < 11) return 'morning';
  if (hour >= 11 && hour < 15) return 'midday';
  if (hour >= 15 && hour < 18) return 'afternoon';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'night';
}

const SKY_WORD: Record<string, string> = {
  clear: 'Clear',
  cloudy: 'Cloudy',
  overcast: 'Overcast',
  fog: 'Foggy',
  rain: 'Rain',
  storm: 'A storm',
  snow: 'Snow',
};

function tempWord(t: number): string {
  if (t >= 24) return 'warm';
  if (t >= 16) return 'mild';
  if (t >= 8) return 'cool';
  if (t >= 0) return 'cold';
  return 'freezing';
}

function placeText(state: WorldState, h: Human): string {
  const { biome, landmark } = placeFacts(state, h.x, h.y);
  return `the ${biome.replace('_', ' ')}${landmark ? ` near ${landmark}` : ''}`;
}

function nearbyText(state: WorldState, h: Human): string {
  const parts: string[] = [];
  const best: Array<{ o: Human; d: number }> = [];
  forEachHumanWithin(state, h, 6, (o) => {
    const d = Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y));
    if (best.length === 4) {
      const worst = best[3]!;
      if (d > worst.d || (d === worst.d && o.id >= worst.o.id)) return;
    }
    let pos = best.length;
    for (let i = 0; i < best.length; i++) {
      const cur = best[i]!;
      if (d < cur.d || (d === cur.d && o.id < cur.o.id)) {
        pos = i;
        break;
      }
    }
    if (best.length === 4) best.pop();
    best.splice(pos, 0, { o, d });
  });
  for (const { o, d } of best) {
    const kin = o.id === h.partnerId ? 'partner' : h.children.includes(o.id) ? 'child' : h.parents.includes(o.id) ? 'parent' : null;
    parts.push(`${o.name}${kin ? ` (${kin})` : ''}, ${d} ${d === 1 ? 'step' : 'steps'} away`);
  }
  const structures = state.structures
    .filter((s) => Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y)) <= 6)
    .slice(0, 3)
    .map((s) => STRUCTURE_NAMES[s.kind] ?? s.kind);
  if (structures.length) parts.push(structures.join(', '));
  return parts.length ? parts.join('; ') : 'no one nearby';
}

/**
 * C-LEXICON: the prompt's shared words. With a foreign neighbour whose
 * intelligibility is under 0.5, only the words both understand.
 */
const sortedLexKeys = new WeakMap<object, string[]>();
function sortedLexKeysOf(own: Record<string, string>): string[] {
  let keys = sortedLexKeys.get(own);
  if (!keys) {
    keys = Object.keys(own).sort();
    sortedLexKeys.set(own, keys);
  }
  return keys;
}
const sharedWordsSimple = new WeakMap<object, Array<{ concept: string; word: string }>>();

export function sharedWordsFor(state: WorldState, h: Human): Array<{ concept: string; word: string }> {
  const own = lexOf(state, h);
  let foreign: Human | undefined;
  if (state.people.length > 1) {
    for (let i = 0; i < state.people.length; i++) {
      if (state.people[i]!.id === h.peopleId) continue;
      forEachHumanWithin(state, h, 6, (o) => {
        if ((!foreign || o.id < foreign.id) && o.peopleId !== h.peopleId) foreign = o;
      });
      break;
    }
  }
  if (!foreign) {
    let simple = sharedWordsSimple.get(own);
    if (!simple) {
      const keys = sortedLexKeysOf(own).slice(0, 40);
      simple = keys.map((concept) => ({ concept, word: own[concept]! }));
      sharedWordsSimple.set(own, simple);
    }
    return simple;
  }
  if (foreign && intelligibility(own, lexOf(state, foreign)) < 0.5) {
    return sharedBetween(own, lexOf(state, foreign))
      .slice(0, 40)
      .map((s) => ({ concept: s.concept, word: s.a }));
  }
  const keys = sortedLexKeysOf(own).slice(0, 40);
  return keys.map((concept) => ({ concept, word: own[concept]! }));
}

export function personContext(state: WorldState, h: Human): PersonContext {
  const people = state.people.find((p) => p.id === h.peopleId);
  const age = ageOf(h, state.tick);
  const water = waterFor(state, h);
  return {
    id: h.id,
    name: h.name,
    sex: h.sex,
    ageYears: Math.floor(age),
    stage: stageFor(age),
    peopleName: people?.name ?? 'their people',
    traitsText: traitsText(h),
    needsText: needsText(h.needs),
    mood: moodNumber(h),
    knowledge: [...h.knowledge] as Discovery[],
    roles: [...h.roles],
    inventoryText: inventoryText(h),
    planText: planText(h),
    creatorText: creatorText(h),
    deitiesText: h.belief.devotions.length ? `${h.belief.devotions.length} powers` : 'none',
    relationshipsText: relationshipsText(state, h),
    sharedWords: sharedWordsFor(state, h),
    lifeSummary: h.lifeSummary.slice(0, 400),
    ideaHint: h.proxyIdea ?? null,
    peopleKnowledge: groupKnowledge(state, h.peopleId),
    ...(water && { water }),
  };
}
/** ext: r6 C-ECO-R6 §3 */
function waterFor(state: WorldState, h: Human): WaterTime | undefined {
  if (waterStands(state)) return 'during';
  if (state.flood) return state.flood.warned?.[h.id] ? 'before' : undefined;
  return state.silt && state.tick < state.silt.untilTick - 30 * TICKS_PER_DAY ? 'after' : undefined;
}
const WATER_TOLD: Record<WaterTime, string> = {
  before: ' They have heard that a great water is coming.', during: ' The great water covers the low land.', after: ' The great water has just gone back.',
};

export function situation(state: WorldState, h: Human): Situation {
  const cal = calendarAt(state.tick);
  const now = weatherNow(state);
  const water = waterFor(state, h);
  return {
    tick: state.tick,
    calendarText: `Year ${cal.year}, ${cal.season}, day ${cal.dayOfSeason}, ${todWord(cal.hour)}`,
    weatherText: `${SKY_WORD[now.day.sky] ?? now.day.sky}; ${tempWord(now.tempC)}.${water ? WATER_TOLD[water] : ''}`,
    placeText: placeText(state, h),
    nearbyText: nearbyText(state, h),
    recentEventsText: h.recentMoments.slice(-8),
  };
}

export function memoryQuery(state: WorldState, h: Human, sit?: Situation): string {
  const s = sit ?? situation(state, h);
  return [s.calendarText.split(',')[1]?.trim() ?? '', s.weatherText, h.needs ? needsText(h.needs) : '', s.placeText]
    .filter(Boolean)
    .join(' ');
}
