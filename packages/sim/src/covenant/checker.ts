import type { ActionKind, CovenantRule } from '@qh/contracts';
import type { Human, TargetRef } from '../humans/model.js';
import type { WorldState } from '../core/state.js';
import { clamp100 } from '../humans/model.js';
import { emit } from '../core/events.js';

/** The covenant's extra actions (C-COVENANT) on top of the sim's own kinds. */
export type CovenantAction = ActionKind | 'EAT_FROM' | 'HARM' | 'KILL' | 'WORSHIP_OTHER' | 'LIE' | 'WORK';

const AFFECTED: Partial<Record<string, CovenantAction[]>> = {
  EAT: ['EAT', 'EAT_FROM'],
  FORAGE: ['EAT_FROM'],
  FIGHT: ['HARM'],
  THROW_STONE: ['HARM'],
  BREAK: ['HARM'],
  WORSHIP: ['WORSHIP_OTHER'],
  OFFER: ['WORSHIP_OTHER'],
  GATHER: ['WORK'],
  FORAGE_WOOD: ['WORK'],
  BUILD: ['WORK'],
  CRAFT: ['WORK'],
  PLANT: ['WORK'],
  TEND: ['WORK'],
  HARVEST: ['WORK'],
};

/** The covenant actions a given sim action can amount to. */
export function covenantActionsFor(kind: ActionKind): CovenantAction[] {
  return AFFECTED[kind] ?? [kind as CovenantAction];
}

export function targetKey(target: CovenantRule['target']): string {
  switch (target.kind) {
    case 'landmark':
      return `landmark:${target.id}`;
    case 'resource':
      return `resource:${target.resource}`;
    case 'item':
      return `item:${target.item}`;
    case 'human':
      return `human:${target.role ?? ''}`;
    case 'deity':
      return 'deity';
    case 'place':
      return `place:${target.x},${target.y},${target.radius}`;
    default:
      return 'any';
  }
}

const FOODS = ['fruit', 'berry', 'meat', 'fish', 'grain', 'root', 'nut'];

/** Fidelity at or above which the person is said to know a rule. */
export const KNOWLEDGE_FIDELITY = 0.3;

export function knowsRule(h: Human, ruleId: number): boolean {
  return h.belief.knownRules.some((k) => k.ruleId === ruleId && k.fidelity >= KNOWLEDGE_FIDELITY);
}

/** Does this action, on this target, break that rule? */
export function ruleMatches(
  rule: CovenantRule,
  kind: ActionKind,
  target: TargetRef | null,
  state: WorldState,
  h: Human,
): boolean {
  if (rule.mode !== 'FORBID') return false;
  const actions = covenantActionsFor(kind);
  if (!actions.includes(rule.action as CovenantAction)) return false;
  const t = rule.target;
  switch (t.kind) {
    case 'any':
      return true;
    case 'landmark': {
      // EAT of something that came from that landmark (C-COVENANT).
      if (rule.action === 'EAT_FROM') {
        const source = sourceOfItem(state, h, kind, target);
        return source === t.id;
      }
      return target?.kind === 'landmark' && target.id === t.id;
    }
    case 'item':
    case 'resource': {
      const wanted = (t.kind === 'item' ? t.item : t.resource).toLowerCase();
      if (!wanted) return true;
      if (rule.action === 'EAT_FROM') {
        return h.inventory.some((i) => i.item.toLowerCase().includes(wanted) && i.qty > 0);
      }
      return true;
    }
    case 'human':
      return kind === 'FIGHT' || kind === 'THROW_STONE' || rule.action === 'KILL';
    case 'deity':
      return kind === 'WORSHIP' || kind === 'OFFER';
    default:
      return false;
  }
}

/** Which landmark an eaten or gathered thing came from, if it is known. */
function sourceOfItem(state: WorldState, h: Human, kind: ActionKind, target: TargetRef | null): string | null {
  void state;
  if (kind === 'EAT') {
    const food = h.inventory.find((i) => i.qty > 0 && FOODS.includes(i.item)) ?? h.inventory.find((i) => i.qty > 0);
    if (!food) return null;
    return h.itemSources?.[food.item] ?? null;
  }
  if (target?.kind === 'landmark') return target.id ?? null;
  return null;
}

export interface KeepRecord {
  ruleId: number;
  action: string;
  target: string;
  untilTick: number;
}

/** A kept rule excludes that deed for 24 game hours (C-COVENANT). */
export function excludeFor(state: WorldState, h: Human, rule: CovenantRule): void {
  const record: KeepRecord = {
    ruleId: rule.id,
    action: rule.action,
    target: targetKey(rule.target),
    untilTick: state.tick + 144,
  };
  h.ruleKeeps = [...(h.ruleKeeps ?? []).filter((k) => k.untilTick > state.tick && k.ruleId !== rule.id), record];
}

export function isExcluded(state: WorldState, h: Human, ruleId: number): boolean {
  return (h.ruleKeeps ?? []).some((k) => k.ruleId === ruleId && k.untilTick > state.tick);
}

