import { LIFE_STAGE_START_YEARS, type Skill } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf } from '../humans/model.js';
import { emit } from '../core/events.js';

/** ext: r5 C-SOCIETY — specialized occupations that emerge from what people actually do. */
export const OCCUPATIONS = [
  'leader', 'king', 'priest', 'prophet', 'messenger', 'elder', 'healer', 'carver', 'ferryman', 'farmer', 'hunter',
  'fisher', 'builder', 'crafter', 'storyteller', 'forager', 'scribe', 'star-reader', 'generalist',
] as const;
export type Occupation = (typeof OCCUPATIONS)[number];

/** The work a person is known for; roles win, then practiced skill, then knowledge. */
export function occupationFor(h: Human): Occupation {
  if (h.roles.includes('king')) return 'king';
  if (h.roles.includes('chief')) return 'leader';
  if (h.roles.includes('priest')) return 'priest';
  if (h.roles.includes('prophet')) return 'prophet';
  if (h.roles.includes('messenger')) return 'messenger';
  if (h.roles.includes('elder')) return 'elder';
  if (h.roles.includes('healer')) return 'healer';
  if (h.roles.includes('carver')) return 'carver';
  if (h.roles.includes('ferryman')) return 'ferryman';
  if (h.roles.includes('farmer')) return 'farmer';
  if (h.roles.includes('hunter')) return 'hunter';
  const skills: Array<[Skill, Occupation]> = [
    ['farming', 'farmer'], ['fishing', 'fisher'], ['hunting', 'hunter'], ['building', 'builder'],
    ['carving', 'carver'], ['healing', 'healer'], ['crafting', 'crafter'], ['speaking', 'storyteller'], ['foraging', 'forager'],
  ];
  for (const [skill, occ] of skills) if (h.skills[skill] >= 30) return occ;
  if (h.knowledge.includes('FARMING')) return 'farmer';
  if (h.knowledge.includes('FISHING')) return 'fisher';
  if (h.knowledge.includes('SPEAR') || h.knowledge.includes('STONE_TOOLS')) return 'hunter';
  if (h.knowledge.includes('POTTERY') || h.knowledge.includes('WEAVING')) return 'crafter';
  if (h.knowledge.includes('WRITING')) return 'scribe';
  if (h.knowledge.includes('ASTRONOMY')) return 'star-reader';
  if (h.knowledge.includes('MEDICINE')) return 'healer';
  if (h.knowledge.includes('HUT') || h.knowledge.includes('MASONRY')) return 'builder';
  return 'generalist';
}

/** Counts of living adults by occupation, in a deterministic order. */
export function specializationsFor(state: WorldState, peopleId: number): Array<{ occupation: Occupation; count: number }> {
  const counts = new Map<Occupation, number>();
  for (const h of state.humans) {
    if (!h.alive || h.peopleId !== peopleId || ageOf(h, state.tick) < LIFE_STAGE_START_YEARS.adult) continue;
    const occ = occupationFor(h);
    counts.set(occ, (counts.get(occ) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || OCCUPATIONS.indexOf(a[0]) - OCCUPATIONS.indexOf(b[0]))
    .map(([occupation, count]) => ({ occupation, count }));
}

function signature(list: ReadonlyArray<{ occupation: string; count: number }>): string {
  return list.map((x) => `${x.occupation}:${x.count}`).join(',');
}

/** Daily: record who does what. Change is conditional on real roles, skills and knowledge. */
export function labourDaily(state: WorldState): number {
  let changed = 0;
  for (const people of state.people) {
    const next = specializationsFor(state, people.id);
    const before = people.specializations ? signature(people.specializations) : '';
    if (signature(next) === before && people.specializations !== undefined) continue;
    people.specializations = next;
    changed += 1;
    if (next.length > 0) {
      emit(state, 'labour.changed', { peopleId: people.id, occupations: next.map((x) => ({ ...x })) });
    }
  }
  return changed;
}
