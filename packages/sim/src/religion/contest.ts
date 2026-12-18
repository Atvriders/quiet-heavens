import { calendarAt, Rng, TICKS_PER_DAY, tickAt } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { ProphecyState, StoryState, WorldState } from '../core/state.js';
import { addDevotion, maxDevotion } from './devotion.js';
import { isPriest } from './priests.js';
import { ageOf, clamp100 } from '../humans/model.js';
import type { Human } from '../humans/model.js';
import { getRegardRaw, invalidateRespect } from '../social/relationships.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { createMindRequest } from '../mind/triggers.js';
import { followChance } from '../ages/follow.js';
import { addOfferingPenalty } from './offerings.js';
import { claimProphecy } from './prophecy.js';

/** C-CONTEST: the messenger needs this many nearby adults to name the day. */
export const NAMED_DAY_AUDIENCE = 3;
export const NAMED_DAY_AUDIENCE_TILES = 6;
/** C-CONTEST: contenders hear a claim within this range, or by its story. */
export const CONTEST_HEARING_TILES = 6;
export const CONTEST_WITNESS_TILES = 8;
/** C-CONTEST: Eco chance of naming a told day, per occasion. */
export const NAMED_DAY_ECO_CHANCE = 0.8;
/** C-CONTEST: witness memory importance and offering penalty duration. */
export const CONTEST_MEMORY_IMPORTANCE = 8;
export const OFFERING_PENALTY_DAYS = 60;
export const OFFERING_PENALTY_FACTOR = 0.5;

const RAIN_TEXT = /\b(rain|storm|shower|downpour|wet|thunder)\b/i;

function dayNow(state: WorldState): number {
  return calendarAt(state.tick).dayIndex;
}

function adultsNear(state: WorldState, x: number, y: number, radius: number, excludeId: number): Human[] {
  return state.humans.filter(
    (h) =>
      h.alive &&
      h.id !== excludeId &&
      ageOf(h, state.tick) >= 16 &&
      Math.max(Math.abs(h.x - x), Math.abs(h.y - y)) <= radius,
  );
}

/** C-CONTEST: a told, unexpired weather fact about rain. */
export function namedDayRainFactFor(
  state: WorldState,
  h: Human,
): WorldState['facts'][number] | null {
  const today = dayNow(state);
  for (const pending of h.belief.pendingFacts) {
    const fact = state.facts.find((f) => f.id === pending.factId);
    if (!fact || fact.revealed || fact.kind !== 'future_weather') continue;
    if (fact.futureDay === undefined || fact.futureDay <= today) continue;
    if (!RAIN_TEXT.test(fact.text)) continue;
    return fact;
  }
  return null;
}

/** The public moment: the current messenger has a told rain fact and a crowd. */
export function namedDayOccasion(state: WorldState, h: Human): WorldState['facts'][number] | null {
  if (!h.alive || state.messengerId !== h.id) return null;
  const fact = namedDayRainFactFor(state, h);
  if (!fact) return null;
  if (adultsNear(state, h.x, h.y, NAMED_DAY_AUDIENCE_TILES, h.id).length < NAMED_DAY_AUDIENCE) return null;
  if (state.prophecies.some((p) => p.factId === fact.id)) return null;
  return fact;
}

/** C-CONTEST: name the told day in public (rain_on, exactDay). */
export function nameRainDay(
  state: WorldState,
  claimant: Human,
  fact: WorldState['facts'][number] | null = namedDayRainFactFor(state, claimant),
): ProphecyState | null {
  if (!claimant.alive || !fact) return null;
  if (fact.futureDay === undefined || fact.futureDay <= dayNow(state)) return null;
  if (state.prophecies.some((p) => p.factId === fact.id)) return null;
  if (adultsNear(state, claimant.x, claimant.y, NAMED_DAY_AUDIENCE_TILES, claimant.id).length < NAMED_DAY_AUDIENCE) {
    return null;
  }
  const top = maxDevotion(claimant);
  const deityId = claimant.belief.heardVoice
    ? 'creator'
    : top && top.devotion >= 0.5
      ? top.deityId
      : null;
  return claimProphecy(state, claimant, {
    kind: 'rain_on',
    text: `rain on day ${fact.futureDay + 1}`,
    deityId,
    exactDay: true,
    dueTick: tickAt(fact.futureDay, 0),
    factId: fact.id,
  });
}

/** C-CONTEST: any adult may name a day as a guess. */
export function claimRainOnGuess(state: WorldState, h: Human, day = dayNow(state) + 1): ProphecyState | null {
  if (!h.alive || ageOf(h, state.tick) < 16) return null;
  if (day <= dayNow(state)) return null;
  const top = maxDevotion(h);
  const deityId = h.belief.heardVoice ? 'creator' : top && top.devotion >= 0.5 ? top.deityId : null;
  return claimProphecy(state, h, {
    kind: 'rain_on',
    text: `rain on day ${day + 1}`,
    deityId,
    exactDay: true,
    dueTick: tickAt(day, 0),
    factId: null,
  });
}

