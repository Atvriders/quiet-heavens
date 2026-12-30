import { calendarAt, Rng, TICKS_PER_DAY, TICKS_PER_YEAR } from '@qh/contracts';
import { emit } from '../core/events.js';
import type { PersecutionState } from '../core/state.js';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf, clamp100, moveIn } from '../humans/model.js';
import { setFollowerStatus } from '../ages/follow.js';
import { getRegardRaw, invalidateRespect } from '../social/relationships.js';
import { isPriest } from './priests.js';
import { addDevotion, devotionTo, maxDevotion } from './devotion.js';
import { createMindRequest } from '../mind/triggers.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { isKinOfTarget } from '../mob/defend.js';
import { incite } from '../mob/incite.js';
import { startAction } from '../humans/actions.js';
import { OFFERING_FOODS, offerAt } from './offerings.js';
import { burnArtifactsAt } from '../items/relics.js';
import { recordBurnedStructure } from '../build/basic.js';

/** C-PERSECUTION constants. */
export const PERSECUTION_FALL_RATIO = 0.6;
export const PERSECUTION_MIN_FOLLOWERS = 3;
export const PERSECUTION_FOLLOWER_RANGE = 30;
export const PERSECUTION_RECENT_DAYS = 30;
export const PERSECUTION_BASE_CHANCE = 0.05;
export const PERSECUTION_WHISPER_CHANCE = 0.1;
export const PERSECUTION_WHISPER_DAYS = 7;
export const PERSECUTION_MAX_AGENTS = 4;
export const PERSECUTION_AGENT_DEVOTION = 0.5;
export const PERSECUTION_AGENT_AFFINITY = 20;
export const PERSECUTION_MARK_HOUR = 22;
export const PERSECUTION_BURN_DELAY_DAYS = 2;
export const PERSECUTION_WITNESS_TILES = 10;
export const PERSECUTION_FEAR_DAYS = 60;
export const PERSECUTION_TIMEOUT_DAYS = 120;
export const PERSECUTION_KIN_AFFINITY = 60;
export const PERSECUTION_DEFEND_CHANCE = 0.3;
export const PERSECUTION_DELAY_CHANCE = 0.5;
export const PERSECUTION_MOB_CHANCE = 0.5;
export const PERSECUTION_STAKE_ROLES = ['ferryman', 'healer', 'farmer', 'hunter', 'carver'] as const;

const DWELLING_KINDS = new Set(['hut', 'lean_to']);

function dayNow(state: WorldState): number {
  return calendarAt(state.tick).dayIndex;
}

function rngReligion(state: WorldState): Rng {
  return new Rng([...state.rng.religion!] as [number, number, number, number]);
}

function saveReligion(state: WorldState, rng: Rng): void {
  state.rng.religion = rng.s;
}

function addFearEmotion(state: WorldState, h: Human): void {
  if (!h.alive) return;
  const day = dayNow(state);
  const row = (state.mindTagsDaily[`${day}:${h.id}`] ??= {
    count: 0,
    stanceSum: 0,
    mentions: 0,
    thinks: 0,
    emotions: {},
    signatures: {},
  });
  row.emotions.fear = (row.emotions.fear ?? 0) + 1;
}

/** C-PERSECUTION: the priest/chief's main deity (highest devotion / priestly god). */
export function mainDeityIdFor(state: WorldState, h: Human): number | null {
  for (const d of state.deities) {
    if (isPriest(state, h, d.id)) return d.id;
  }
  const top = maxDevotion(h);
  if (top && top.devotion >= 0.5) return top.deityId;
  const peopleDeity = state.deities.find((d) => d.peopleId === h.peopleId);
  return peopleDeity?.id ?? null;
}

export function isPriestOrChief(state: WorldState, h: Human): boolean {
  if (h.roles.includes('priest') || h.roles.includes('chief')) return true;
  return state.deities.some((d) => isPriest(state, h, d.id));
}

export interface OfferingWindow {
  recent: number;
  prior: number;
  fell: boolean;
}

/** Offerings to a deity in days 0–30 vs 31–60 (measured from the current tick). */
export function offeringWindow(state: WorldState, deityId: number): OfferingWindow {
  const log = state.offeringLog ?? [];
  const recentStart = state.tick - PERSECUTION_RECENT_DAYS * TICKS_PER_DAY;
  const priorStart = state.tick - 2 * PERSECUTION_RECENT_DAYS * TICKS_PER_DAY;
  let recent = 0;
  let prior = 0;
  for (const o of log) {
    if (o.deityId !== deityId) continue;
    if (o.tick > recentStart && o.tick <= state.tick) recent += 1;
    else if (o.tick > priorStart && o.tick <= recentStart) prior += 1;
  }
  return { recent, prior, fell: prior > 0 && recent <= PERSECUTION_FALL_RATIO * prior };
}

