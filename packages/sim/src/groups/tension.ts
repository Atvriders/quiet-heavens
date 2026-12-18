import { TICKS_PER_DAY } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { ageOf } from '../humans/model.js';
import { getRegardRaw } from '../social/relationships.js';
import { createMindRequest } from '../mind/triggers.js';

/** C-GROUPS thresholds. */
export const TENSION_SPLIT = 0.45;
export const TENSION_SPLIT_DAYS = 30;
export const BUD_ADULTS = 30;
export const BUD_CROWDING = 0.8;
export const BUD_DAYS = 60;
export const MAX_PEOPLES_BY_SIZE: Record<string, number> = { S: 6, M: 10, L: 14 };

const FOOD = new Set(['berries', 'fruit', 'grain', 'porridge', 'roots', 'meat', 'cooked_meat', 'fish', 'cooked_fish', 'eggs', 'milk']);

export function maxPeoples(state: WorldState): number {
  return MAX_PEOPLES_BY_SIZE[state.config.size] ?? 14;
}

export function adultsOf(state: WorldState, peopleId: number): Human[] {
  return state.humans.filter((h) => h.alive && h.peopleId === peopleId && ageOf(h, state.tick) >= 16);
}

export function crowdingOf(adults: number): number {
  return Math.max(0, (adults - 12) / 24);
}

/** C-GROUPS: T = 0.4·beliefDiv + 0.3·conflict + 0.2·crowding + 0.1·scarcity, each in [0,1]. */
export function tensionFor(state: WorldState, peopleId: number): number {
  const forced = state.forcedTension?.[peopleId];
  if (typeof forced === 'number') return forced;
  const adults = adultsOf(state, peopleId);
  if (adults.length === 0) return 0;
  const n = adults.length;
  const faiths = adults.map((h) => h.belief.faith / 100);
  const meanFaith = faiths.reduce((s, f) => s + f, 0) / n;
  const sd = Math.sqrt(faiths.reduce((s, f) => s + (f - meanFaith) ** 2, 0) / n);
  const devout = adults.filter((h) => h.belief.devotions.some((d) => d.devotion > 0.5)).length / n;
  const beliefDiv = Math.max(Math.min(1, 2 * sd), 4 * devout * (1 - devout));
  const since = state.tick - 30 * TICKS_PER_DAY;
  let quarrels = 0;
  for (const h of state.humans) {
    if (h.peopleId !== peopleId) continue;
    for (const a of h.recentActions) if (a.tick >= since && (a.kind === 'ARGUE' || a.kind === 'FIGHT')) quarrels += 1;
  }
  const conflict = Math.min(1, quarrels / n);
  const crowding = crowdingOf(n);
  const food = adults.reduce(
    (s, h) => s + h.inventory.filter((i) => FOOD.has(i.item)).reduce((a, i) => a + i.qty, 0),
    0,
  );
  const foodSecurity = food / (n * 10);
  const scarcity = Math.max(0, 1 - foodSecurity);
  return 0.4 * beliefDiv + 0.3 * conflict + 0.2 * crowding + 0.1 * scarcity;
}

/** The split candidate: the adult with influence >= 0.4 who is least tied to the chief / most divergent. */
export function pickSplitLeader(state: WorldState, peopleId: number): Human | null {
  const adults = adultsOf(state, peopleId);
  const eligible = adults.filter((h) => h.influence >= 0.4);
  if (eligible.length === 0) return null;
  const chief = adults.find((h) => h.roles.includes('chief'));
  const meanFaith = adults.reduce((s, h) => s + h.belief.faith, 0) / adults.length;
  let best: Human | null = null;
  let bestScore = -Infinity;
  for (const h of eligible) {
    const affinity = chief ? getRegardRaw(state, h.id, chief.id).affinity : 0;
    const score = -affinity + Math.abs(h.belief.faith - meanFaith);
    if (score > bestScore || (score === bestScore && best !== null && h.id < best.id)) {
      best = h;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Daily (C-GROUPS): update each people's tension and streaks; when a division
 * (T >= 0.45 for 30 days, >= 6 adults) or budding (30 adults, crowding >= 0.8
 * for 60 days) holds and the island can hold another people, the leader is
 * asked whether to leave.
 */
export function tensionDaily(state: WorldState, _dayIndex: number): void {
  for (const people of [...state.people]) {
    const adults = adultsOf(state, people.id);
    const t = tensionFor(state, people.id);
    const crowding = crowdingOf(adults.length);
    const st = (state.tension[people.id] ??= { tension: 0, highDays: 0, budDays: 0, asked: false, pendingSplit: false });
    st.tension = t;
    st.highDays = t >= TENSION_SPLIT ? st.highDays + 1 : 0;
    st.budDays = adults.length >= BUD_ADULTS && crowding >= BUD_CROWDING ? st.budDays + 1 : 0;
    const division = t >= TENSION_SPLIT && st.highDays >= TENSION_SPLIT_DAYS && adults.length >= 6;
    const budding = adults.length >= BUD_ADULTS && crowding >= BUD_CROWDING && st.budDays >= BUD_DAYS;
    if (!division && !budding) {
      st.asked = false;
      continue;
    }
    if (state.people.length >= maxPeoples(state)) continue;
    if (st.asked || st.pendingSplit) continue;
    const leader = pickSplitLeader(state, people.id);
    if (!leader) continue;
    st.asked = true;
    st.pendingSplit = true;
    createMindRequest(
      state,
      'DECIDE',
      [leader],
      {
        decision: 'leave_people',
        peopleId: people.id,
        options: [
          { id: 'leave', label: 'leave' },
          { id: 'stay', label: 'stay' },
        ],
        deadlineTick: state.tick + TICKS_PER_DAY,
      },
      { priority: 1 },
    );
  }
}