/** Eco daily: p 0.8 per occasion that the current messenger names a told day. */
export function namedDayDaily(state: WorldState): void {
  const rng = new Rng([...state.rng.religion!] as [number, number, number, number]);
  let drew = false;
  for (const h of [...state.humans].sort((a, b) => a.id - b.id)) {
    const fact = namedDayOccasion(state, h);
    if (!fact) continue;
    drew = true;
    if (rng.next() < NAMED_DAY_ECO_CHANCE) nameRainDay(state, h, fact);
  }
  if (drew) state.rng.religion = rng.s;
}

function claimStory(state: WorldState, p: ProphecyState, claimant: Human): void {
  const story: StoryState = {
    id: ++state.counters.story!,
    originKind: 'prophecy',
    originalText: p.text,
    originTick: state.tick,
    importance: 8,
    prophecyId: p.id,
    versions: [
      {
        holderId: claimant.id,
        text: p.text,
        fidelity: 1,
        generation: claimant.generation,
        learnedTick: state.tick,
        fromId: null,
        written: false,
      },
    ],
  };
  state.stories.push(story);
}

/** Called by claimProphecy so a named-day claim can be heard by story. */
export function recordClaimStory(state: WorldState, p: ProphecyState, claimant: Human): void {
  if (p.kind === 'rain_on') claimStory(state, p, claimant);
}

/** C-CONTEST: who may contest — a priest of another deity or a fulfilled prophet. */
function hasContestStanding(state: WorldState, h: Human, p: ProphecyState): boolean {
  if (h.id === p.claimantId) return false;
  const priestOther = state.deities.some((d) => d.id !== p.deityId && isPriest(state, h, d.id));
  if (priestOther) return true;
  return state.prophecies.some((q) => q.claimantId === h.id && q.resolved && q.fulfilled === true);
}

function hearsClaim(state: WorldState, h: Human, p: ProphecyState): boolean {
  const claimant = state.humans.find((o) => o.id === p.claimantId);
  const x = p.claimX ?? claimant?.x;
  const y = p.claimY ?? claimant?.y;
  if (x !== undefined && y !== undefined) {
    if (Math.max(Math.abs(h.x - x), Math.abs(h.y - y)) <= CONTEST_HEARING_TILES) return true;
  }
  return state.stories.some(
    (s) =>
      s.prophecyId === p.id &&
      s.versions.some((v) => v.holderId === h.id && v.learnedTick >= state.tick - TICKS_PER_DAY),
  );
}

/** C-CONTEST: an adult who hears an exactDay claim and has standing. */
export function canContest(state: WorldState, h: Human, p: ProphecyState): boolean {
  if (!h.alive || h.id === p.claimantId) return false;
  if (ageOf(h, state.tick) < 16) return false;
  if (!p.exactDay || p.resolved || p.contesterId != null) return false;
  if (!hearsClaim(state, h, p)) return false;
  return hasContestStanding(state, h, p);
}

/** C-CONTEST Eco p = clamp(0.3 + 0.4·pride + 0.3·[pending/failed ≤30d], 0, 0.95). */
export function contestChance(state: WorldState, h: Human): number {
  const pending = state.prophecies.some((q) => q.claimantId === h.id && !q.resolved);
  const failedRecent = state.prophecies.some(
    (q) =>
      q.claimantId === h.id &&
      q.resolved &&
      q.fulfilled === false &&
      state.tick >= q.dueTick &&
      state.tick - q.dueTick <= 30 * TICKS_PER_DAY,
  );
  const p = 0.3 + 0.4 * h.traits.pride + (pending || failedRecent ? 0.3 : 0);
  return Math.max(0, Math.min(0.95, p));
}

function contesterDeityFor(state: WorldState, h: Human, p: ProphecyState): number | null {
  let best: { id: number; devotion: number } | null = null;
  for (const d of state.deities) {
    if (d.id === p.deityId || !isPriest(state, h, d.id)) continue;
    const devotion = h.belief.devotions.find((x) => x.deityId === d.id)?.devotion ?? 0;
    if (!best || devotion > best.devotion || (devotion === best.devotion && d.id < best.id)) {
      best = { id: d.id, devotion };
    }
  }
  if (best) return best.id;
  const top = maxDevotion(h);
  return top ? top.deityId : null;
}

