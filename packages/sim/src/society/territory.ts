import { TICKS_PER_DAY } from '@qh/contracts';
import type { SettlementState, TerritoryDisputeState, WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { ageOf, type Human } from '../humans/model.js';

export const SETTLEMENT_BASE_RADIUS = 4;
export const SETTLEMENT_MAX_RADIUS = 10;
export const TERRITORY_TREATY_DAYS = 60;
export const TERRITORY_RESOLUTION_DAYS = 60;

const far = (a: { x: number; y: number }, x: number, y: number): number => Math.max(Math.abs(a.x - x), Math.abs(a.y - y));

function adultsNear(state: WorldState, peopleId: number, x: number, y: number, radius: number): Human[] {
  return state.humans.filter(
    (h) => h.alive && h.peopleId === peopleId && ageOf(h, state.tick) >= 16 && far(h, x, y) <= radius,
  );
}

/** Land claimed around a settlement grows with its living population and local institutions. */
export function territoryRadiusFor(state: WorldState, settlement: SettlementState): number {
  const pop = state.humans.filter(
    (h) => h.alive && h.peopleId === settlement.peopleId && far(h, settlement.x, settlement.y) <= 12,
  ).length;
  const institution = state.structures.some(
    (s) => s.builtTick !== null && (s.kind === 'temple' || s.kind === 'shrine') && far(s, settlement.x, settlement.y) <= 12,
  ) ? 1 : 0;
  return Math.min(SETTLEMENT_MAX_RADIUS, SETTLEMENT_BASE_RADIUS + Math.floor(Math.sqrt(Math.max(0, pop)) / 2) + institution);
}

function activeBetween(state: WorldState, aPeopleId: number, bPeopleId: number): TerritoryDisputeState | undefined {
  const low = Math.min(aPeopleId, bPeopleId), high = Math.max(aPeopleId, bPeopleId);
  return (state.territorialDisputes ?? []).find(
    (d) => d.resolvedTick === null && Math.min(d.aPeopleId, d.bPeopleId) === low && Math.max(d.aPeopleId, d.bPeopleId) === high,
  );
}

function resolve(state: WorldState, dispute: TerritoryDisputeState, reason: 'treaty' | 'abandoned' | 'timeout', winnerPeopleId: number | null): void {
  dispute.resolvedTick = state.tick;
  dispute.resolution = reason;
  dispute.winnerPeopleId = winnerPeopleId;
  emit(state, 'territory.resolved', { disputeId: dispute.id, winnerPeopleId, reason });
}

/**
 * Daily: settlements claims land; overlapping claims of different peoples become a
 * dispute. Outcomes are conditional: an abandoned side yields, otherwise after a
 * long standoff the border becomes a treaty. Nobody is moved by force.
 */
export function territoryDaily(state: WorldState): number {
  for (const s of state.settlements) {
    if (s.territoryRadius === undefined) {
      s.territoryRadius = territoryRadiusFor(state, s);
      s.claimedTick = state.tick;
    }
  }
  const settlements = [...state.settlements].sort((a, b) => a.id - b.id);
  let created = 0;
  for (let i = 0; i < settlements.length; i++) {
    const a = settlements[i]!;
    for (let j = i + 1; j < settlements.length; j++) {
      const b = settlements[j]!;
      if (a.peopleId === b.peopleId) continue;
      const ra = a.territoryRadius ?? SETTLEMENT_BASE_RADIUS;
      const rb = b.territoryRadius ?? SETTLEMENT_BASE_RADIUS;
      const dist = far(a, b.x, b.y);
      const overlap = ra + rb - dist;
      if (overlap <= 0) continue;
      const existing = activeBetween(state, a.peopleId, b.peopleId);
      if (existing) {
        existing.overlap = Math.max(existing.overlap, overlap);
        existing.x = Math.floor((a.x + b.x) / 2);
        existing.y = Math.floor((a.y + b.y) / 2);
        continue;
      }
      const dispute: TerritoryDisputeState = {
        id: (state.territorialDisputes ?? []).length + 1,
        aPeopleId: a.peopleId, bPeopleId: b.peopleId, aSettlementId: a.id, bSettlementId: b.id,
        x: Math.floor((a.x + b.x) / 2), y: Math.floor((a.y + b.y) / 2),
        overlap, startedTick: state.tick, resolvedTick: null, resolution: null, winnerPeopleId: null,
      };
      (state.territorialDisputes ??= []).push(dispute);
      emit(state, 'territory.dispute', {
        disputeId: dispute.id, aPeopleId: a.peopleId, bPeopleId: b.peopleId,
        aSettlementId: a.id, bSettlementId: b.id, x: dispute.x, y: dispute.y, overlap,
      });
      created += 1;
    }
  }
  // Resolve existing disputes when the situation has plainly changed.
  for (const d of state.territorialDisputes ?? []) {
    if (d.resolvedTick !== null) continue;
    const aSettlement = state.settlements.find((s) => s.id === d.aSettlementId);
    const bSettlement = state.settlements.find((s) => s.id === d.bSettlementId);
    const aExists = state.people.some((p) => p.id === d.aPeopleId) && aSettlement !== undefined;
    const bExists = state.people.some((p) => p.id === d.bPeopleId) && bSettlement !== undefined;
    if (!aExists && !bExists) { resolve(state, d, 'abandoned', null); continue; }
    if (!aExists) { resolve(state, d, 'abandoned', d.bPeopleId); continue; }
    if (!bExists) { resolve(state, d, 'abandoned', d.aPeopleId); continue; }
    const aAdults = adultsNear(state, d.aPeopleId, aSettlement!.x, aSettlement!.y, (aSettlement!.territoryRadius ?? 4) + 4);
    const bAdults = adultsNear(state, d.bPeopleId, bSettlement!.x, bSettlement!.y, (bSettlement!.territoryRadius ?? 4) + 4);
    if (aAdults.length === 0 && bAdults.length > 0) { resolve(state, d, 'abandoned', d.bPeopleId); continue; }
    if (bAdults.length === 0 && aAdults.length > 0) { resolve(state, d, 'abandoned', d.aPeopleId); continue; }
    if (state.tick - d.startedTick >= TERRITORY_TREATY_DAYS * TICKS_PER_DAY) {
      resolve(state, d, 'treaty', null);
    }
  }
  return created;
}

/** Active disputes only, for trade, views and chronicles. */
export function activeTerritorialDisputes(state: WorldState): TerritoryDisputeState[] {
  return (state.territorialDisputes ?? []).filter((d) => d.resolvedTick === null);
}
