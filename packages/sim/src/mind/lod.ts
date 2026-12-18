import type { Lod } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { respectOf } from '../social/relationships.js';
import { humanById } from '../core/humansIndex.js';

/** influence ∈ [0,1] stands in for C-ROLES influence until P7 wires the full model. */
export function influenceOf(state: WorldState, h: Human): number {
  const respect = respectOf(state, h.id);
  return Math.max(0, Math.min(1, respect / 100));
}

/** C-LOD score, recomputed every game hour. */
export function lodScore(state: WorldState, h: Human): number {
  const focus = state.focus;
  let score = 0;
  if (focus.followedId === h.id || focus.selectedId === h.id) score += 100;
  if (focus.openThreadIds.includes(h.id)) score += 80;
  if (h.roles.includes('messenger')) score += 70;
  if (h.roles.some((r) => r === 'chief' || r === 'priest' || r === 'prophet')) score += 40;
  const lastBig = state.lastBigSalienceTick[h.id];
  if (lastBig !== undefined && lastBig > state.tick - 36) score += 30;
  score += 10 * influenceOf(state, h);
  const followed = focus.followedId !== null ? humanById(state, focus.followedId) : undefined;
  if (followed && followed.alive) {
    const d = Math.max(Math.abs(followed.x - h.x), Math.abs(followed.y - h.y));
    if (d <= 10) score += 5;
  }
  return score;
}

/**
 * FOCAL/ACTIVE/BACKGROUND every game hour (C-LOD). Hysteresis: a FOCAL person
 * keeps FOCAL unless a newcomer outranks them by at least 15 points.
 */
export function recomputeLod(state: WorldState): void {
  const living = state.humans.filter((h) => h.alive);
  const followed = state.focus.followedId !== null ? humanById(state, state.focus.followedId) : undefined;
  const fastScore = (h: Human): number => {
    const focus = state.focus;
    let score = 0;
    if (focus.followedId === h.id || focus.selectedId === h.id) score += 100;
    if (focus.openThreadIds.includes(h.id)) score += 80;
    if (h.roles.includes('messenger')) score += 70;
    if (h.roles.some((r) => r === 'chief' || r === 'priest' || r === 'prophet')) score += 40;
    const lastBig = state.lastBigSalienceTick[h.id];
    if (lastBig !== undefined && lastBig > state.tick - 36) score += 30;
    score += 10 * influenceOf(state, h);
    if (followed && followed.alive) {
      const d = Math.max(Math.abs(followed.x - h.x), Math.abs(followed.y - h.y));
      if (d <= 10) score += 5;
    }
    return score;
  };
  const scored = living.map((h) => ({ h, score: fastScore(h) }));
  scored.sort((a, b) => b.score - a.score || a.h.id - b.h.id);
  const k = Math.max(0, state.mindRuntime.maxFocal);
  const a = Math.max(0, state.mindRuntime.maxActive);

  const focal: Human[] = scored.slice(0, k).map((s) => s.h);
  // Hysteresis: put previous FOCAL members back when the newcomer is not 15+ ahead.
  const prevFocal = living.filter((h) => h.lod === 'FOCAL' && !focal.includes(h));
  for (const prev of prevFocal) {
    // the weakest newcomer that is not itself a previous FOCAL
    let weakest: Human | null = null;
    let weakestScore = Infinity;
    for (const member of focal) {
      if (member.lod === 'FOCAL' && prevFocal.includes(member)) continue;
      const s = fastScore(member);
      if (s < weakestScore || (s === weakestScore && weakest !== null && member.id < weakest.id)) {
        weakest = member;
        weakestScore = s;
      }
    }
    if (weakest && fastScore(prev) >= weakestScore - 15) {
      focal[focal.indexOf(weakest)] = prev;
    }
  }

  const focalIds = new Set(focal.map((h) => h.id));
  const rest = scored.filter((s) => !focalIds.has(s.h.id));
  const activeIds = new Set(rest.slice(0, a).map((s) => s.h.id));
  for (const h of living) {
    h.lod = focalIds.has(h.id) ? 'FOCAL' : activeIds.has(h.id) ? 'ACTIVE' : 'BACKGROUND';
  }
}

/** C-LOD pacing: m = max(1, createdPerMin/maxRpm, projectedUsdPerHour/pacingUsdPerHour). */
export function intervalMultiplier(state: WorldState): number {
  // The multiplier exists to protect the day's budget; Eco has none.
  if (state.mindRuntime.ecoMode) return 1;
  const r = state.mindRuntime;
  const byRate = r.maxRequestsPerMinute > 0 ? r.createdPerMin / r.maxRequestsPerMinute : 0;
  const bySpend = r.pacingUsdPerHour > 0 ? r.projectedUsdPerHour / r.pacingUsdPerHour : 0;
  return Math.max(1, byRate, bySpend);
}

/** At speed index ≥ 4: FOCAL behaves as ACTIVE, except for REPLY (C-LOD). */
export function effectiveLod(state: WorldState, h: Human): Lod {
  if (!state.mindRuntime.ecoMode && state.mindRuntime.speedIndex >= 4 && h.lod === 'FOCAL') return 'ACTIVE';
  return h.lod;
}