/** C-CONTEST: the first eligible contester claims the contest. */
export function contestProphecy(state: WorldState, contester: Human, prophecyId: number): ProphecyState | null {
  const p = state.prophecies.find((q) => q.id === prophecyId);
  if (!p || !canContest(state, contester, p)) return null;
  p.contesterId = contester.id;
  p.contesterDeityId = contesterDeityFor(state, contester, p);
  const nearby = state.humans
    .filter(
      (h) =>
        h.alive &&
        h.id !== contester.id &&
        h.id !== p.claimantId &&
        Math.max(Math.abs(h.x - contester.x), Math.abs(h.y - contester.y)) <= CONTEST_WITNESS_TILES,
    )
    .map((h) => h.id);
  p.witnessIds = [...new Set([...p.witnessIds, ...nearby])]
    .filter((id) => id !== p.claimantId && id !== contester.id)
    .sort((a, b) => a - b)
    .slice(0, 200);
  emit(state, 'prophecy.contested', { prophecyId: p.id, contesterId: contester.id });
  return p;
}

/** Daily: offer/roll contests for unresolved exact-day claims. */
export function contestDaily(state: WorldState): void {
  for (const p of state.prophecies) {
    if (!p.exactDay || p.resolved || p.contesterId != null || state.tick >= p.dueTick) continue;
    const candidates = state.humans
      .filter((h) => canContest(state, h, p))
      .sort((a, b) => a.id - b.id);
    for (const h of candidates) {
      if (p.contestAskedIds?.includes(h.id)) continue;
      if (h.lod === 'FOCAL' || h.lod === 'ACTIVE') {
        (p.contestAskedIds ??= []).push(h.id);
        const claimant = state.humans.find((o) => o.id === p.claimantId);
        createMindRequest(
          state,
          'DECIDE',
          [h],
          {
            decision: 'contest_prophecy',
            prophecyId: p.id,
            contestChance: contestChance(state, h),
            questionText: `${claimant?.name ?? 'Someone'} says rain will fall on day ${calendarAt(p.dueTick).dayOfSeason}, that day and no other. Will you say they are wrong, before everyone?`,
            options: [
              { id: 'contest', label: 'contest' },
              { id: 'let_it_pass', label: 'let it pass' },
            ],
            deadlineTick: state.tick + TICKS_PER_DAY,
          },
          { priority: 2 },
        );
      } else {
        const rng = new Rng([...state.rng.religion!] as [number, number, number, number]);
        const roll = rng.next();
        state.rng.religion = rng.s;
        if (roll < contestChance(state, h)) {
          contestProphecy(state, h, p.id);
          break;
        }
      }
    }
  }
}

/** C-CONTEST resolution: respect, memory, following, trust and offerings. */
export function contestOutcome(state: WorldState, p: ProphecyState): void {
  if (p.contesterId == null || p.fulfilled === null) return;
  const claimant = state.humans.find((h) => h.id === p.claimantId);
  const contester = state.humans.find((h) => h.id === p.contesterId);
  const winnerId = p.fulfilled ? p.claimantId : p.contesterId;
  const loserId = p.fulfilled ? p.contesterId : p.claimantId;
  const loserDeity = p.fulfilled ? p.contesterDeityId ?? null : typeof p.deityId === 'number' ? p.deityId : null;
  const messengerProphet = p.fulfilled && p.claimantId === state.messengerId && claimant?.alive === true;
  for (const id of p.witnessIds) {
    const w = state.humans.find((h) => h.id === id && h.alive);
    if (!w) continue;
    const win = getRegardRaw(state, w.id, winnerId);
    win.respect = clamp100(win.respect + 10);
    const lose = getRegardRaw(state, w.id, loserId);
    lose.respect = clamp100(lose.respect - 15);
    emitMemoryWrite(state, w.id, {
      kind: 'observation',
      text: 'I remember who named the day',
      importance: CONTEST_MEMORY_IMPORTANCE,
      people: [winnerId, loserId],
      tags: ['prophecy', 'contest'],
    });
    if (messengerProphet) {
      const isFollower =
        w.belief.messenger.messengerId === p.claimantId && w.belief.messenger.status === 'follower';
      if (!isFollower && claimant) {
        p.followAskedIds ??= [];
        if (!p.followAskedIds.includes(w.id)) {
          p.followAskedIds.push(w.id);
          const boosted = Math.min(1, followChance(state, w, claimant) + 0.25);
          createMindRequest(
            state,
            'DECIDE',
            [w],
            {
              decision: 'follow_messenger',
              messengerId: claimant.id,
              messengerName: claimant.name,
              joinChance: boosted,
              ecoFollowChance: boosted,
              options: [
                { id: 'follow', label: 'follow' },
                { id: 'refuse', label: 'refuse' },
              ],
              deadlineTick: state.tick + 24,
            },
            { priority: 2 },
          );
        }
      }
      if (p.contesterDeityId != null) addDevotion(state, w, p.contesterDeityId, -0.1);
      if (w.belief.heardVoice) {
        w.belief.trustInVoice = Math.min(1, w.belief.trustInVoice + 0.1);
      }
    }
    if (loserDeity != null) {
      addOfferingPenalty(
        state,
        w.id,
        loserDeity,
        OFFERING_PENALTY_FACTOR,
        state.tick + OFFERING_PENALTY_DAYS * TICKS_PER_DAY,
      );
    }
  }
  invalidateRespect(state);
  void contester;
}
