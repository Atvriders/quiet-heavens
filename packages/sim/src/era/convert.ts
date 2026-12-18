import { DISCOVERIES, calendarAt, type Discovery } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { tensionFor } from '../groups/tension.js';
import { ageOf, type Human } from '../humans/model.js';
import { ensurePhonology } from '../lexicon/phonology.js';
import { knowsCreator } from '../metrics/faith.js';
import { murmurPressure } from '../murmur/pressure.js';
import {
  ERA_PRIEST_SHARE,
  bandOf,
  emptyBandAwareness,
  emptyBandCounts,
  kIslandOf,
  landTilesOf,
  popOf,
  sortKnowledge,
  type EraAggregate,
  type EraMessenger,
  type EraModelState,
} from './model.js';

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

function centreOf(state: WorldState, peopleId: number): { x: number; y: number } {
  const own = state.settlements.filter((s) => s.peopleId === peopleId);
  if (own.length > 0) {
    return {
      x: own.reduce((s, q) => s + q.x, 0) / own.length,
      y: own.reduce((s, q) => s + q.y, 0) / own.length,
    };
  }
  const members = state.humans.filter((h) => h.alive && h.peopleId === peopleId);
  if (members.length > 0) {
    return {
      x: members.reduce((s, h) => s + h.x, 0) / members.length,
      y: members.reduce((s, h) => s + h.y, 0) / members.length,
    };
  }
  const meadow = state.map?.meadow ?? [0, 0];
  return { x: meadow[0], y: meadow[1] };
}

/** Does this people hold a tablet or stele that preserves a Creator-origin story? */
export function peopleHasCreatorInscription(state: WorldState, peopleId: number): boolean {
  for (const a of state.artifacts) {
    if (a.kind !== 'stele' && a.kind !== 'tablet') continue;
    if (a.storyId === undefined) continue;
    const story = state.stories.find((s) => s.id === a.storyId);
    if (!story) continue;
    if (story.originKind !== 'creator_message' && story.originKind !== 'commandment') continue;
    if (a.peopleId === peopleId) return true;
    if (a.peopleId === undefined) {
      const maker = state.humans.find((h) => h.id === a.makerId);
      if (maker && maker.peopleId === peopleId) return true;
    }
  }
  return false;
}

