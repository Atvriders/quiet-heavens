import { TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf } from '../humans/model.js';
import { createMindRequest } from '../mind/triggers.js';
import { getRegardRaw } from '../social/relationships.js';
import { findSplitSite } from './siteSearch.js';
import { foundPeople } from './peoples.js';

/**
 * C-GROUPS split step 3: every other adult is asked whether to follow the
 * leader. Eco: follow if affinity to the leader > affinity to the chief,
 * kin +20 (passed as a chance so the Eco engine stays deterministic).
 */
export function askFollowers(state: WorldState, leader: Human, peopleId: number): void {
  const chief = state.humans.find((h) => h.alive && h.peopleId === peopleId && h.roles.includes('chief'));
  const adults = state.humans.filter((h) => h.alive && h.peopleId === peopleId && ageOf(h, state.tick) >= 16 && h.id !== leader.id);
  state.pendingSplit = { peopleId, leaderId: leader.id, followers: [leader.id], pending: adults.length };
  for (const a of adults) {
    const kin =
      leader.children.includes(a.id) ||
      leader.parents.includes(a.id) ||
      a.parents.includes(leader.id) ||
      a.children.includes(leader.id) ||
      leader.partnerId === a.id
        ? 20
        : 0;
    const follow = getRegardRaw(state, a.id, leader.id).affinity + kin > (chief ? getRegardRaw(state, a.id, chief.id).affinity : 0);
    createMindRequest(
      state,
      'DECIDE',
      [a],
      {
        decision: 'follow_leader',
        leaderId: leader.id,
        peopleId,
        ecoFollowChance: follow ? 1 : 0,
        options: [
          { id: 'follow', label: 'follow' },
          { id: 'stay', label: 'stay' },
        ],
        deadlineTick: state.tick + TICKS_PER_DAY,
      },
      { priority: 1 },
    );
  }
  if (adults.length === 0) finalizeSplit(state);
}

/** DECIDE leave_people result. */
export function resolveLeave(state: WorldState, leader: Human, choice: string): void {
  const peopleId = leader.peopleId;
  const st = state.tension[peopleId];
  const leaves = /leave/i.test(choice) && !/stay/i.test(choice);
  if (!leaves) {
    if (st) st.pendingSplit = false;
    return;
  }
  askFollowers(state, leader, peopleId);
}

/** DECIDE follow_leader result. */
export function resolveFollow(state: WorldState, decider: Human, choice: string): void {
  const split = state.pendingSplit;
  if (!split || decider.id === split.leaderId) return;
  if (!split.followers.includes(decider.id) && /follow/i.test(choice) && !/stay/i.test(choice)) {
    split.followers.push(decider.id);
  }
  split.pending -= 1;
  if (split.pending <= 0) finalizeSplit(state);
}

/**
 * C-GROUPS split step 5-6: at least two adults, a legal site, a new people
 * with a forked lexicon and a NAME job, a settlement at the site, and the
 * members (with their minor children) moved there.
 */
export function finalizeSplit(state: WorldState): void {
  const split = state.pendingSplit;
  state.pendingSplit = null;
  if (!split) return;
  const st = state.tension[split.peopleId];
  if (st) {
    st.pendingSplit = false;
    st.asked = false;
    st.highDays = 0;
    st.budDays = 0;
  }
  const leader = state.humans.find((h) => h.id === split.leaderId && h.alive);
  if (!leader) return;
  const adultIds = new Set(split.followers);
  if (adultIds.size < 2) return;
  // C-GROUPS: minors follow their mother.
  const minors: number[] = [];
  for (const h of state.humans) {
    if (!h.alive || h.peopleId !== split.peopleId || ageOf(h, state.tick) >= 16) continue;
    const parents = h.parents
      .map((id) => (id === null ? undefined : state.humans.find((p) => p.id === id)))
      .filter((p): p is Human => p !== undefined);
    const mother = parents.find((p) => p.sex === 'F');
    if (mother && adultIds.has(mother.id) && !minors.includes(h.id)) minors.push(h.id);
  }
  const memberIds = [...adultIds, ...minors];
  const site = findSplitSite(state, split.peopleId);
  if (!site) return;
  const people = foundPeople(state, {
    parentId: split.peopleId,
    leaderId: leader.id,
    memberIds,
    name: 'a new people',
    gloss: 'the ones who left',
  });
  state.settlements.push({
    id: ++state.counters.settlement!,
    peopleId: people.id,
    name: people.name,
    x: site.x,
    y: site.y,
    foundedTick: state.tick,
    lastDwellingTick: state.tick,
  });
  for (const hid of memberIds) {
    const h = state.humans.find((x) => x.id === hid);
    if (!h) continue;
    h.x = site.x;
    h.y = site.y;
    h.action = null;
    h.path = null;
    h.pathIndex = 0;
  }
}