function followersOfMessenger(state: WorldState): Human[] {
  if (state.messengerId === null) return [];
  return state.humans.filter(
    (h) =>
      h.alive &&
      h.id !== state.messengerId &&
      h.belief.messenger.messengerId === state.messengerId &&
      h.belief.messenger.status === 'follower',
  );
}

function nearCenter(state: WorldState, h: Human): { x: number; y: number } {
  const settlements = state.settlements.filter((s) => s.peopleId === h.peopleId);
  let best: { x: number; y: number } = { x: h.x, y: h.y };
  let bestD = Infinity;
  for (const s of settlements) {
    const d = Math.max(Math.abs(s.x - h.x), Math.abs(s.y - h.y));
    if (d < bestD) {
      bestD = d;
      best = { x: s.x, y: s.y };
    }
  }
  return best;
}

export function followersNear(state: WorldState, h: Human): number {
  const c = nearCenter(state, h);
  return followersOfMessenger(state).filter(
    (f) => Math.max(Math.abs(f.x - c.x), Math.abs(f.y - c.y)) <= PERSECUTION_FOLLOWER_RANGE,
  ).length;
}

function running(state: WorldState, persecutorId: number): PersecutionState | null {
  return (
    state.persecutions.find((p) => p.persecutorId === persecutorId && p.endedTick === null) ?? null
  );
}

/** C-PERSECUTION rule 1: trigger conditions (counter is checked when the tally starts). */
export function persecutionConditionsMet(state: WorldState, h: Human): boolean {
  if (!h.alive || !isPriestOrChief(state, h)) return false;
  if (running(state, h.id)) return false;
  const deityId = mainDeityIdFor(state, h);
  if (deityId === null) return false;
  if (!offeringWindow(state, deityId).fell) return false;
  if (state.messengerId === null) return false;
  return followersNear(state, h) >= PERSECUTION_MIN_FOLLOWERS;
}

function hasRecentAnger(state: WorldState, h: Human): boolean {
  const today = dayNow(state);
  for (let d = today - 2; d <= today; d++) {
    const row = state.mindTagsDaily[`${d}:${h.id}`];
    if (row && (row.emotions.anger ?? 0) > 0) return true;
  }
  return false;
}

export function perceivedMakeItCostRecent(state: WorldState, h: Human, days = PERSECUTION_WHISPER_DAYS): boolean {
  const cutoff = state.tick - days * TICKS_PER_DAY;
  return state.murmur.whispers.some(
    (w) =>
      w.targetId === h.id &&
      w.tactic === 'make_it_cost' &&
      w.perceived &&
      w.placedTick >= cutoff,
  );
}

/** C-PERSECUTION Eco daily p: 0.05, 0.1 after a perceived make_it_cost whisper, only if pride>=.4 or anger. */
export function persecutionChance(state: WorldState, h: Human): number {
  if (!(h.traits.pride >= 0.4 || hasRecentAnger(state, h))) return 0;
  return perceivedMakeItCostRecent(state, h) ? PERSECUTION_WHISPER_CHANCE : PERSECUTION_BASE_CHANCE;
}

/** C-MURMUR make_it_cost target: priest/chief whose offerings fell >=40% while followers grew. */
export function isMakeItCostTarget(state: WorldState, h: Human): boolean {
  if (!h.alive || !isPriestOrChief(state, h)) return false;
  const deityId = mainDeityIdFor(state, h);
  if (deityId === null) return false;
  if (!offeringWindow(state, deityId).fell) return false;
  return state.messengerId !== null && followersOfMessenger(state).length > 0;
}

/** C-PERSECUTION tally counter: a COUNTING knower of P's people with highest affinity to P. */
export function counterFor(state: WorldState, persecutor: Human): Human | null {
  const candidates = state.humans.filter(
    (h) =>
      h.alive &&
      h.peopleId === persecutor.peopleId &&
      h.knowledge.includes('COUNTING'),
  );
  if (candidates.length === 0) return null;
  if (candidates.some((c) => c.id === persecutor.id)) return persecutor;
  return [...candidates].sort(
    (a, b) =>
      getRegardRaw(state, b.id, persecutor.id).affinity -
        getRegardRaw(state, a.id, persecutor.id).affinity || a.id - b.id,
  )[0]!;
}

function knownToPeople(state: WorldState, persecutor: Human, target: Human): boolean {
  if (target.peopleId === persecutor.peopleId) return true;
  const samePeople = new Set(
    state.humans.filter((h) => h.peopleId === persecutor.peopleId).map((h) => h.id),
  );
  return (state.preachingLog ?? []).some((log) => {
    const involved = [log.speakerId, ...log.listenerIds];
    if (!involved.includes(target.id)) return false;
    return involved.some((id) => samePeople.has(id));
  });
}

