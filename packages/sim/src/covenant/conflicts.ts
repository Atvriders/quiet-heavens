import type { CovenantRule } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { knowsRule, targetKey } from './checker.js';

/** ext: r5 C-RELIGION — two commandments that cannot both be kept. */
export interface CommandmentConflict {
  ruleA: number;
  ruleB: number;
  action: string;
  reason: string;
}

const CONFLICT_DOUBT = 'The voice commands what it forbids.';

function conflictsOnTargets(a: CovenantRule, b: CovenantRule): boolean {
  if (a.target.kind === 'any' || b.target.kind === 'any') return true;
  if (a.target.kind !== b.target.kind) return false;
  return targetKey(a.target) === targetKey(b.target);
}

/** Every pair of known rules where one forbids what the other requires. */
export function findCommandmentConflicts(state: WorldState): CommandmentConflict[] {
  const rules = state.rules as CovenantRule[];
  const out: CommandmentConflict[] = [];
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const a = rules[i]!;
      const b = rules[j]!;
      if (!a || !b || a.mode === b.mode) continue;
      if (a.action !== b.action || !conflictsOnTargets(a, b)) continue;
      const forbid = a.mode === 'FORBID' ? a : b;
      const require = a.mode === 'REQUIRE' ? a : b;
      out.push({
        ruleA: forbid.id,
        ruleB: require.id,
        action: a.action,
        reason: `"${forbid.text}" forbids what "${require.text}" requires.`,
      });
    }
  }
  return out;
}

/**
 * Daily: people who know both sides of a contradiction notice it. It costs a
 * little trust and becomes a doubt of their own; nobody is made to break a rule.
 */
export function commandmentConflictDaily(state: WorldState): number {
  const conflicts = findCommandmentConflicts(state);
  if (conflicts.length === 0) return 0;
  const seen = (state.commandmentConflictsSeen ??= []);
  let noticed = 0;
  for (const c of conflicts) {
    const key = `${c.ruleA}:${c.ruleB}:${c.action}`;
    const fresh = !seen.includes(key);
    if (fresh) seen.push(key);
    for (const h of state.humans) {
      if (!h.alive || !knowsRule(h, c.ruleA) || !knowsRule(h, c.ruleB)) continue;
      if (fresh) {
        emit(state, 'covenant.conflict', { ruleA: c.ruleA, ruleB: c.ruleB, action: c.action });
        emitMemoryWrite(state, h.id, {
          kind: 'thought',
          text: `The commandments contradict each other: ${c.reason}`,
          importance: 6,
          core: false,
          tags: ['covenant', 'conflict'],
        });
        noticed += 1;
      }
      if (!h.belief.doubts.includes(CONFLICT_DOUBT)) {
        h.belief.doubts = [...h.belief.doubts, CONFLICT_DOUBT].slice(-8);
      }
      h.belief.trustInVoice = Math.max(0, h.belief.trustInVoice - 0.004);
    }
  }
  return noticed;
}
