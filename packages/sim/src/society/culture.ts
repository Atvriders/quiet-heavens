import { TICKS_PER_YEAR, type TraitName } from '@qh/contracts';
import type { WorldState, PeopleState } from '../core/state.js';
import { ageOf } from '../humans/model.js';
import { emit } from '../core/events.js';

export type CulturalIdentityState = NonNullable<PeopleState['identity']>;

const VALUE_WORD: Record<TraitName, string> = {
  curiosity: 'curiosity', diligence: 'diligence', sociability: 'sociability', empathy: 'kinship',
  anxiety: 'caution', pride: 'honour', courage: 'courage',
};

function near(a: { x: number; y: number }, b: { x: number; y: number }, r: number): boolean {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= r;
}

/** Build a people's identity from what it actually has: customs, values, law, speech, writing and institutions. */
export function culturalIdentityFor(state: WorldState, people: PeopleState): CulturalIdentityState {
  const adults = state.humans.filter((h) => h.alive && h.peopleId === people.id && ageOf(h, state.tick) >= 16);
  const traitSums = new Map<TraitName, number>();
  for (const h of adults) {
    for (const [k, v] of Object.entries(h.traits) as Array<[TraitName, number]>) {
      traitSums.set(k, (traitSums.get(k) ?? 0) + v);
    }
  }
  const values = adults.length === 0 ? [] : [...traitSums.entries()]
    .map(([k, sum]) => ({ k, avg: sum / adults.length }))
    .sort((a, b) => b.avg - a.avg || a.k.localeCompare(b.k))
    .filter((x) => x.avg >= 0.5)
    .slice(0, 2)
    .map((x) => VALUE_WORD[x.k]);
  const customs = new Set<string>();
  for (const t of state.familyTraditions ?? []) {
    if (t.peopleId === people.id) customs.add(t.label);
  }
  const settlements = state.settlements.filter((s) => s.peopleId === people.id);
  const built = state.structures.filter((s) => s.builtTick !== null);
  if (built.some((s) => s.kind === 'field' && settlements.some((st) => near(st, s, 14)))) customs.add('grain planting');
  if (built.some((s) => (s.kind === 'grave' || s.kind === 'tomb') && settlements.some((st) => near(st, s, 14)))) customs.add('care for the dead');
  if (built.some((s) => (s.kind === 'temple' || s.kind === 'shrine') && settlements.some((st) => near(st, s, 14)))) customs.add('temple rites');
  if (built.some((s) => s.kind === 'pen' && settlements.some((st) => near(st, s, 14)))) customs.add('herding');
  const writtenRecords = state.artifacts.filter((a) => {
    if (!a.text || (a.kind !== 'stele' && a.kind !== 'tablet')) return false;
    if (a.peopleId !== undefined) return a.peopleId === people.id;
    const maker = state.humans.find((h) => h.id === a.makerId);
    return maker?.peopleId === people.id;
  }).length;
  if (writtenRecords > 0) customs.add('keeping records');
  const lawCount = state.rules.length;
  const languageWords = Object.keys(people.lexicon).length;
  const deities = state.deities.filter((d) => d.peopleId === people.id).length;
  const institutions = deities + built.filter(
    (s) => (s.kind === 'temple' || s.kind === 'shrine') && settlements.some((st) => near(st, s, 14)),
  ).length;
  const customList = [...customs].sort().slice(0, 6);
  const valuesText = values.length > 0 ? values.join(' and ') : 'survival';
  const customText = customList.length > 0 ? `; customs: ${customList.join(', ')}` : '';
  const summary = `${people.name} prize ${valuesText}${customText}; ${lawCount} law${lawCount === 1 ? '' : 's'}, ${languageWords} words, ${writtenRecords} written record${writtenRecords === 1 ? '' : 's'}, ${institutions} institution${institutions === 1 ? '' : 's'}.`;
  return {
    values,
    customs: customList,
    lawCount,
    languageWords,
    writtenRecords,
    institutions,
    summary,
    updatedTick: state.tick,
  };
}

function sameCulture(a: CulturalIdentityState, b: CulturalIdentityState): boolean {
  return a.summary === b.summary && a.values.join(',') === b.values.join(',') && a.customs.join(',') === b.customs.join(',');
}

/** Daily: cultural identity changes only as the underlying language, customs, law and institutions change. */
export function cultureDaily(state: WorldState): number {
  let changed = 0;
  for (const people of state.people) {
    const next = culturalIdentityFor(state, people);
    const before = people.identity;
    const isNew = !before;
    const changedContent = isNew || !sameCulture(before, next);
    people.identity = next;
    if (!changedContent) continue;
    changed += 1;
    emit(state, 'culture.identity', {
      peopleId: people.id,
      summary: next.summary,
      values: next.values,
      customs: next.customs,
      lawCount: next.lawCount,
      languageWords: next.languageWords,
      writtenRecords: next.writtenRecords,
      institutions: next.institutions,
    });
  }
  return changed;
}

/** A compact description for conversations, chronicles or views. */
export function cultureTextFor(state: WorldState, peopleId: number): string | null {
  const people = state.people.find((p) => p.id === peopleId);
  if (!people) return null;
  return people.identity?.summary ?? culturalIdentityFor(state, people).summary;
}

export const CULTURE_RECORD_WINDOW_YEARS = TICKS_PER_YEAR;