/** Living followers known to P's people (preached, seen at preaching, or same people). */
export function knownFollowers(state: WorldState, persecutor: Human): Human[] {
  if (state.messengerId === null) return [];
  return state.humans.filter(
    (h) =>
      h.alive &&
      h.id !== persecutor.id &&
      h.id !== state.messengerId &&
      h.belief.messenger.messengerId === state.messengerId &&
      h.belief.messenger.status === 'follower' &&
      knownToPeople(state, persecutor, h),
  );
}

function householdOf(state: WorldState, h: Human): Human[] {
  if (h.householdId === null) return [h];
  const hh = state.households.find((x) => x.id === h.householdId);
  if (!hh) return [h];
  const members = hh.memberIds
    .map((id) => state.humans.find((o) => o.id === id && o.alive))
    .filter((o): o is Human => o !== undefined);
  return members.length > 0 ? members : [h];
}

function isFollowerOfCurrent(state: WorldState, h: Human): boolean {
  return (
    state.messengerId !== null &&
    h.alive &&
    h.belief.messenger.messengerId === state.messengerId &&
    h.belief.messenger.status === 'follower'
  );
}

function ownsKind(state: WorldState, h: Human, kinds: Set<string>): boolean {
  const hh = state.households.find((x) => x.id === h.householdId);
  return state.structures.some((s) => {
    if (!kinds.has(s.kind)) return false;
    if (s.ownerId === h.id) return true;
    return hh?.homeStructureId === s.id && DWELLING_KINDS.has(s.kind);
  });
}

/** C-PERSECUTION stake: 3 dwelling + 2 raft/pen/granary + non-follower household + 2 role. */
export function stakeOf(state: WorldState, h: Human): number {
  const dwelling = ownsKind(state, h, DWELLING_KINDS) ? 3 : 0;
  const extra = ownsKind(state, h, new Set(['raft', 'pen', 'granary'])) ? 2 : 0;
  const householdNonFollowers = householdOf(state, h).filter(
    (o) => o.id !== h.id && !isFollowerOfCurrent(state, o),
  ).length;
  const role = h.roles.some((r) => (PERSECUTION_STAKE_ROLES as readonly string[]).includes(r)) ? 2 : 0;
  return dwelling + extra + householdNonFollowers + role;
}

/** The tally order: highest stake first, ties by id. */
export function orderedTargets(state: WorldState, persecutor: Human): Human[] {
  return knownFollowers(state, persecutor).sort(
    (a, b) => stakeOf(state, b) - stakeOf(state, a) || a.id - b.id,
  );
}

/** C-PERSECUTION rule 2: counter + ordered list; emits persecution.list. */
export function startPersecution(state: WorldState, persecutor: Human): PersecutionState | null {
  if (!persecutor.alive || running(state, persecutor.id)) return null;
  const counter = counterFor(state, persecutor);
  if (!counter) return null; // no counter, no tally
  const targets = orderedTargets(state, persecutor);
  if (targets.length === 0) return null;
  const deityId = mainDeityIdFor(state, persecutor);
  const id = ++state.counters.persecution!;
  const p: PersecutionState = {
    id,
    persecutorId: persecutor.id,
    counterId: counter.id,
    targets: targets.map((t) => t.id),
    done: [],
    startedTick: state.tick,
    endedTick: null,
    endReason: null,
    deityId,
    marks: [],
  };
  state.persecutions.push(p);
  emit(state, 'persecution.list', {
    persecutionId: id,
    persecutorId: persecutor.id,
    counterId: counter.id,
    targetIds: p.targets,
  });
  return p;
}

function stampActionData(h: Human, entries: Record<string, number | string | null>): void {
  const action = (h as unknown as { action: { data: Record<string, number | string | null> } | null }).action;
  if (action) Object.assign(action.data, entries);
}

function dwellingOf(state: WorldState, h: Human): WorldState['structures'][number] | null {
  const hh = state.households.find((x) => x.id === h.householdId);
  if (hh?.homeStructureId != null) {
    const home = state.structures.find((s) => s.id === hh.homeStructureId);
    if (home && DWELLING_KINDS.has(home.kind)) return home;
  }
  return (
    state.structures.find(
      (s) => s.ownerId === h.id && DWELLING_KINDS.has(s.kind),
    ) ?? null
  );
}