/** C-ERA conversion: every people's living members become one aggregate. */
function relicCounts(members: readonly Human[]): Array<{ storyId: number | null; count: number }> {
  const counts = new Map<number | null, number>();
  for (const h of members) {
    for (const slot of h.inventory) {
      if (!slot.relic) continue;
      const key = slot.relic.storyId;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([storyId, count]) => ({ storyId, count }))
    .sort((a, b) => (a.storyId ?? -1) - (b.storyId ?? -1));
}

export function aggregateFor(state: WorldState, peopleId: number): EraAggregate {
  const people = state.people.find((p) => p.id === peopleId);
  if (people) ensurePhonology(state, peopleId);
  const members = state.humans.filter((h) => h.alive && h.peopleId === peopleId);
  const bands = emptyBandCounts();
  const awareness = emptyBandAwareness();
  let knowers = 0;
  let faithSum = 0;
  let faithSq = 0;
  let devout = 0;
  const knowledge = new Set<Discovery>();
  for (const h of members) {
    const age = ageOf(h, state.tick);
    const b = bandOf(age);
    if (h.sex === 'F') bands.f[b]! += 1;
    else bands.m[b]! += 1;
    if (age >= 5 && h.belief.awareness >= 1) {
      const lvl = h.belief.awareness;
      if (lvl === 1) awareness[b]!.l1 += 1;
      else if (lvl === 2) awareness[b]!.l2 += 1;
      else awareness[b]!.l3 += 1;
    }
    if (knowsCreator(h)) {
      knowers += 1;
      faithSum += h.belief.faith;
      faithSq += h.belief.faith * h.belief.faith;
    }
    if (h.belief.devotions.some((d) => d.devotion > 0.5)) devout += 1;
    for (const d of h.knowledge) knowledge.add(d);
  }
  const pop = members.length;
  const kappa = pop > 0 ? clamp(knowers / pop, 0, 1) : 0;
  const mu = knowers > 0 ? clamp(faithSum / knowers, 0, 90) : 0;
  const sd = knowers > 0 ? Math.sqrt(Math.max(0, faithSq / knowers - mu * mu)) : 8;
  const sigma = clamp(sd, 5, 40);
  const devShare = pop > 0 ? clamp(devout / pop, 0, 1) : 0;
  const idols = state.deities.filter((d) => d.peopleId === peopleId && d.origin.kind === 'idol').length;
  const ownSettlements = state.settlements.filter((s) => s.peopleId === peopleId).length;
  const centre = centreOf(state, peopleId);
  // up to 5 founder names, by family line
  const founders = state.humans
    .filter((h) => h.peopleId === peopleId && h.parents[0] === null && h.parents[1] === null)
    .sort((a, b) => a.id - b.id)
    .map((h) => h.name.split(' ')[0] ?? h.name);
  const lineages = [...new Set(founders)].slice(0, 5);
  if (lineages.length < 5) {
    const oldest = members
      .slice()
      .sort((a, b) => a.birthTick - b.birthTick || a.id - b.id)
      .map((h) => h.name.split(' ')[0] ?? h.name);
    for (const n of oldest) {
      if (lineages.length >= 5) break;
      if (!lineages.includes(n)) lineages.push(n);
    }
  }
  const agg: EraAggregate = {
    peopleId,
    name: people?.name ?? 'a people',
    bands,
    awareness,
    kappa,
    mu,
    sigma,
    devShare,
    priests: idols > 0 ? Math.max(1, Math.round(ERA_PRIEST_SHARE * devShare * pop)) : 0,
    idols,
    hasTemple: state.structures.some((s) => s.kind === 'temple' && s.builtTick !== null),
    hasInscription: peopleHasCreatorInscription(state, peopleId),
    knowledge: sortKnowledge(knowledge),
    relics: relicCounts(members),
    foodSec: 0.5,
    settlements: Math.max(1, ownSettlements),
    tension: tensionFor(state, peopleId),
    murmurPressure: Math.round(murmurPressure(state) * 10) / 10,
    lineages,
    phi: 0,
    pop: 0,
    cx: centre.x,
    cy: centre.y,
  };
  agg.pop = popOf(agg);
  if (agg.pop !== pop) agg.pop = pop;
  return agg;
}

/**
 * C-ERA conversion entry point: build the model for an era of `years` starting
 * at the current tick. The weather alignment starts at the current day index.
 */
export function eraConvert(state: WorldState, years: number): EraModelState {
  const startDay = calendarAt(state.tick).dayIndex;
  const fromYear = calendarAt(state.tick).year;
  const aggregates: EraAggregate[] = [];
  for (const p of [...state.people].sort((a, b) => a.id - b.id)) {
    aggregates.push(aggregateFor(state, p.id));
  }
  let messenger: EraMessenger | null = null;
  if (state.messengerId !== null) {
    const h = state.humans.find((x) => x.id === state.messengerId);
    if (h && h.alive) {
      messenger = {
        humanId: h.id,
        name: h.name,
        peopleId: h.peopleId,
        ageYears: Math.floor(ageOf(h, state.tick)),
        alive: true,
      };
    }
  }
  // The active age's follower fraction becomes ϕ for the messenger's people.
  if (messenger && state.age.endTick === null) {
    const agg = aggregates.find((a) => a.peopleId === messenger!.peopleId);
    if (agg && agg.pop > 0) {
      const followers = state.humans.filter(
        (h) =>
          h.alive &&
          h.peopleId === messenger!.peopleId &&
          h.belief.messenger.messengerId === messenger!.humanId &&
          h.belief.messenger.status === 'follower',
      ).length;
      agg.phi = clamp(followers / agg.pop, 0, 1);
    }
  }
  const landTiles = landTilesOf(state);
  const names: Record<number, string> = {};
  const startPeoples: Array<{ peopleId: number; name: string }> = [];
  for (const p of state.people) {
    names[p.id] = p.name;
    startPeoples.push({ peopleId: p.id, name: p.name });
  }
  return {
    fromYear,
    toYear: fromYear + years - 1,
    startDay,
    startTick: state.tick,
    kIsland: kIslandOf(state),
    landTiles,
    murmurAwake: state.murmurAwakeTick !== null,
    messenger,
    aggregates,
    names,
    startPeoples,
    eventStart: state.eraEvents.length,
  };
}

export { DISCOVERIES };
