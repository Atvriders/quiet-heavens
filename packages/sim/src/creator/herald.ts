import { Rng, TICKS_PER_DAY, type HeraldView } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { urgentNeed } from '../humans/model.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import { createMindRequest } from '../mind/triggers.js';
import { murmurPressure } from '../murmur/pressure.js';
import { recordIntervention } from './interventions.js';
import { parseIdeaCommand } from '../mind/ideaCommand.js';

/** C-HERALD constants. */
export const HERALD_IDEA_MAX_WORDS = 20;
/** Tick within each day at which the Herald delivers (22:00; tick 0 is 06:00). */
export const HERALD_DELIVERY_TICK_IN_DAY = 96;

/** C-HERALD: the next 22:00 strictly after `tick`. */
export function nextHeraldDeliveryTick(tick: number): number {
  const rem = ((tick % TICKS_PER_DAY) + TICKS_PER_DAY) % TICKS_PER_DAY;
  let delta = (HERALD_DELIVERY_TICK_IN_DAY - rem + TICKS_PER_DAY) % TICKS_PER_DAY;
  if (delta === 0) delta = TICKS_PER_DAY;
  return tick + delta;
}

function heraldRng(state: WorldState): Rng {
  if (!state.rng.herald) state.rng.herald = Rng.fromSeed(state.worldSeed >>> 0, 'herald').s;
  return new Rng([...state.rng.herald] as [number, number, number, number]);
}

/**
 * C-HERALD perception:
 * clamp(0.3 + 0.3·curiosity + 0.2·[need or mood band low or worse]
 *       + 0.2·(1 − pressure/100), 0.05, 0.95).
 */
export function heraldPerceptionChance(state: WorldState, h: Human): number {
  const curiosity = h.traits.curiosity ?? 0.5;
  const lowNeed = urgentNeed(h.needs) !== null || h.needs.health < 50;
  const lowMood = (h.mood - 50) * 2 < -10; // Eco moodBand low or worse
  const pressure = murmurPressure(state);
  const p =
    0.3 +
    0.3 * curiosity +
    0.2 * (lowNeed || lowMood ? 1 : 0) +
    0.2 * (1 - pressure / 100);
  return Math.max(0.05, Math.min(0.95, p));
}

/** C-HERALD: one roll on the `herald` RNG stream. */
export function rollHeraldPerception(state: WorldState, h: Human): boolean {
  const rng = heraldRng(state);
  const roll = rng.next();
  state.rng.herald = rng.s;
  return roll < heraldPerceptionChance(state, h);
}

/**
 * Eco accept_idea chance:
 * clamp(0.2 + 0.3·curiosity + 0.2·influence + 0.2·[the idea names an action
 * they can do], 0, 0.9).
 */
export function heraldAcceptChance(state: WorldState, h: Human, text: string): number {
  const curiosity = h.traits.curiosity ?? 0.5;
  const actionNamed = parseIdeaCommand(state, h, text) !== null;
  const p = 0.2 + 0.3 * curiosity + 0.2 * h.influence + 0.2 * (actionNamed ? 1 : 0);
  return Math.max(0, Math.min(0.9, p));
}

/** C-HERALD: the Herald's public view for the panel and tests. */
export function heraldView(state: WorldState): HeraldView {
  const h = state.herald;
  return {
    created: h !== undefined,
    createdTick: h?.createdTick ?? null,
    pending: h?.pendingIdea ? { ...h.pendingIdea } : null,
    last: h?.lastIdea ? { ...h.lastIdea } : null,
  };
}

/** C-HERALD: called every sim tick; delivers a waiting idea at 22:00. */
export function heraldTick(state: WorldState): void {
  const herald = state.herald;
  if (!herald?.pendingIdea) return;
  if (state.tick < herald.pendingIdea.deliverTick) return;
  const { targetId, text, deliverTick } = herald.pendingIdea;
  herald.pendingIdea = undefined;
  const target = state.humans.find((h) => h.id === targetId && h.alive);
  if (!target) {
    herald.lastIdea = { targetId, text, deliverTick, perceived: false };
    emit(state, 'herald.delivered', { targetId, perceived: false });
    emit(state, 'herald.dissolved', { targetId });
    return;
  }
  const perceived = rollHeraldPerception(state, target);
  herald.lastIdea = { targetId, text, deliverTick, perceived };
  emit(state, 'herald.delivered', { targetId, perceived });
  recordIntervention(state, 'herald_idea', targetId, { targetId });
  if (!perceived) {
    emit(state, 'herald.dissolved', { targetId });
    return;
  }
  // An intrusive memory with no source; the exact Creator text.
  emitMemoryWrite(state, target.id, {
    kind: 'intrusive',
    text: `An idea came in the night: ${text}`,
    importance: 7,
    people: [],
    tags: [],
  });
  // Injected into the next mind request as "An idea came to you in the night".
  target.pendingHeraldIdea = text;
  const acceptChance = heraldAcceptChance(state, target, text);
  createMindRequest(
    state,
    'DECIDE',
    [target],
    {
      decision: 'accept_idea',
      questionText: `An idea came to you in the night: '${text}'. Will you act on it?`,
      options: [
        { id: 'act', label: 'act' },
        { id: 'ignore', label: 'ignore' },
      ],
      ideaText: text,
      acceptChance,
    },
    { priority: 1 },
  );
}