/** C-PERSECUTION rule 3: up to 4 adult devotees with affinity >= 20, nearest first. */
export function eligibleMarkingAgents(
  state: WorldState,
  p: PersecutionState,
  target: Human,
): Human[] {
  if (p.deityId === null) return [];
  const persecutor = state.humans.find((h) => h.id === p.persecutorId && h.alive);
  if (!persecutor) return [];
  const home = dwellingOf(state, target);
  const cx = home?.x ?? target.x;
  const cy = home?.y ?? target.y;
  return state.humans
    .filter(
      (h) =>
        h.alive &&
        ageOf(h, state.tick) >= 16 &&
        h.id !== p.persecutorId &&
        h.id !== target.id &&
        devotionTo(h, p.deityId!) >= PERSECUTION_AGENT_DEVOTION &&
        getRegardRaw(state, h.id, p.persecutorId).affinity >= PERSECUTION_AGENT_AFFINITY,
    )
    .sort(
      (a, b) =>
        Math.max(Math.abs(a.x - cx), Math.abs(a.y - cy)) -
          Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy)) || a.id - b.id,
    )
    .slice(0, PERSECUTION_MAX_AGENTS);
}

function witnessesNear(state: WorldState, x: number, y: number, radius: number): Human[] {
  return state.humans.filter(
    (h) =>
      h.alive && Math.max(Math.abs(h.x - x), Math.abs(h.y - y)) <= radius,
  );
}

function recordWitnesses(
  state: WorldState,
  humans: Human[],
  kind: 'marking' | 'burning',
  targetId: number,
): void {
  const log = (state.persecutionWitnesses ??= []);
  for (const h of humans) log.push({ humanId: h.id, tick: state.tick, kind, targetId });
}

/** C-PERSECUTION §Recant: pure formula. */
export interface RecantInputs {
  fear: number;
  stake: number;
  householdNonFollower: boolean;
  trustInVoice: number;
  faith: number;
  holdsRelic: boolean;
  stoodPenalty?: number;
}

export function recantProbability(i: RecantInputs): number {
  const p =
    0.2 +
    0.4 * Math.max(0, Math.min(1, i.fear)) +
    0.1 * i.stake +
    0.2 * (i.householdNonFollower ? 1 : 0) -
    0.35 * i.trustInVoice -
    0.3 * (i.faith / 100) -
    0.2 * (i.holdsRelic ? 1 : 0) -
    (i.stoodPenalty ?? 0);
  return Math.max(0.05, Math.min(0.95, p));
}

/** C-RELICS stub until P10.5. */
export function holdsRelic(_state: WorldState, h: Human): boolean {
  if (h.relicHeld === true) return true;
  return h.inventory.some((slot) => (slot as { relic?: unknown }).relic !== undefined);
}

function recentFear(state: WorldState, h: Human): number {
  const today = dayNow(state);
  let total = 0;
  for (let d = today - 2; d <= today; d++) {
    total += state.mindTagsDaily[`${d}:${h.id}`]?.emotions.fear ?? 0;
  }
  return Math.max(0, Math.min(1, total));
}

/** C-PERSECUTION §Recant Eco p_recant from live state (overridable for formula tests). */
export function recantChance(
  state: WorldState,
  h: Human,
  opts: Partial<RecantInputs> = {},
): number {
  const householdNonFollower =
    opts.householdNonFollower ??
    householdOf(state, h).some((o) => o.id !== h.id && !isFollowerOfCurrent(state, o));
  return recantProbability({
    fear: opts.fear ?? recentFear(state, h),
    stake: opts.stake ?? stakeOf(state, h),
    householdNonFollower,
    trustInVoice: opts.trustInVoice ?? h.belief.trustInVoice,
    faith: opts.faith ?? h.belief.faith,
    holdsRelic: opts.holdsRelic ?? holdsRelic(state, h),
    stoodPenalty: opts.stoodPenalty ?? h.recantPenalty ?? 0,
  });
}

/** Eco recant on the religion stream: recant with p, else flee p 0.15, else stand. */
export function rollEcoRecant(state: WorldState, h: Human): 'recant' | 'flee' | 'stand' {
  const p = recantChance(state, h);
  const rng = rngReligion(state);
  let choice: 'recant' | 'flee' | 'stand';
  if (rng.next() < p) choice = 'recant';
  else if (rng.next() < 0.15) choice = 'flee';
  else choice = 'stand';
  saveReligion(state, rng);
  return choice;
}

function offerRecantAtSite(state: WorldState, h: Human, deityId: number | null): void {
  if (deityId === null) return;
  const idol = state.artifacts.find((a) => a.kind === 'idol' && a.deityId === deityId);
  const site = idol ?? state.structures.find((s) => (s.kind === 'temple' || s.kind === 'shrine') && s.builtTick !== null);
  if (site) {
    h.x = site.x | 0;
    h.y = site.y | 0;
  }
  const hasFood = h.inventory.some(
    (slot) => slot.qty > 0 && (OFFERING_FOODS as readonly string[]).includes(slot.item),
  );
  if (hasFood) offerAt(state, h, { deityId });
  addDevotion(state, h, deityId, 0.2);
}

