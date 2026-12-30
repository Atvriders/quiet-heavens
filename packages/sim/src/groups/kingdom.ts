import { ROLES, Rng, TICKS_PER_DAY, calendarAt } from '@qh/contracts';
import type { HuntState, KingdomState, WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf, clamp01, moveIn } from '../humans/model.js';
import { NUTRITION } from '../humans/items.js';
import { emit } from '../core/events.js';
import { sampleWords } from '../lexicon/coin.js';
import { createMindRequest } from '../mind/triggers.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { influenceFor } from '../roles/influence.js';
import { getRegard, getRegardRaw } from '../social/relationships.js';
import { maxDevotion } from '../religion/devotion.js';
import { PREACH_RADIUS, setFollowerStatus } from '../ages/follow.js';
import { receiveStory } from '../story/stories.js';

/** ext: r3 C-KINGDOM constants. */
export const KINGDOM_MIN_POP = 60;
export const KINGDOM_MIN_SUCCESSIONS = 2;
export const KING_ROLE_WEIGHT = 1.2;
export const SERVANT_RANGE = 25;
export const SERVANT_POP_RATIO = 0.4;
export const SERVANT_SCARCITY = 0.5;
export const MAKE_SERVANTS_CHANCE = 0.02;
export const SERVANT_AFFINITY_DROP = 20;
export const SERVANT_END_POP = 30;
export const TRIBUTE_PRIDE_MIN = 0.5;
export const TRIBUTE_DEVOTION_MIN = 0.7;
export const TRIBUTE_CHANCE = 0.3;
export const TRIBUTE_FEAR_DAYS = 30;
export const TRIBUTE_AGE_MIN = 16;
export const TRIBUTE_AGE_MAX = 25;
export const MISSIONARY_FAITH_MIN = 30;
export const MISSIONARY_CHANCE = 0.05;
export const MISSIONARY_DEVOTION_MIN = 0.6;
export const MISSIONARY_DEVOTION_GAIN = 0.05;
export const HUNT_RADIUS = 10;
export const HUNT_SEARCH_MAX = 6;
export const HUNT_DAYS = 30;
export const HUNT_FIND_RANGE = 10;
export const HUNT_PUNISH_RANGE = 6;
export const HUNT_PUNISH_CHANCE = 0.3;
export const HUNT_SERVANT_DAYS = 30;
export const HIDE_BASE = 0.2;
export const HIDE_AFFINITY_WEIGHT = 0.4;
export const HIDE_FAITH_WEIGHT = 0.2;
export const HIDE_MAX = 0.9;

const FOOD_ITEMS = new Set<string>(Object.keys(NUTRITION));

