import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { createMindRequest } from '../mind/triggers.js';

/** C-REVELATION: the recipient must be the one acting, or within this range. */
export const WITNESS_RANGE = 6;

export type RevealBy = 'BREAK' | 'DIG' | 'INSPECT' | 'TIME';

interface RevealTarget {
  kind: 'node' | 'tile' | 'structure' | 'artifact';
  id?: number;
  x?: number;
  y?: number;
}

function matches(fact: WorldState['facts'][number], target: RevealTarget): boolean {
  const o = fact.object;
  if (o.kind !== target.kind) return false;
  if (o.kind === 'tile') return o.x === target.x && o.y === target.y;
  return o.id === target.id;
}

/**
 * C-REVELATION: a revealing action marks the fact, then every person who was
 * told about it is checked — they must have done the deed or been nearby.
 */
export function revealFact(state: WorldState, by: Human | null, target: RevealTarget): number[] {
  const verified: number[] = [];
  for (const fact of state.facts) {
    if (fact.revealed) continue;
    if (fact.revealBy === 'TIME') continue;
    if (!matches(fact, target)) continue;
    fact.revealed = true;
    fact.revealedTick = state.tick;
    emit(state, 'fact.revealed', { factId: fact.id, byHumanId: by?.id ?? null });
    for (const h of state.humans) {
      if (!h.alive) continue;
      const told = h.belief.pendingFacts.some((p) => p.factId === fact.id);
      if (!told) continue;
      const witness =
        by !== null &&
        (h.id === by.id || Math.max(Math.abs(h.x - by.x), Math.abs(h.y - by.y)) <= WITNESS_RANGE);
      if (!witness) continue;
      verify(state, h, fact.id, fact.text);
      verified.push(h.id);
    }
  }
  return verified;
}

/** The reward for a verified word (C-REVELATION). */
export function verify(state: WorldState, h: Human, factId: number, text: string): void {
  h.belief.pendingFacts = h.belief.pendingFacts.filter((p) => p.factId !== factId);
  h.belief.trustInVoice = Math.min(1, h.belief.trustInVoice + 0.3);
  emit(state, 'revelation.verified', { humanId: h.id, factId });
  emitMemoryWrite(state, h.id, {
    kind: 'revelation',
    text: `It told me: "${text}". It was true.`,
    importance: 10,
    core: true,
    tags: ['verified'],
  });
  const day = Math.floor((36 + state.tick) / 144);
  const row = (state.mindTagsDaily[`${day}:${h.id}`] ??= {
    count: 0,
    stanceSum: 0,
    mentions: 0,
    thinks: 0,
    emotions: {},
    signatures: {},
  });
  row.thinks += 3; // +3 to that day's attention count
  createMindRequest(state, 'REACT', [h], {
    eventText: `What the voice told you came true: ${text}`,
    salience: 9,
  });
}

/** C-REVELATION: a TIME fact comes true on its own day, for those still living. */
export function timeFactsDaily(state: WorldState, dayIndex: number): void {
  for (const fact of state.facts) {
    if (fact.kind !== 'future_weather' || fact.revealed) continue;
    if (fact.futureDay === undefined || fact.futureDay > dayIndex) continue;
    fact.revealed = true;
    fact.revealedTick = state.tick;
    emit(state, 'fact.revealed', { factId: fact.id, byHumanId: null });
    for (const h of state.humans) {
      if (!h.alive) continue;
      if (!h.belief.pendingFacts.some((p) => p.factId === fact.id)) continue;
      verify(state, h, fact.id, fact.text);
    }
  }
}