function moveToMessengerHousehold(state: WorldState, h: Human): void {
  const msger =
    (state.messengerId !== null
      ? state.humans.find((x) => x.id === state.messengerId && x.alive)
      : undefined) ??
    state.humans.find((x) => x.id === h.belief.messenger.messengerId && x.alive);
  if (!msger) return;
  const old = state.households.find((x) => x.id === h.householdId);
  if (old) old.memberIds = old.memberIds.filter((id) => id !== h.id);
  let target = state.households.find((x) => x.id === msger.householdId);
  if (!target) {
    target = {
      id: state.households.length + 1,
      peopleId: msger.peopleId,
      memberIds: [msger.id],
      homeStructureId: null,
      createdTick: state.tick,
    };
    state.households.push(target);
    msger.householdId = target.id;
  }
  if (!target.memberIds.includes(h.id)) target.memberIds.push(h.id);
  h.householdId = target.id;
  moveIn(h, msger.homeX, msger.homeY);
}

/** C-PERSECUTION §Recant: recant / stand / flee effects. */
export function resolveRecantOrStand(
  state: WorldState,
  h: Human,
  persecutionId: number,
  choice: string,
): 'recant' | 'stand' | 'flee' {
  const p = state.persecutions.find((x) => x.id === persecutionId);
  const c = choice.toLowerCase();
  const outcome: 'recant' | 'stand' | 'flee' = /flee/.test(c)
    ? 'flee'
    : /recant|take.*back/.test(c) && !/stand/.test(c)
      ? 'recant'
      : 'stand';
  if (!p) {
    if (outcome === 'recant') setFollowerStatus(state, h, state.messengerId ?? 0, 'recanted');
    return outcome;
  }
  if (outcome === 'recant') {
    const messengerId = h.belief.messenger.messengerId ?? state.messengerId ?? 0;
    setFollowerStatus(state, h, messengerId, 'recanted');
    h.recantedUntilTick = state.tick + TICKS_PER_YEAR;
    if (!p.done.includes(h.id)) p.done.push(h.id); // removed from tally; property spared
    offerRecantAtSite(state, h, p.deityId);
    const witnessIds = new Set<number>();
    for (const w of state.persecutionWitnesses ?? []) {
      if (w.kind === 'marking' && w.targetId === h.id && w.tick >= p.startedTick - TICKS_PER_DAY) {
        witnessIds.add(w.humanId);
      }
    }
    if (witnessIds.size === 0) {
      for (const o of state.humans) {
        if (o.alive && o.id !== h.id && o.id !== p.persecutorId && Math.max(Math.abs(o.x - h.x), Math.abs(o.y - h.y)) <= PERSECUTION_WITNESS_TILES) {
          witnessIds.add(o.id);
        }
      }
    }
    for (const id of witnessIds) {
      if (id === p.persecutorId) continue;
      const w = state.humans.find((o) => o.id === id && o.alive);
      if (!w) continue;
      const r = getRegardRaw(state, w.id, p.persecutorId);
      r.respect = clamp100(r.respect + 5);
    }
    invalidateRespect(state);
    emitMemoryWrite(state, h.id, {
      kind: 'observation',
      text: 'I took it back at the temple. I will not follow again.',
      importance: 9,
      people: [p.persecutorId],
      tags: ['persecution', 'recant'],
    });
    checkPersecutionEnd(state, p);
  } else if (outcome === 'stand') {
    const followers = state.humans.filter(
      (o) =>
        o.alive &&
        o.id !== h.id &&
        o.belief.messenger.status === 'follower' &&
        (state.messengerId === null || o.belief.messenger.messengerId === state.messengerId),
    );
    for (const o of followers) {
      const r = getRegardRaw(state, o.id, h.id);
      r.respect = clamp100(r.respect + 10);
    }
    invalidateRespect(state);
    h.recantPenalty = Math.min(0.95, (h.recantPenalty ?? 0) + 0.15);
    emitMemoryWrite(state, h.id, {
      kind: 'observation',
      text: 'I stood when they marked my door.',
      importance: 9,
      people: [p.persecutorId],
      tags: ['persecution', 'stand'],
    });
  } else {
    moveToMessengerHousehold(state, h);
    emitMemoryWrite(state, h.id, {
      kind: 'observation',
      text: 'I fled to the messenger.',
      importance: 9,
      people: [p.persecutorId],
      tags: ['persecution', 'flee'],
    });
  }
  return outcome;
}

