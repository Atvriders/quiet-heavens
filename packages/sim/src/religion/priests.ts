import { TICKS_PER_YEAR } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';

/** Record a devotion act (worship or offering received) for the priest rule. */
export function recordDevotionAct(state: WorldState, h: Human, deityId: number, _kind: 'worship' | 'offer'): void {
  let entry = h.belief.devotions.find((d) => d.deityId === deityId);
  if (!entry) {
    entry = { deityId, devotion: 0 };
    h.belief.devotions.push(entry);
  }
  const acts = (entry.acts ??= []);
  acts.push(state.tick);
  const cutoff = state.tick - TICKS_PER_YEAR;
  while (acts.length > 0 && acts[0]! < cutoff) acts.shift();
}

/** C-RELIGION priest: devotion >= 0.5 and >= 10 worship or offering-received acts within one year. */
export function isPriest(state: WorldState, h: Human, deityId: number): boolean {
  const entry = h.belief.devotions.find((d) => d.deityId === deityId);
  if (!entry || entry.devotion < 0.5) return false;
  const cutoff = state.tick - TICKS_PER_YEAR;
  return (entry.acts ?? []).filter((t) => t >= cutoff).length >= 10;
}

/** The priest of a deity: the most devoted person who meets the rule, if any. */
export function priestFor(state: WorldState, deityId: number): Human | null {
  let best: Human | null = null;
  let bestDevotion = -1;
  for (const h of state.humans) {
    if (!h.alive || !isPriest(state, h, deityId)) continue;
    const d = h.belief.devotions.find((x) => x.deityId === deityId)?.devotion ?? 0;
    if (d > bestDevotion || (d === bestDevotion && best !== null && h.id < best.id)) {
      best = h;
      bestDevotion = d;
    }
  }
  return best;
}
