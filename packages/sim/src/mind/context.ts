import {
  BIOMES,
  TRAITS,
  calendarAt,
  type Discovery,
  type PersonContext,
  type Situation,
  type TraitName,
} from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf, needsText, stageFor } from '../humans/model.js';
import { getTie , regardsFrom } from '../social/relationships.js';
import { lexOf } from '../lexicon/coin.js';
import { intelligibility, sharedWords as sharedBetween } from '../lexicon/intelligibility.js';
import { STRUCTURE_NAMES } from '../build/basic.js';
import { weatherNow } from '../weather/now.js';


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

export function relationshipsText(state: WorldState, h: Human): string {
  const entries: Array<{ name: string; label: string; score: number }> = [];
  const byId = humansById(state);
  const seen = new Set<string>();
  for (const r of regardsFrom(state, h.id)) {
    const other = byId.get(r.to);
    if (!other || !other.alive) continue;
    const tie = getTie(state, h.id, other.id);
    const label = tie.bond !== 'none' ? tie.bond : other.partnerId === h.id ? 'partner' : 'friend';
    entries.push({ name: other.name, label: `${label}, ${trustWord(r.trust)}`, score: r.affinity });
    seen.add(other.name);
  }
  for (const id of [h.partnerId, ...h.parents, ...h.children]) {
    if (id === null || id === undefined) continue;
    const other = byId.get(id);
    if (!other || !other.alive || seen.has(other.name)) continue;
    const kin = other.id === h.partnerId ? 'partner' : h.parents.includes(other.id) ? 'parent' : 'child';
    entries.push({ name: other.name, label: kin, score: 100 });
    seen.add(other.name);
  }
  entries.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return entries.length ? entries.slice(0, 6).map((e) => `${e.name} (${e.label})`).join('; ') : 'no one close yet';
}

function moodNumber(h: Human): number {
  // PersonContext.mood is the 0..100 mood scaled onto -100..100 for chat words.
  return Math.round((h.mood - 50) * 2);
}

export function planText(h: Human): string | null {
  if (h.planSteps.length === 0) return null;
  return h.planSteps
    .map((s) => `${s.when}: ${s.action}${s.target ? ` at ${describeTarget(s.target)}` : ''}`)
    .join('; ');
}

function describeTarget(t: NonNullable<Human['planSteps'][number]['target']>): string {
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
      return `(${t.x},${t.y})`;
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
  const biome = BIOMES[state.map!.biome[h.y * state.map!.size + h.x]!] ?? 'meadow';
  let out = `the ${biome}`;
  let best: { d: number; name: string } | null = null;
  for (const l of state.map?.landmarks ?? []) {
    const d = Math.max(Math.abs(l.x - h.x), Math.abs(l.y - h.y));
    if (d <= 10 && (best === null || d < best.d)) best = { d, name: l.displayName };
  }
  if (best) out += ` near ${best.name}`;
  return out;
}

function nearbyText(state: WorldState, h: Human): string {
  const parts: string[] = [];
  const others: Array<{ o: Human; d: number }> = [];
  for (const o of state.humans) {
    if (o.id === h.id || !o.alive) continue;
    const d = Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y));
    if (d <= 6) others.push({ o, d });
  }
  others.sort((a, b) => a.d - b.d || a.o.id - b.o.id);
  for (const { o, d } of others.slice(0, 4)) {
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
export function sharedWordsFor(state: WorldState, h: Human): Array<{ concept: string; word: string }> {
  const own = lexOf(state, h);
  const foreign = state.humans.find(
    (o) =>
      o.alive &&
      o.id !== h.id &&
      o.peopleId !== h.peopleId &&
      Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= 6,
  );
  if (foreign && intelligibility(own, lexOf(state, foreign)) < 0.5) {
    return sharedBetween(own, lexOf(state, foreign))
      .slice(0, 40)
      .map((s) => ({ concept: s.concept, word: s.a }));
  }
  return Object.keys(own)
    .sort()
    .slice(0, 40)
    .map((concept) => ({ concept, word: own[concept]! }));
}

export function personContext(state: WorldState, h: Human): PersonContext {
  const people = state.people.find((p) => p.id === h.peopleId);
  const age = ageOf(h, state.tick);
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
  };
}

export function situation(state: WorldState, h: Human): Situation {
  const cal = calendarAt(state.tick);
  const now = weatherNow(state);
  return {
    tick: state.tick,
    calendarText: `Year ${cal.year}, ${cal.season}, day ${cal.dayOfSeason}, ${todWord(cal.hour)}`,
    weatherText: `${SKY_WORD[now.day.sky] ?? now.day.sky}; ${tempWord(now.tempC)}.`,
    placeText: placeText(state, h),
    nearbyText: nearbyText(state, h),
    recentEventsText: h.recentMoments.slice(-8),
  };
}

export function memoryQuery(state: WorldState, h: Human): string {
  const s = situation(state, h);
  return [s.calendarText.split(',')[1]?.trim() ?? '', s.weatherText, h.needs ? needsText(h.needs) : '', s.placeText]
    .filter(Boolean)
    .join(' ');
}