/**
 * C-COVENANT keep probability for the quiet mind:
 * clamp(0.3 + 0.4·faith/100 + 0.2·diligence + 0.2·trust − 0.3·emergency).
 */
export function keepProbability(h: Human, faith: number, emergency: boolean): number {
  const diligence = h.traits.diligence ?? 0.5;
  const p = 0.3 + 0.4 * (faith / 100) + 0.2 * diligence + 0.2 * h.belief.trustInVoice - (emergency ? 0.3 : 0);
  return Math.max(0.05, Math.min(0.98, p));
}

/** Counts toward the Action component (read by P4.4's faith job). */
export function recordTest(state: WorldState, h: Human, ruleId: number, kept: boolean): void {
  const day = Math.floor(state.tick / 144);
  state.covenantTests.push({ humanId: h.id, day, ruleId, kept });
  if (state.covenantTests.length > 2000) state.covenantTests.splice(0, state.covenantTests.length - 2000);
  const key = `${h.id}:${day}`;
  const row = (state.covenantDaily[key] ??= { tests: 0, kept: 0 });
  row.tests += 1;
  if (kept) row.kept += 1;
}

/** Is a REQUIRE window open and unmet for this person today? */
export function requireBonus(state: WorldState, h: Human, kind: ActionKind): number {
  const day = Math.floor(state.tick / 144);
  const doy = day % 120;
  for (const raw of state.rules) {
    const rule = raw as CovenantRule;
    if (rule.mode !== 'REQUIRE' || !knowsRule(h, rule.id)) continue;
    if (!covenantActionsFor(kind).includes(rule.action as CovenantAction)) continue;
    if (rule.when?.everyNthDay && doy % rule.when.everyNthDay !== 0) continue;
    const done = state.covenantTests.some(
      (t) => t.humanId === h.id && t.day === day && t.ruleId === rule.id && t.kept,
    );
    if (!done) return 30;
  }
  return 0;
}

/** Nightly: close REQUIRE windows that ended unfinished (kept or broken). */
export function covenantDaily(state: WorldState, dayIndex: number): void {
  const closing = dayIndex - 1;
  if (closing < 0) return;
  const doy = closing % 120;
  for (const h of state.humans) {
    if (!h.alive) continue;
    for (const raw of state.rules) {
      const rule = raw as CovenantRule;
      if (rule.mode !== 'REQUIRE' || !knowsRule(h, rule.id)) continue;
      if (rule.when?.everyNthDay && doy % rule.when.everyNthDay !== 0) continue;
      const kept = state.covenantTests.some(
        (t) => t.humanId === h.id && t.day === closing && t.ruleId === rule.id && t.kept,
      );
      const recorded = state.covenantTests.some((t) => t.humanId === h.id && t.day === closing && t.ruleId === rule.id);
      if (!recorded) recordTest(state, h, rule.id, kept);
    }
  }
}

/**
 * The moment of choice (C-COVENANT). Returns 'allow' when the deed may start;
 * 'block' when the person keeps the rule, is waiting on a DECIDE, or has the
 * deed excluded for another day.
 */
export function gateCovenant(
  state: WorldState,
  h: Human,
  kind: ActionKind,
  target: TargetRef | null,
  createDecide: (rule: CovenantRule) => void,
): 'allow' | 'block' {
  for (const raw of state.rules) {
    const rule = raw as CovenantRule;
    if (!rule.checkable || rule.mode !== 'FORBID' || !knowsRule(h, rule.id)) continue;
    if (!ruleMatches(rule, kind, target, state, h)) continue;
    if (isExcluded(state, h, rule.id)) return 'block';
    const focal = h.lod === 'FOCAL' || h.lod === 'ACTIVE';
    if (focal) {
      createDecide(rule);
      return 'block';
    }
    const emergency = h.needs.satiety < 12 || h.needs.hydration < 12 || h.needs.safety < 20;
    const keep = state.rng.humans !== undefined ? rollKeep(state, keepProbability(h, h.belief.faith, emergency)) : true;
    if (keep) {
      excludeFor(state, h, rule);
      recordTest(state, h, rule.id, true);
      return 'block';
    }
    recordTest(state, h, rule.id, false);
    emitViolation(state, h, rule, true);
    return 'allow';
  }
  return 'allow';
}

function rollKeep(state: WorldState, p: number): boolean {
  // The humans stream already drives everyday choices; reuse it for the roll.
  const r = state.rng['humans']!;
  let x = r[0]! | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  r[0] = x | 0;
  return ((x >>> 0) % 100000) / 100000 < p;
}

function emitViolationEvent(state: WorldState, humanId: number, ruleId: number, knowing: boolean): void {
  emit(state, 'covenant.violated', { ruleId, humanId, knowing });
}

export function emitViolation(state: WorldState, h: Human, rule: CovenantRule, knowing: boolean): void {
  emitViolationEvent(state, h.id, rule.id, knowing);
}

export { clamp100 };