/** C-PERSECUTION rule 3: mark the next target's door at 22:00. */
export function markNextDoor(
  state: WorldState,
  p: PersecutionState,
): PersecutionState['marks'][number] | null {
  if (p.endedTick !== null) return null;
  const today = dayNow(state);
  if (p.lastMarkedDay === today) return null;
  let target: Human | null = null;
  for (const id of p.targets) {
    if (p.done.includes(id)) continue;
    if (p.marks.some((m) => m.targetId === id)) continue;
    const h = state.humans.find((o) => o.id === id && o.alive);
    if (!h || !isFollowerOfCurrent(state, h)) {
      if (!p.done.includes(id)) p.done.push(id);
      continue;
    }
    target = h;
    break;
  }
  if (!target) return null;
  const agents = eligibleMarkingAgents(state, p, target);
  if (agents.length === 0) return null;
  const home = dwellingOf(state, target);
  const structureId = home?.id ?? 0;
  const mark: PersecutionState['marks'][number] = {
    targetId: target.id,
    structureId,
    markedTick: state.tick,
    burnTick: state.tick + PERSECUTION_BURN_DELAY_DAYS * TICKS_PER_DAY,
    agents: agents.map((a) => a.id),
    burned: false,
    mobDueTick:
      target.id === state.ageFirstFollowerId || target.roles.includes('ferryman')
        ? state.tick + TICKS_PER_DAY
        : null,
    mobDone: false,
  };
  p.marks.push(mark);
  p.lastMarkedDay = today;
  emit(state, 'persecution.marked', { persecutionId: p.id, targetId: target.id, structureId });

  const household = householdOf(state, target);
  for (const member of household) {
    addFearEmotion(state, member);
    emitMemoryWrite(state, member.id, {
      kind: 'observation',
      text: 'They marked our door.',
      importance: 8,
      people: [p.persecutorId, target.id],
      tags: ['persecution'],
    });
  }
  const cx = home?.x ?? target.x;
  const cy = home?.y ?? target.y;
  const witnesses = witnessesNear(state, cx, cy, PERSECUTION_WITNESS_TILES);
  for (const w of witnesses) addFearEmotion(state, w);
  recordWitnesses(state, witnesses, 'marking', target.id);

  const pRecant = recantChance(state, target);
  if (target.lod === 'FOCAL' || target.lod === 'ACTIVE') {
    createMindRequest(
      state,
      'DECIDE',
      [target],
      {
        decision: 'recant_or_stand',
        persecutionId: p.id,
        targetId: target.id,
        stake: stakeOf(state, target),
        pRecant,
        questionText: `A mark was made on your door in the night. ${state.humans.find((x) => x.id === p.persecutorId)?.name ?? 'Someone'} wants you to take back what you said about the voice.`,
        options: [
          { id: 'recant', label: 'recant' },
          { id: 'stand', label: 'stand' },
          { id: 'flee', label: 'flee' },
        ],
        deadlineTick: state.tick + TICKS_PER_DAY,
      },
      { priority: 2 },
    );
  } else {
    const choice = rollEcoRecant(state, target);
    resolveRecantOrStand(state, target, p.id, choice);
  }

  // Agents visibly begin MARK_DOOR (1 tick); the mark itself is recorded above.
  if (structureId !== 0) {
    for (const a of agents) {
      if (a.action) continue;
      const ok = startAction(state, a, 'MARK_DOOR', { kind: 'structure', id: structureId });
      if (ok) {
        stampActionData(a, { autoMarked: 1, persecutionId: p.id, targetId: target.id });
      }
    }
  }
  return mark;
}

function isOwnedForBurn(state: WorldState, h: Human, s: WorldState['structures'][number]): boolean {
  if (s.ownerId === h.id) return true;
  const hh = state.households.find((x) => x.id === h.householdId);
  return hh?.homeStructureId === s.id && DWELLING_KINDS.has(s.kind);
}

const BURN_RANK: Record<string, number> = { hut: 4, lean_to: 4, raft: 3, pen: 2, granary: 1 };

/** C-PERSECUTION rule 4: target's highest-stake structure (dwelling > raft > pen > granary). */
export function bestBurnStructure(
  state: WorldState,
  target: Human,
  preferredId?: number,
): WorldState['structures'][number] | null {
  const owned = state.structures.filter(
    (s) =>
      BURN_RANK[s.kind] !== undefined &&
      isOwnedForBurn(state, target, s) &&
      s.condition > 0,
  );
  if (owned.length === 0) {
    const preferred = preferredId ? state.structures.find((s) => s.id === preferredId) : undefined;
    return preferred ?? null;
  }
  return [...owned].sort(
    (a, b) =>
      (BURN_RANK[b.kind] ?? 0) - (BURN_RANK[a.kind] ?? 0) ||
      b.condition - a.condition ||
      a.id - b.id,
  )[0]!;
}

