import type { RelationshipView } from '@qh/contracts';
import type { WorldState, RegardState, TieState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { clamp100, round3 } from '../humans/model.js';
import { emit } from '../core/events.js';
import { lexOf } from '../lexicon/coin.js';
import { renderNative } from '../lexicon/render.js';

export function getRegard(state: WorldState, from: number, to: number): RegardState {
  let r = state.regards.find((x) => x.from === from && x.to === to);
  if (!r) {
    r = { from, to, affinity: 0, trust: 50, respect: 0 };
    state.regards.push(r);
  }
  return r;
}

export function ensureTie(state: WorldState, a: number, b: number): TieState {
  const [x, y] = a < b ? [a, b] : [b, a];
  let t = state.ties.find((tt) => tt.a === x && tt.b === y);
  if (!t) {
    t = { a: x, b: y, familiarity: 0, bond: 'none' };
    state.ties.push(t);
  }
  return t;
}

export function getTie(state: WorldState, a: number, b: number): TieState {
  return ensureTie(state, a, b);
}

/** respectOf(X) = mean of others' respect toward X. */
export function respectOf(state: WorldState, id: number): number {
  const rows = state.regards.filter((r) => r.to === id);
  if (rows.length === 0) return 0;
  return round3(rows.reduce((s, r) => s + r.respect, 0) / rows.length);
}

/** C-SOCIAL drift: familiarity grows with proximity, affinity decays 1%/day apart. */
export function socialHourly(state: WorldState): void {
  const living = state.humans.filter((h) => h.alive);
  for (const a of living)
    for (const b of living) {
      if (b.id <= a.id) continue;
      const d = Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
      const tie = ensureTie(state, a.id, b.id);
      if (d <= 3) {
        tie.familiarity = round3(Math.min(100, tie.familiarity + 1));
        const ra = getRegard(state, a.id, b.id);
        const rb = getRegard(state, b.id, a.id);
        ra.affinity = round3(Math.min(100, ra.affinity + 0.5));
        rb.affinity = round3(Math.min(100, rb.affinity + 0.5));
        if (a.householdId !== null && a.householdId === b.householdId) {
          a.needs.social = clamp100(a.needs.social + 0.5);
          b.needs.social = clamp100(b.needs.social + 0.5);
        }
      } else if (state.tick % 144 === 0) {
        const ra = getRegard(state, a.id, b.id);
        const rb = getRegard(state, b.id, a.id);
        ra.affinity = round3(ra.affinity * 0.99);
        rb.affinity = round3(rb.affinity * 0.99);
      }
    }
}

export interface ConversationResult {
  spoke: boolean;
  social: number;
  familiarity: number;
}

/** Simplified Eco template conversation (C-SOCIAL): social +15, familiarity +2. */
export function tryConversation(state: WorldState, a: Human, b: Human): ConversationResult {
  const tie = ensureTie(state, a.id, b.id);
  const ra = getRegard(state, a.id, b.id);
  if (ra.lastTalkTick !== undefined && state.tick - ra.lastTalkTick < 3 * 144) {
    return { spoke: false, social: 0, familiarity: 0 };
  }
  ra.lastTalkTick = state.tick;
  getRegard(state, b.id, a.id).lastTalkTick = state.tick;
  tie.familiarity = round3(Math.min(100, tie.familiarity + 2));
  a.needs.social = clamp100(a.needs.social + 15);
  b.needs.social = clamp100(b.needs.social + 15);
  const ra2 = getRegard(state, a.id, b.id);
  const rb2 = getRegard(state, b.id, a.id);
  ra2.affinity = round3(Math.min(100, ra2.affinity + 2));
  rb2.affinity = round3(Math.min(100, rb2.affinity + 2));
  const english = `The river is high today, ${b.name}.`;
  emit(state, 'speech', {
    speakerId: a.id,
    toIds: [b.id],
    english,
    native: renderNative(english, lexOf(state, a), [a.name, b.name]),
  });
  return { spoke: true, social: 15, familiarity: 2 };
}

/** Relationship rows for the inspector. */
export function relationshipsFor(state: WorldState, h: Human): RelationshipView[] {
  return state.humans
    .filter((o) => o.id !== h.id && (state.regards.some((r) => r.from === h.id && r.to === o.id) || o.parents.includes(h.id) || h.parents.includes(o.id) || h.partnerId === o.id))
    .map((o) => {
      const ra = getRegard(state, h.id, o.id);
      const rb = getRegard(state, o.id, h.id);
      const tie = getTie(state, h.id, o.id);
      let kin: RelationshipView['kin'] = 'none';
      if (h.partnerId === o.id) kin = 'partner';
      else if (h.parents.includes(o.id)) kin = 'parent';
      else if (o.parents.includes(h.id)) kin = 'child';
      else if (h.parents.some((p) => p !== null && o.parents.includes(p))) kin = 'sibling';
      return {
        otherId: o.id,
        otherName: o.name,
        kin,
        bond: tie.bond,
        affinity: ra.affinity,
        trust: ra.trust,
        respect: ra.respect,
        familiarity: tie.familiarity,
        towardMe: { affinity: rb.affinity, trust: rb.trust, respect: rb.respect },
      };
    });
}