function maxDist(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

export function populationOf(state: WorldState, peopleId: number): number {
  return state.humans.filter((h) => h.alive && h.peopleId === peopleId).length;
}

export function adultsOfPeople(state: WorldState, peopleId: number): Human[] {
  return state.humans.filter((h) => h.alive && h.peopleId === peopleId && ageOf(h, state.tick) >= 16);
}

export function mainSettlementFor(state: WorldState, peopleId: number) {
  return [...state.settlements].filter((s) => s.peopleId === peopleId).sort((a, b) => a.id - b.id)[0];
}

export function kingdomOf(state: WorldState, peopleId: number): KingdomState | undefined {
  return (state.kingdoms ?? []).find((k) => k.peopleId === peopleId);
}

export function kingdomFoodSecurity(state: WorldState, peopleId: number): number {
  const adults = adultsOfPeople(state, peopleId);
  if (adults.length === 0) return 0;
  let food = 0;
  for (const h of adults) {
    for (const slot of h.inventory) {
      if (FOOD_ITEMS.has(slot.item)) food += slot.qty;
    }
  }
  return food / (adults.length * 10);
}

/** C-KINGDOM 1: count parent-to-child chiefly passings. Someone else ruling in between does not undo them (C-KINGDOM-R4 §1). */
export function noteChiefChange(state: WorldState, peopleId: number, newChiefId: number): void {
  const people = state.people.find((p) => p.id === peopleId);
  if (!people) return;
  const prevId = people.lastChiefId ?? null;
  if (prevId === newChiefId) return;
  const next = state.humans.find((h) => h.id === newChiefId);
  if (prevId === null) {
    people.lastChiefId = newChiefId;
    return;
  }
  const old = state.humans.find((h) => h.id === prevId);
  if (next && old && next.parents.includes(old.id)) {
    people.chiefSuccessionCount = (people.chiefSuccessionCount ?? 0) + 1;
  }
  people.lastChiefId = newChiefId;
}

export function founderTomb(state: WorldState, peopleId: number): { founder: Human } | null {
  for (const s of state.structures) {
    if (s.kind !== 'tomb' || s.builtTick === null) continue;
    const bodyId = typeof s.data.bodyId === 'number' ? s.data.bodyId : null;
    if (bodyId === null) continue;
    const h = state.humans.find((x) => x.id === bodyId);
    if (!h || h.peopleId !== peopleId) continue;
    if (h.parents[0] !== null || h.parents[1] !== null) continue;
    return { founder: h };
  }
  return null;
}

function ensureKingRole(state: WorldState, peopleId: number, king: Human): void {
  const set = new Set(king.roles);
  set.delete('chief');
  set.add('king');
  king.roles = ROLES.filter((r) => set.has(r));
  for (const h of state.humans) {
    if (!h.alive || h.peopleId !== peopleId || h.id === king.id) continue;
    if (h.roles.includes('king') || h.roles.includes('chief')) {
      h.roles = h.roles.filter((r) => r !== 'king' && r !== 'chief');
    }
  }
}

/** C-KINGDOM 1: population ≥ 60, two parent-to-child chiefly passings, founder's tomb. */
export function checkKingdoms(state: WorldState): void {
  state.kingdoms ??= [];
  for (const people of state.people) {
    if (people.kingId != null) {
      const king = state.humans.find((h) => h.id === people.kingId && h.alive);
      if (king) {
        ensureKingRole(state, people.id, king);
        continue;
      }
    }
    if (populationOf(state, people.id) < KINGDOM_MIN_POP) continue;
    if ((people.chiefSuccessionCount ?? 0) < KINGDOM_MIN_SUCCESSIONS) continue;
    const tomb = founderTomb(state, people.id);
    if (!tomb) continue;
    const chief = state.humans.find(
      (h) => h.alive && h.peopleId === people.id && h.roles.includes('chief'),
    );
    if (!chief) continue;
    people.kingId = chief.id;
    // C-KINGDOM-R4 §3: a people has one kingdom; a new house takes its crown.
    const existing = kingdomOf(state, people.id);
    if (existing) {
      existing.kingId = chief.id;
      ensureKingRole(state, people.id, chief);
      continue;
    }
    people.divineRight = tomb.founder.belief.heardVoice === true;
    ensureKingRole(state, people.id, chief);
    const kingdom: KingdomState = {
      id: (state.counters.kingdom = (state.counters.kingdom ?? 0) + 1),
      peopleId: people.id,
      kingId: chief.id,
      foundedTick: state.tick,
      divineRight: people.divineRight,
      claim: people.divineRight ? 'the voice speaks through this house' : '',
      store: [],
      servantPeopleIds: [],
      feuds: [],
      chiefSuccessions: people.chiefSuccessionCount ?? 0,
    };
    state.kingdoms.push(kingdom);
    emit(state, 'kingdom.founded', { peopleId: people.id, kingId: chief.id });
    if (!state.mindRequests.some((r) => r.kind === 'NAME' && r.payload.peopleId === people.id)) {
      createMindRequest(
        state,
        'NAME',
        [chief],
        {
          peopleId: people.id,
          nameQuestion: `A kingdom has formed around ${chief.name}. Name this people.`,
          exampleWords: sampleWords(state, people.id, 'kingdom'),
        },
        { priority: 2 },
      );
    }
  }
}

/** C-KINGDOM 1 and C-KINGDOM-R4 §3: the crown goes to the king's eldest living child, else to the most influential adult; with nobody left the kingdom is over. */
export function kingdomSuccessionDaily(state: WorldState): void {
  for (const kingdom of [...(state.kingdoms ?? [])]) {
    const people = state.people.find((p) => p.id === kingdom.peopleId);
    if (!people) {
      state.kingdoms = state.kingdoms!.filter((k) => k !== kingdom);
      continue;
    }
    const king = state.humans.find((h) => h.id === kingdom.kingId);
    if (king && king.alive) {
      ensureKingRole(state, people.id, king);
      continue;
    }
    const children = (king?.children ?? [])
      .map((id) => state.humans.find((h) => h.id === id && h.alive && h.peopleId === people.id))
      .filter((h): h is Human => h !== undefined)
      .sort((a, b) => a.birthTick - b.birthTick || a.id - b.id);
    const heir =
      children[0] ??
      adultsOfPeople(state, people.id)
        .map((h) => ({ h, inf: influenceFor(state, h, { excludeChief: true }) }))
        .sort((a, b) => b.inf - a.inf || a.h.id - b.h.id)[0]?.h;
    if (!heir) {
      people.kingId = null;
      if (populationOf(state, people.id) === 0) state.kingdoms = state.kingdoms!.filter((k) => k !== kingdom);
      continue;
    }
    people.kingId = heir.id;
    kingdom.kingId = heir.id;
    ensureKingRole(state, people.id, heir);
  }
}

function expireSeasonalServants(state: WorldState): void {
  for (const h of state.humans) {
    if (!h.alive) continue;
    if (h.status === 'servant' && h.servantUntilTick !== undefined && state.tick >= h.servantUntilTick) {
      h.status = 'free';
      h.servantUntilTick = undefined;
    }
  }
}

function endServitudeIfSmall(state: WorldState): void {
  for (const kingdom of state.kingdoms ?? []) {
    if (populationOf(state, kingdom.peopleId) >= SERVANT_END_POP) continue;
    for (const servantPeopleId of [...kingdom.servantPeopleIds]) {
      const people = state.people.find((p) => p.id === servantPeopleId);
      for (const h of state.humans) {
        if (!h.alive || h.peopleId !== servantPeopleId) continue;
        if (h.status === 'servant' && h.servantUntilTick === undefined) h.status = 'free';
      }
      if (people && people.servantToKingdomId === kingdom.peopleId) {
        people.servantToKingdomId = null;
      }
    }
    kingdom.servantPeopleIds = [];
  }
}

/** C-KINGDOM 2: conditions under which a kingdom may make a neighbour servants. */
export function servantCandidatesOf(state: WorldState, kingdom: KingdomState): Array<{
  people: WorldState['people'][number];
  distance: number;
}> {
  const kingdomSettlement = mainSettlementFor(state, kingdom.peopleId);
  if (!kingdomSettlement) return [];
  const kpop = populationOf(state, kingdom.peopleId);
  const out: Array<{ people: WorldState['people'][number]; distance: number }> = [];
  for (const other of state.people) {
    if (other.id === kingdom.peopleId) continue;
    if (kingdom.servantPeopleIds.includes(other.id)) continue;
    if (other.servantToKingdomId != null) continue;
    const opop = populationOf(state, other.id);
    if (opop <= 0 || opop >= SERVANT_POP_RATIO * kpop) continue;
    const otherSettlement = mainSettlementFor(state, other.id);
    if (!otherSettlement) continue;
    const distance = maxDist(
      otherSettlement.x,
      otherSettlement.y,
      kingdomSettlement.x,
      kingdomSettlement.y,
    );
    if (distance > SERVANT_RANGE) continue;
    out.push({ people: other, distance });
  }
  return out;
}

export function requestMakeServantsDecisions(state: WorldState): void {
  for (const kingdom of state.kingdoms ?? []) {
    const king = state.humans.find((h) => h.id === kingdom.kingId && h.alive);
    if (!king) continue;
    const foodSecurity = kingdomFoodSecurity(state, kingdom.peopleId);
    for (const candidate of servantCandidatesOf(state, kingdom)) {
      const feud = kingdom.feuds.includes(candidate.people.id);
      if (!(foodSecurity < SERVANT_SCARCITY || feud)) continue;
      if (
        state.mindRequests.some(
          (r) =>
            r.kind === 'DECIDE' &&
            r.payload.decision === 'make_servants' &&
            r.subjects.includes(king.id) &&
            r.payload.targetPeopleId === candidate.people.id,
        )
      ) {
        continue;
      }
      createMindRequest(
        state,
        'DECIDE',
        [king],
        {
          decision: 'make_servants',
          targetPeopleId: candidate.people.id,
          peopleName: candidate.people.name,
          makeServantsChance: MAKE_SERVANTS_CHANCE,
          questionText: `Food is short. ${candidate.people.name} are few and close by. Will you put them to work for your house?`,
          options: [
            { id: 'make_servants', label: 'make servants' },
            { id: 'leave_them', label: 'leave them' },
          ],
          deadlineTick: state.tick + 3 * TICKS_PER_DAY,
        },
        { priority: 2 },
      );
    }
  }
}

/** C-KINGDOM 2: a smaller neighbour becomes servants of the kingdom. */
export function makeServants(state: WorldState, king: Human, servantPeopleId: number): boolean {
  const kingdom = kingdomOf(state, king.peopleId);
  if (!kingdom) return false;
  const servantPeople = state.people.find((p) => p.id === servantPeopleId);
  if (!servantPeople) return false;
  if (!kingdom.servantPeopleIds.includes(servantPeopleId)) {
    kingdom.servantPeopleIds.push(servantPeopleId);
  }
  servantPeople.servantToKingdomId = kingdom.peopleId;
  const subjects = adultsOfPeople(state, servantPeopleId);
  const kingdomPeople = state.humans.filter((h) => h.alive && h.peopleId === kingdom.peopleId);
  for (const subject of subjects) {
    subject.status = 'servant';
    subject.statusSinceTick = state.tick;
    subject.servantUntilTick = undefined;
    for (const member of kingdomPeople) {
      const r = getRegard(state, subject.id, member.id);
      r.affinity = Math.max(-100, r.affinity - SERVANT_AFFINITY_DROP);
    }
  }
  emit(state, 'made_servants', {
    kingdomPeopleId: kingdom.peopleId,
    servantPeopleId,
  });
  return true;
}

export function resolveMakeServants(
  state: WorldState,
  king: Human,
  targetPeopleId: number,
  choice: string,
): void {
  if (!/make_servants|make/i.test(choice) || /leave|refuse|no/i.test(choice)) return;
  makeServants(state, king, targetPeopleId);
}

// --- tribute of persons -----------------------------------------------------

function perceivedFearRecently(state: WorldState, priest: Human): boolean {
  const cutoff = state.tick - TRIBUTE_FEAR_DAYS * TICKS_PER_DAY;
  return state.murmur.whispers.some(
    (w) =>
      w.targetId === priest.id &&
      w.tactic === 'fear' &&
      w.perceived &&
      (w.perceivedTick ?? w.placedTick) >= cutoff,
  );
}

export function poorestHouseholdYoungAdult(
  state: WorldState,
  peopleId: number,
): { household: WorldState['households'][number] | null; person: Human } | null {
  const invSum = (h: Human) => h.inventory.reduce((s, i) => s + i.qty, 0);
  const ranked: Array<{
    household: WorldState['households'][number];
    wealth: number;
    young: Human;
  }> = [];
  for (const hh of state.households) {
    if (hh.peopleId !== peopleId) continue;
    const members = hh.memberIds
      .map((id) => state.humans.find((h) => h.id === id && h.alive))
      .filter((h): h is Human => h !== undefined);
    const young = members
      .filter((h) => {
        const age = ageOf(h, state.tick);
        return age >= TRIBUTE_AGE_MIN && age <= TRIBUTE_AGE_MAX;
      })
      .sort((a, b) => a.id - b.id)[0];
    if (!young) continue;
    ranked.push({
      household: hh,
      wealth: members.reduce((s, h) => s + invSum(h), 0),
      young,
    });
  }
  ranked.sort((a, b) => a.wealth - b.wealth || a.household.id - b.household.id);
  if (ranked.length > 0) {
    const top = ranked[0]!;
    return { household: top.household, person: top.young };
  }
  const singles = state.humans
    .filter((h) => {
      if (!h.alive || h.peopleId !== peopleId) return false;
      const age = ageOf(h, state.tick);
      return age >= TRIBUTE_AGE_MIN && age <= TRIBUTE_AGE_MAX;
    })
    .sort((a, b) => invSum(a) - invSum(b) || a.id - b.id);
  return singles[0] ? { household: null, person: singles[0]! } : null;
}

export function requestTakeTributeDecisions(state: WorldState): void {
  const cal = calendarAt(state.tick);
  if (!(cal.season === 'spring' && cal.dayOfSeason === 1)) return;
  for (const priest of state.humans) {
    if (!priest.alive || !priest.roles.includes('priest')) continue;
    if ((priest.traits.pride ?? 0) < TRIBUTE_PRIDE_MIN) continue;
    const top = maxDevotion(priest);
    if (!top || top.devotion < TRIBUTE_DEVOTION_MIN) continue;
    if (!perceivedFearRecently(state, priest)) continue;
    if (
      state.mindRequests.some(
        (r) =>
          r.kind === 'DECIDE' &&
          r.payload.decision === 'take_tribute' &&
          r.subjects.includes(priest.id),
      )
    ) {
      continue;
    }
    if (!poorestHouseholdYoungAdult(state, priest.peopleId)) continue;
    const peopleName = state.people.find((p) => p.id === priest.peopleId)?.name ?? 'your people';
    createMindRequest(
      state,
      'DECIDE',
      [priest],
      {
        decision: 'take_tribute',
        takeChance: TRIBUTE_CHANCE,
        peopleId: priest.peopleId,
        peopleName,
        questionText: `Spring has come. Will you take a young one from ${peopleName} to serve the temple?`,
        options: [
          { id: 'take', label: 'take' },
          { id: 'let_it_pass', label: 'let it pass' },
        ],
        deadlineTick: state.tick + 24,
      },
      { priority: 2 },
    );
  }
}

function addFearEmotion(state: WorldState, h: Human): void {
  if (!h.alive) return;
  const day = calendarAt(state.tick).dayIndex;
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

/** C-KINGDOM 3: one young adult from the poorest household becomes a temple servant. */
export function takeTribute(state: WorldState, priest: Human): Human | null {
  const pick = poorestHouseholdYoungAdult(state, priest.peopleId);
  if (!pick) return null;
  const person = pick.person;
  const oldX = person.x;
  const oldY = person.y;
  person.status = 'temple_servant';
  person.statusSinceTick = state.tick;
  person.servantUntilTick = undefined;
  const temples = state.structures.filter((s) => s.kind === 'temple' && s.builtTick !== null);
  const temple = temples.sort(
    (a, b) => maxDist(a.x, a.y, oldX, oldY) - maxDist(b.x, b.y, oldX, oldY) || a.id - b.id,
  )[0];
  if (temple) moveIn(person, temple.x, temple.y);
  person.action = null;
  person.path = null;
  person.pathIndex = 0;
  emit(state, 'taken_to_serve', { priestId: priest.id, personId: person.id });
  // Witnesses feel fear.
  for (const w of state.humans) {
    if (!w.alive || w.id === priest.id || w.id === person.id) continue;
    if (maxDist(w.x, w.y, priest.x, priest.y) <= 10) addFearEmotion(state, w);
  }
  // The household grieves.
  const members = pick.household
    ? pick.household.memberIds
        .map((id) => state.humans.find((h) => h.id === id && h.alive))
        .filter((h): h is Human => h !== undefined && h.id !== person.id)
    : [];
  for (const m of members) {
    emitMemoryWrite(state, m.id, {
      kind: 'observation',
      text: `I grieve for ${person.name}, taken to serve the temple.`,
      importance: 7,
      people: [person.id],
      tags: ['grief'],
    });
    m.emotionBias = Math.max(-20, m.emotionBias - 5);
  }
  return person;
}

export function resolveTakeTribute(
  state: WorldState,
  priest: Human,
  choice: string,
): void {
  if (!/take/i.test(choice) || /let|pass|refuse|no/i.test(choice)) return;
  takeTribute(state, priest);
}

// --- missionaries -----------------------------------------------------------

export interface Claim {
  key: string;
  deityId: number | null;
  label: string;
}

export function claimFor(state: WorldState, person: Human): Claim | null {
  const kingdom = kingdomOf(state, person.peopleId);
  const isKing = person.roles.includes('king') || state.people.some((p) => p.kingId === person.id);
  if (isKing && kingdom) {
    if (kingdom.divineRight) {
      return {
        key: `house:${kingdom.peopleId}`,
        deityId: null,
        label: kingdom.claim || 'the voice speaks through this house',
      };
    }
    const top = maxDevotion(person);
    if (top) return { key: `deity:${top.deityId}`, deityId: top.deityId, label: '' };
    return {
      key: `house:${kingdom.peopleId}`,
      deityId: null,
      label: kingdom.claim || 'this house',
    };
  }
  const top = maxDevotion(person);
  if (top) return { key: `deity:${top.deityId}`, deityId: top.deityId, label: '' };
  return null;
}

export function peopleMainClaimKey(state: WorldState, peopleId: number): string {
  const sums = new Map<number, number>();
  for (const h of state.humans) {
    if (!h.alive || h.peopleId !== peopleId) continue;
    for (const d of h.belief.devotions) {
      sums.set(d.deityId, (sums.get(d.deityId) ?? 0) + d.devotion);
    }
  }
  let bestId: number | null = null;
  let best = 0;
  for (const [id, sum] of sums) {
    if (sum > best) {
      best = sum;
      bestId = id;
    }
  }
  if (bestId !== null) return `deity:${bestId}`;
  const kingdom = kingdomOf(state, peopleId);
  if (kingdom?.divineRight) return `house:${kingdom.peopleId}`;
  return 'none';
}

export function peopleFaithMean(state: WorldState, peopleId: number): number {
  const adults = adultsOfPeople(state, peopleId);
  if (adults.length === 0) return 0;
  return adults.reduce((s, h) => s + h.belief.faith, 0) / adults.length;
}

export function requestMissionaryDecisions(state: WorldState): void {
  const cal = calendarAt(state.tick);
  if (cal.dayOfSeason !== 1) return;
  const senders = state.humans.filter(
    (h) =>
      h.alive &&
      (h.roles.includes('king') ||
        h.roles.includes('priest') ||
        state.people.some((p) => p.kingId === h.id)),
  );
  for (const sender of senders) {
    const claim = claimFor(state, sender);
    if (!claim) continue;
    for (const other of state.people) {
      if (other.id === sender.peopleId) continue;
      if (populationOf(state, other.id) === 0) continue;
      if (peopleFaithMean(state, other.id) < MISSIONARY_FAITH_MIN) continue;
      if (peopleMainClaimKey(state, other.id) === claim.key) continue;
      if (
        state.mindRequests.some(
          (r) =>
            r.kind === 'DECIDE' &&
            r.payload.decision === 'send_missionary' &&
            r.subjects.includes(sender.id) &&
            r.payload.targetPeopleId === other.id,
        )
      ) {
        continue;
      }
      createMindRequest(
        state,
        'DECIDE',
        [sender],
        {
          decision: 'send_missionary',
          targetPeopleId: other.id,
          targetPeopleName: other.name,
          senderClaimKey: claim.key,
          senderDeityId: claim.deityId,
          senderClaimLabel: claim.label,
          missionaryChance: MISSIONARY_CHANCE,
          questionText: `${other.name} believe the voice spoke to them. Will you send someone to tell them otherwise?`,
          options: [
            { id: 'send', label: 'send' },
            { id: 'let_them_be', label: 'let them be' },
          ],
          deadlineTick: state.tick + 3 * TICKS_PER_DAY,
        },
        { priority: 2 },
      );
    }
  }
}

function claimFromPayload(sender: Human, state: WorldState, payload: Record<string, unknown>): Claim {
  const key = typeof payload.senderClaimKey === 'string' ? payload.senderClaimKey : '';
  const deityId = typeof payload.senderDeityId === 'number' ? payload.senderDeityId : null;
  const label = typeof payload.senderClaimLabel === 'string' ? payload.senderClaimLabel : '';
  if (key) return { key, deityId, label };
  return claimFor(state, sender) ?? { key: `house:${sender.peopleId}`, deityId: null, label: '' };
}

/** C-KINGDOM 4: an adult with devotion ≥ 0.6 travels and preaches their version. */
export function sendMissionary(
  state: WorldState,
  sender: Human,
  targetPeopleId: number,
  payload: Record<string, unknown> = {},
): boolean {
  const claim = claimFromPayload(sender, state, payload);
  const targetPeople = state.people.find((p) => p.id === targetPeopleId);
  if (!targetPeople) return false;
  const settlement = mainSettlementFor(state, targetPeopleId);
  if (!settlement) return false;
  const candidates = adultsOfPeople(state, sender.peopleId)
    .filter((h) => (maxDevotion(h)?.devotion ?? 0) >= MISSIONARY_DEVOTION_MIN)
    .sort((a, b) => (maxDevotion(b)?.devotion ?? 0) - (maxDevotion(a)?.devotion ?? 0) || a.id - b.id);
  const missionary = candidates[0];
  if (!missionary) return false;
  missionary.x = settlement.x | 0;
  missionary.y = settlement.y | 0;
  missionary.action = null;
  missionary.path = null;
  missionary.pathIndex = 0;

  // Preach the missionary's version (a held story, or a default claim).
  let story = state.stories
    .filter((s) => s.versions.some((v) => v.holderId === missionary.id))
    .sort((a, b) => b.importance - a.importance || a.id - b.id)[0];
  let message = 'The voice speaks through me.';
  if (story) {
    message = story.versions.find((v) => v.holderId === missionary.id)!.text;
  } else {
    story = {
      id: ++state.counters.story!,
      originKind: 'event',
      originalText: message,
      originTick: state.tick,
      importance: 5,
      versions: [
        {
          holderId: missionary.id,
          text: message,
          fidelity: 1,
          generation: missionary.generation,
          learnedTick: state.tick,
          fromId: null,
          written: false,
        },
      ],
    };
    state.stories.push(story);
  }
  const listeners = state.humans
    .filter(
      (h) =>
        h.alive &&
        h.id !== missionary.id &&
        ageOf(h, state.tick) >= 12 &&
        maxDist(h.x, h.y, missionary.x, missionary.y) <= PREACH_RADIUS,
    )
    .sort((a, b) => a.id - b.id);
  const currentFollower = (l: Human): boolean =>
    state.messengerId !== null &&
    l.belief.messenger.messengerId === state.messengerId &&
    l.belief.messenger.status === 'follower';
  for (const l of listeners) {
    receiveStory(state, story, l, message, { fromId: missionary.id, written: false, memory: true });
    if (!currentFollower(l)) setFollowerStatus(state, l, missionary.id, 'heard');
  }
  if (listeners.length > 0) {
    emit(state, 'preaching.heard', {
      messengerId: missionary.id,
      listenerIds: listeners.map((l) => l.id),
    });
    (state.preachingLog ??= []).push({
      speakerId: missionary.id,
      listenerIds: listeners.map((l) => l.id),
      tick: state.tick,
    });
  }
  emit(state, 'missionary_preached', { missionaryId: missionary.id, peopleId: targetPeopleId });
  // Listeners' devotion to the claim +0.05 (p by affinity); current-messenger
  // followers are unaffected.
  const rng = new Rng([...(state.rng.religion ?? [0, 0, 0, 0])] as [number, number, number, number]);
  for (const l of listeners) {
    if (currentFollower(l)) continue;
    const affinity = getRegardRaw(state, l.id, missionary.id).affinity;
    const p = clamp01(0.5 + affinity / 200);
    if (rng.next() >= p) continue;
    if (claim.deityId !== null) {
      const existing = l.belief.devotions.find((d) => d.deityId === claim.deityId);
      if (existing) existing.devotion = clamp01(existing.devotion + MISSIONARY_DEVOTION_GAIN);
      else l.belief.devotions.push({ deityId: claim.deityId, devotion: MISSIONARY_DEVOTION_GAIN });
    } else {
      const list = (l.belief.claimDevotions ??= []);
      const existing = list.find((c) => c.claim === claim.key);
      if (existing) existing.devotion = clamp01(existing.devotion + MISSIONARY_DEVOTION_GAIN);
      else list.push({ claim: claim.key, devotion: MISSIONARY_DEVOTION_GAIN });
    }
  }
  state.rng.religion = rng.s;
  return true;
}

export function resolveSendMissionary(
  state: WorldState,
  sender: Human,
  targetPeopleId: number,
  choice: string,
  payload: Record<string, unknown> = {},
): void {
  if (!/send/i.test(choice) || /let/i.test(choice)) return;
  sendMissionary(state, sender, targetPeopleId, payload);
}

// --- a hunt -----------------------------------------------------------------

export function maybeRequestHuntDecisions(state: WorldState, speaker: Human): void {
  if (speaker.id !== state.messengerId && !speaker.roles.includes('messenger')) return;
  for (const kingdom of state.kingdoms ?? []) {
    const king = state.humans.find((h) => h.id === kingdom.kingId && h.alive);
    if (!king) continue;
    if (king.id === speaker.id) continue;
    const settlement = mainSettlementFor(state, kingdom.peopleId);
    if (!settlement) continue;
    if (maxDist(speaker.x, speaker.y, settlement.x, settlement.y) > HUNT_RADIUS) continue;
    const speakerClaim = claimFor(state, speaker);
    if (speakerClaim && speakerClaim.key === `house:${kingdom.peopleId}`) continue;
    if (
      state.mindRequests.some(
        (r) =>
          r.kind === 'DECIDE' &&
          r.payload.decision === 'hunt_fugitive' &&
          r.subjects.includes(king.id) &&
          r.payload.messengerId === speaker.id,
      )
    ) {
      continue;
    }
    createMindRequest(
      state,
      'DECIDE',
      [king],
      {
        decision: 'hunt_fugitive',
        messengerId: speaker.id,
        messengerName: speaker.name,
        huntChance: 0.5,
        questionText: `${speaker.name} is preaching against your house in your own streets. What will you do?`,
        options: [
          { id: 'hunt', label: 'hunt' },
          { id: 'ignore', label: 'ignore' },
        ],
        deadlineTick: state.tick + 24,
      },
      { priority: 1 },
    );
  }
}

export function startHunt(state: WorldState, king: Human, targetId: number): HuntState | null {
  const kingdom = kingdomOf(state, king.peopleId);
  if (!kingdom) return null;
  const target = state.humans.find((h) => h.id === targetId && h.alive);
  if (!target) return null;
  state.hunts ??= [];
  const existing = state.hunts.find((h) => h.active && h.targetId === targetId);
  if (existing) return existing;
  const searchers = adultsOfPeople(state, kingdom.peopleId)
    .filter((h) => h.id !== king.id && h.id !== target.id)
    .sort(
      (a, b) =>
        getRegardRaw(state, b.id, king.id).affinity - getRegardRaw(state, a.id, king.id).affinity ||
        a.id - b.id,
    )
    .slice(0, HUNT_SEARCH_MAX)
    .map((h) => h.id);
  const hunt: HuntState = {
    id: (state.counters.hunt = (state.counters.hunt ?? 0) + 1),
    kingdomPeopleId: kingdom.peopleId,
    kingId: king.id,
    targetId: target.id,
    startedTick: state.tick,
    endedTick: null,
    active: true,
    searcherIds: searchers,
    lastSighting: { x: target.x, y: target.y, tick: state.tick },
  };
  state.hunts.push(hunt);
  emit(state, 'hunt.started', { kingId: king.id, targetId: target.id });
  requestHideDecisions(state, hunt);
  return hunt;
}

export function resolveHuntFugitive(
  state: WorldState,
  king: Human,
  messengerId: number,
  choice: string,
): void {
  if (!/hunt/i.test(choice) || /ignore|refuse|no/i.test(choice)) return;
  startHunt(state, king, messengerId);
}

export function requestHideDecisions(state: WorldState, hunt: HuntState): void {
  if (!hunt.active) return;
  const target = state.humans.find((h) => h.id === hunt.targetId && h.alive);
  if (!target) return;
  const candidates = state.humans
    .filter((h) => {
      if (!h.alive || h.id === target.id || h.id === hunt.kingId) return false;
      if (hunt.searcherIds.includes(h.id)) return false;
      if (ageOf(h, state.tick) < 16) return false;
      if (maxDist(h.x, h.y, target.x, target.y) > HUNT_RADIUS) return false;
      const follower =
        h.belief.messenger.status === 'follower' &&
        (h.belief.messenger.messengerId === target.id ||
          (state.messengerId !== null && h.belief.messenger.messengerId === state.messengerId));
      const affinity = getRegardRaw(state, h.id, target.id).affinity;
      return follower || affinity >= 20;
    })
    .sort((a, b) => a.id - b.id);
  for (const h of candidates) {
    if (
      state.mindRequests.some(
        (r) =>
          r.kind === 'DECIDE' &&
          r.payload.decision === 'hide_messenger' &&
          r.subjects.includes(h.id) &&
          r.payload.huntId === hunt.id,
      )
    ) {
      continue;
    }
    const affinity = getRegardRaw(state, h.id, target.id).affinity;
    const hideChance = Math.max(
      0,
      Math.min(HIDE_MAX, HIDE_BASE + HIDE_AFFINITY_WEIGHT * (affinity / 100) + HIDE_FAITH_WEIGHT * (h.belief.faith / 100)),
    );
    createMindRequest(
      state,
      'DECIDE',
      [h],
      {
        decision: 'hide_messenger',
        huntId: hunt.id,
        messengerId: target.id,
        messengerName: target.name,
        hideChance,
        questionText: `${target.name} needs somewhere to hide tonight, and the guards are searching.`,
        options: [
          { id: 'hide', label: 'hide' },
          { id: 'refuse', label: 'refuse' },
        ],
        deadlineTick: state.tick + 24,
      },
      { priority: 2 },
    );
  }
}

export function resolveHideMessenger(
  state: WorldState,
  hider: Human,
  huntId: number,
  choice: string,
): void {
  if (!/hide/i.test(choice) || /refuse|no/i.test(choice)) return;
  const hunt = (state.hunts ?? []).find((h) => h.id === huntId && h.active);
  if (!hunt) return;
  hunt.hiddenUntilTick = Math.max(hunt.hiddenUntilTick ?? 0, state.tick + TICKS_PER_DAY);
  void hider;
}

function endHunt(state: WorldState, hunt: HuntState, reason: 'found' | 'timeout' | 'king_dead'): void {
  if (!hunt.active) return;
  hunt.active = false;
  hunt.endedTick = state.tick;
  hunt.reason = reason;
  emit(state, 'hunt.ended', { huntId: hunt.id, reason });
}

export function huntDaily(state: WorldState, _dayIndex: number): void {
  for (const hunt of state.hunts ?? []) {
    if (!hunt.active) continue;
    if (state.tick - hunt.startedTick >= HUNT_DAYS * TICKS_PER_DAY) {
      endHunt(state, hunt, 'timeout');
      continue;
    }
    const king = state.humans.find((h) => h.id === hunt.kingId);
    if (!king || !king.alive) {
      endHunt(state, hunt, 'king_dead');
      continue;
    }
    const target = state.humans.find((h) => h.id === hunt.targetId);
    if (!target || !target.alive) {
      endHunt(state, hunt, 'timeout');
      continue;
    }
    const hidden = hunt.hiddenUntilTick !== undefined && state.tick < hunt.hiddenUntilTick;
    if (!hidden) hunt.lastSighting = { x: target.x, y: target.y, tick: state.tick };

    // Punish households near the last sighting and known followers' households.
    const eligible = new Set<number>();
    for (const hh of state.households) {
      const members = hh.memberIds
        .map((id) => state.humans.find((h) => h.id === id))
        .filter((h): h is Human => h !== undefined);
      const near = members.some(
        (h) =>
          h.alive &&
          maxDist(h.x, h.y, hunt.lastSighting.x, hunt.lastSighting.y) <= HUNT_PUNISH_RANGE,
      );
      const follower = members.some(
        (h) =>
          h.alive &&
          h.belief.messenger.status === 'follower' &&
          (h.belief.messenger.messengerId === hunt.targetId ||
            (state.messengerId !== null && h.belief.messenger.messengerId === state.messengerId)),
      );
      const hasAdult = members.some((h) => h.alive && ageOf(h, state.tick) >= 16);
      if ((near || follower) && hasAdult) eligible.add(hh.id);
    }
    const rng = new Rng([...(state.rng.social ?? [0, 0, 0, 0])] as [number, number, number, number]);
    const punished: number[] = [];
    for (const hhId of [...eligible].sort((a, b) => a - b)) {
      if (rng.next() >= HUNT_PUNISH_CHANCE) continue;
      punished.push(hhId);
      const hh = state.households.find((x) => x.id === hhId)!;
      for (const id of hh.memberIds) {
        const m = state.humans.find((h) => h.id === id && h.alive && ageOf(h, state.tick) >= 16);
        if (!m) continue;
        m.status = 'servant';
        m.statusSinceTick = state.tick;
        m.servantUntilTick = state.tick + HUNT_SERVANT_DAYS * TICKS_PER_DAY;
      }
    }
    state.rng.social = rng.s;
    if (punished.length > 0) {
      emit(state, 'household_punished', { householdIds: punished, huntId: hunt.id });
    }

    if (!hidden) {
      const found = hunt.searcherIds.some((id) => {
        const s = state.humans.find((h) => h.id === id && h.alive);
        return s !== undefined && maxDist(s.x, s.y, target.x, target.y) <= HUNT_FIND_RANGE;
      });
      if (found) {
        target.status = 'servant';
        target.statusSinceTick = state.tick;
        target.servantUntilTick = undefined;
        const settlement = mainSettlementFor(state, hunt.kingdomPeopleId);
        if (settlement) moveIn(target, settlement.x, settlement.y);
        target.action = null;
        target.path = null;
        target.pathIndex = 0;
        endHunt(state, hunt, 'found');
        continue;
      }
    }
    requestHideDecisions(state, hunt);
  }
}

/** C-KINGDOM daily: founding, succession, servants, tribute, missionaries, hunts. */
export function kingdomDaily(state: WorldState, dayIndex: number): void {
  checkKingdoms(state);
  kingdomSuccessionDaily(state);
  expireSeasonalServants(state);
  endServitudeIfSmall(state);
  requestMakeServantsDecisions(state);
  requestTakeTributeDecisions(state);
  requestMissionaryDecisions(state);
  huntDaily(state, dayIndex);
}