function collapseStructure(state: WorldState, structureId: number): void {
  const s = state.structures.find((x) => x.id === structureId);
  if (!s) return;
  s.condition = 0;
  if (s.storage) s.storage.length = 0; // items stored in it are lost
  state.structures = state.structures.filter((x) => x.id !== structureId);
  for (const hh of state.households) {
    if (hh.homeStructureId === structureId) hh.homeStructureId = null;
  }
  for (const h of state.humans) {
    if (h.action && h.action.target?.kind === 'structure' && h.action.target.id === structureId) {
      h.action = null;
    }
  }
}

/** C-PERSECUTION rule 4: kin adults with affinity >= 60 to the target. */
export function kinDefendersFor(state: WorldState, target: Human): Human[] {
  return state.humans
    .filter(
      (h) =>
        h.alive &&
        h.id !== target.id &&
        ageOf(h, state.tick) >= 16 &&
        isKinOfTarget(state, h, target) &&
        getRegardRaw(state, h.id, target.id).affinity >= PERSECUTION_KIN_AFFINITY,
    )
    .sort(
      (a, b) =>
        getRegardRaw(state, b.id, target.id).affinity -
          getRegardRaw(state, a.id, target.id).affinity || a.id - b.id,
    );
}

/** A kin defender may defend (p 0.3); if they do, the burning is put off one night (p 0.5). */
export function attemptKinDefense(
  state: WorldState,
  p: PersecutionState,
  mark: PersecutionState['marks'][number],
): boolean {
  const target = state.humans.find((h) => h.id === mark.targetId && h.alive);
  if (!target) return false;
  const defenders = kinDefendersFor(state, target);
  if (defenders.length === 0) return false;
  if (mark.defenseCheckedTick === state.tick) return false;
  mark.defenseCheckedTick = state.tick;
  const rng = rngReligion(state);
  const defends = rng.next() < PERSECUTION_DEFEND_CHANCE;
  const delay = defends && rng.next() < PERSECUTION_DELAY_CHANCE;
  saveReligion(state, rng);
  if (delay) {
    mark.burnTick += TICKS_PER_DAY;
    return true;
  }
  void p;
  return false;
}

/** C-PERSECUTION rule 4: burn a still-following target's best structure. */
export function burnMarkedStructure(
  state: WorldState,
  p: PersecutionState,
  mark: PersecutionState['marks'][number],
): boolean {
  if (mark.burned) return false;
  const target = state.humans.find((h) => h.id === mark.targetId && h.alive);
  if (!target || !isFollowerOfCurrent(state, target)) return false;
  const agents = mark.agents
    .map((id) => state.humans.find((h) => h.id === id && h.alive))
    .filter((h): h is Human => h !== undefined);
  // C-PERSECUTION: BURN needs FIRE known by an agent.
  if (!agents.some((a) => a.knowledge.includes('FIRE'))) return false;
  if (attemptKinDefense(state, p, mark)) return false;
  const best = bestBurnStructure(state, target, mark.structureId);
  if (!best) return false;
  const structureId = best.id;
  const bx = best.x;
  const by = best.y;
  for (const a of agents) {
    if (!a.knowledge.includes('FIRE') || a.action) continue;
    const ok = startAction(state, a, 'BURN', { kind: 'structure', id: structureId });
    if (ok) {
      stampActionData(a, { autoBurned: 1, persecutionId: p.id, targetId: target.id });
    }
  }
  collapseStructure(state, structureId);
  recordBurnedStructure(state, { id: structureId, kind: best.kind, x: bx, y: by }, target.id);
  burnArtifactsAt(state, bx, by, 1);
  mark.burned = true;
  (state.exodusHarm ??= []).push({ kind: 'burned', humanId: target.id, tick: state.tick });
  if (!p.done.includes(target.id)) p.done.push(target.id);
  emit(state, 'persecution.burned', { persecutionId: p.id, targetId: target.id, structureId });
  const witnesses = witnessesNear(state, bx, by, PERSECUTION_WITNESS_TILES);
  for (const w of witnesses) {
    addFearEmotion(state, w);
    createMindRequest(
      state,
      'REACT',
      [w],
      { eventText: 'A dwelling was burned in the night.', salience: 8 },
      { priority: 2 },
    );
  }
  recordWitnesses(state, witnesses, 'burning', target.id);
  return true;
}

/** C-PERSECUTION rule 5: first follower or ferryman may face a mob the next night. */
export function maybeIncitePersecutionMob(
  state: WorldState,
  p: PersecutionState,
  mark: PersecutionState['marks'][number],
): boolean {
  if (mark.mobDone || mark.mobDueTick == null || state.tick < mark.mobDueTick) return false;
  mark.mobDone = true;
  const target = state.humans.find((h) => h.id === mark.targetId && h.alive);
  const persecutor = state.humans.find((h) => h.id === p.persecutorId && h.alive);
  if (!target || !persecutor) return false;
  const rng = rngReligion(state);
  const hit = rng.next() < PERSECUTION_MOB_CHANCE;
  saveReligion(state, rng);
  if (!hit) return false;
  incite(state, persecutor, target);
  return true;
}

