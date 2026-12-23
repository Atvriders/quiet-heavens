import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';

/** Devotion thresholds and rates (C-RELIGION). */
export const DEVOTION_DECAY_PER_DAY = 0.005;
export const WORSHIP_DEVOTION = 0.05;

export function devotionTo(h: Human, deityId: number): number {
  return h.belief.devotions.find((d) => d.deityId === deityId)?.devotion ?? 0;
}

export const CONVERSION_DEVOTION = 0.6;

export function addDevotion(state: WorldState, h: Human, deityId: number, delta: number): number {
  let entry = h.belief.devotions.find((d) => d.deityId === deityId);
  if (!entry) {
    entry = { deityId, devotion: 0 };
    h.belief.devotions.push(entry);
  }
  entry.devotion = Math.max(0, Math.min(1, entry.devotion + delta));
  // r5 C-RELIGION: a person may turn to a deity, but only their own devotion does it.
  if (entry.devotion >= CONVERSION_DEVOTION && h.religiousAffiliation !== deityId) {
    const deity = state.deities.find((d) => d.id === deityId);
    if (deity) {
      const old = h.religiousAffiliation ?? null;
      h.religiousAffiliation = deityId;
      emit(state, 'deity.converted', { humanId: h.id, deityId });
      emitMemoryWrite(state, h.id, {
        kind: 'reflection',
        text: old === null ? `${h.name} turned to ${deity.name}.` : `${h.name} turned from one power to ${deity.name}.`,
        importance: 7,
        core: false,
        tags: ['conversion', 'deity'],
      });
    }
  }
  return entry.devotion;
}

/** The deity this person is most devoted to, if any (C-HABITS worship). */
export function maxDevotion(h: Human): { deityId: number; devotion: number } | null {
  let best: { deityId: number; devotion: number } | null = null;
  for (const d of h.belief.devotions) {
    if (!best || d.devotion > best.devotion) best = { deityId: d.deityId, devotion: d.devotion };
  }
  return best;
}

/** C-RELIGION: −0.005 per day for every devotion. */
export function devotionDaily(state: WorldState): void {
  for (const h of state.humans) {
    if (!h.alive) continue;
    for (const d of h.belief.devotions) d.devotion = Math.max(0, d.devotion - DEVOTION_DECAY_PER_DAY);
  }
}

/** A child inherits 0.5 × the mean of their parents' devotion at age 12. */
export function inheritDevotions(state: WorldState, child: Human): void {
  const parents = child.parents
    .map((id) => (id === null ? undefined : state.humans.find((h) => h.id === id)))
    .filter((h): h is Human => h !== undefined);
  if (parents.length === 0) return;
  const sums = new Map<number, number>();
  for (const p of parents) for (const d of p.belief.devotions) sums.set(d.deityId, (sums.get(d.deityId) ?? 0) + d.devotion);
  for (const [deityId, total] of sums) {
    const value = 0.5 * (total / parents.length);
    if (value <= 0) continue;
    const existing = child.belief.devotions.find((d) => d.deityId === deityId);
    if (existing) existing.devotion = Math.min(1, existing.devotion + value);
    else child.belief.devotions.push({ deityId, devotion: Math.min(1, value) });
  }
}