function endPersecution(
  state: WorldState,
  p: PersecutionState,
  reason: 'list_done' | 'persecutor_dead' | 'targets_gone' | 'timeout',
): void {
  if (p.endedTick !== null) return;
  p.endedTick = state.tick;
  p.endReason = reason;
  emit(state, 'persecution.ended', { persecutionId: p.id, reason });
}

/** C-PERSECUTION rule 7: every end reason. */
export function checkPersecutionEnd(state: WorldState, p: PersecutionState): void {
  if (p.endedTick !== null) return;
  const persecutor = state.humans.find((h) => h.id === p.persecutorId);
  if (!persecutor || !persecutor.alive) {
    endPersecution(state, p, 'persecutor_dead');
    return;
  }
  if (p.targets.length > 0 && p.targets.every((id) => p.done.includes(id))) {
    endPersecution(state, p, 'list_done');
    return;
  }
  const remaining = p.targets.some((id) => {
    if (p.done.includes(id)) return false;
    const t = state.humans.find((h) => h.id === id && h.alive);
    return t !== undefined && t.peopleId === persecutor.peopleId && t.belief.messenger.status !== 'recanted';
  });
  if (!remaining) {
    endPersecution(state, p, 'targets_gone');
    return;
  }
  if (state.tick - p.startedTick >= PERSECUTION_TIMEOUT_DAYS * TICKS_PER_DAY) {
    endPersecution(state, p, 'timeout');
  }
}

/** Hourly tick: marking at 22:00, burnings two nights later, mobs, ends. */
export function persecutionHourly(state: WorldState): void {
  const hour = calendarAt(state.tick).hour;
  for (const p of state.persecutions) {
    if (p.endedTick !== null) continue;
    checkPersecutionEnd(state, p);
    if (p.endedTick !== null) continue;
    for (const mark of p.marks) {
      maybeIncitePersecutionMob(state, p, mark);
      if (!mark.burned && state.tick >= mark.burnTick) burnMarkedStructure(state, p, mark);
    }
    if (hour === PERSECUTION_MARK_HOUR) markNextDoor(state, p);
    checkPersecutionEnd(state, p);
  }
}

/** Daily: end checks and rule-1 triggers (FOCAL/ACTIVE DECIDE, Eco p 0.05/0.1). */
export function persecutionDaily(state: WorldState, _dayIndex: number): void {
  for (const p of state.persecutions) checkPersecutionEnd(state, p);
  const candidates = state.humans
    .filter((h) => persecutionConditionsMet(state, h))
    .sort((a, b) => a.id - b.id);
  for (const h of candidates) {
    if (h.lod === 'FOCAL' || h.lod === 'ACTIVE') {
      const pending = state.mindRequests.some(
        (r) =>
          r.kind === 'DECIDE' &&
          r.payload.decision === 'persecute' &&
          r.subjects.includes(h.id) &&
          (r.expiresTick === null || r.expiresTick === undefined || r.expiresTick > state.tick),
      );
      if (!pending) {
        createMindRequest(
          state,
          'DECIDE',
          [h],
          {
            decision: 'persecute',
            persecutorId: h.id,
            persecutionChance: persecutionChance(state, h),
            questionText: (() => {
              const deityId = mainDeityIdFor(state, h);
              const deityName = deityId !== null
                ? state.deities.find((d) => d.id === deityId)?.name ?? 'the god'
                : 'the god';
              const messenger = state.messengerId !== null
                ? state.humans.find((x) => x.id === state.messengerId)
                : null;
              const followerCount = state.messengerId !== null
                ? state.humans.filter(
                    (x) =>
                      x.alive &&
                      x.belief.messenger.messengerId === state.messengerId &&
                      x.belief.messenger.status === 'follower',
                  ).length
                : 0;
              return `Fewer offerings come to ${deityName} since ${messenger?.name ?? 'the messenger'} named the day. ${followerCount} now follow them. What will you do?`;
            })(),
            options: [
              { id: 'persecute', label: 'make a list' },
              { id: 'wait', label: 'wait' },
              { id: 'let_it_pass', label: 'let them pass' },
            ],
            deadlineTick: state.tick + TICKS_PER_DAY,
          },
          { priority: 2 },
        );
      }
      continue;
    }
    const chance = persecutionChance(state, h);
    if (chance <= 0) continue;
    const rng = rngReligion(state);
    const roll = rng.next();
    saveReligion(state, rng);
    if (roll < chance) startPersecution(state, h);
  }
}
