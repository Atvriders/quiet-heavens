import type { Human } from '../humans/model.js';
import { ageOf } from '../humans/model.js';
import type { WorldState } from '../core/state.js';

/** C-FAITH's floor on the learning rate once the warm start is over. */
export const ALPHA_MIN = { T: 0.1, A: 0.07, X: 0.1 } as const;

export interface FaithDay {
  day: number;
  humanId: number;
  talk: number | null;
  attention: number;
  action: number;
  T: number;
  A: number;
  X: number;
  faith: number;
  /** how many times each component has been updated (the warm start) */
  n: { T: number; A: number; X: number };
}

function ema(prev: number, x: number | null, n: number, alphaMin: number): { value: number; n: number } {
  if (x === null) return { value: prev, n };
  const next = n + 1;
  const alpha = Math.max(1 / next, alphaMin);
  return { value: prev + alpha * (x - prev), n: next };
}

/** Does this person know the Creator at all? Silence keeps everyone at zero. */
export function knowsCreator(h: Human): boolean {
  return h.belief.heardVoice || h.belief.firstHeardTick !== null;
}

const CREATOR_DAY_OFFSET = 36;

function dayOfTick(tick: number): number {
  return Math.floor((CREATOR_DAY_OFFSET + tick) / 144);
}

/** The `d` in talk_d, attention_d and action_d for one person. */
export function componentsFor(state: WorldState, h: Human, day: number): Pick<FaithDay, 'talk' | 'attention' | 'action'> {
  const tags = state.mindTagsDaily[`${day}:${h.id}`];
  const talk =
    tags && tags.mentions > 0
      ? // mean stance over outputs that named the Creator, mapped to 0..1
        (tags.stanceSum / tags.count + 1) / 2
      : null;
  const prayers = state.prayers.filter((p) => p.humanId === h.id && dayOfTick(p.tick) === day).length;
  const thinks = tags?.thinks ?? 0;
  const attention = Math.min(1, (thinks + prayers) / 3);
  const tests = state.covenantTests.filter((t) => t.humanId === h.id && t.day === day);
  const action = tests.length
    ? tests.filter((t) => t.kept).length / tests.length
    : Math.min(1, prayers);
  return { talk, attention, action };
}

/**
 * C-FAITH at midnight: the day that just ended sets T, A and X by an average
 * that starts at the plain mean and settles at α_min.
 */
export function faithDaily(state: WorldState, dayJustEnded?: number): FaithDay[] {
  const day = dayJustEnded ?? Math.floor((CREATOR_DAY_OFFSET + state.tick) / 144) - 1;
  const out: FaithDay[] = [];
  for (const h of state.humans) {
    if (!h.alive) continue;
    const c = componentsFor(state, h, day);
    if (knowsCreator(h)) {
      const T = ema(h.belief.components.T, c.talk, h.belief.counts.T, ALPHA_MIN.T);
      const A = ema(h.belief.components.A, c.attention, h.belief.counts.A, ALPHA_MIN.A);
      const X = ema(h.belief.components.X, c.action, h.belief.counts.X, ALPHA_MIN.X);
      h.belief.components = { T: T.value, A: A.value, X: X.value };
      h.belief.counts = { T: T.n, A: A.n, X: X.n };
      h.belief.faith = 100 * (0.35 * T.value + 0.3 * A.value + 0.35 * X.value);
    }
    out.push({
      day,
      humanId: h.id,
      talk: c.talk,
      attention: c.attention,
      action: c.action,
      T: h.belief.components.T,
      A: h.belief.components.A,
      X: h.belief.components.X,
      faith: h.belief.faith,
      n: { ...h.belief.counts },
    });
  }
  const ledger = (state.faithLedger ??= []);
  ledger.push(...out);
  if (ledger.length > 4000) ledger.splice(0, ledger.length - 4000);
  state.faithDailyWorld ??= {};
  state.faithDailyWorld[day] = worldFaith(state);
  return out;
}

/** C-FAITH: the mean over living humans aged five and over; 0 when none. */
export function worldFaith(state: WorldState): number {
  const grown = state.humans.filter((h) => h.alive && ageOf(h, state.tick) >= 5);
  if (grown.length === 0) return 0;
  return grown.reduce((sum, h) => sum + h.belief.faith, 0) / grown.length;
}

export function peopleFaith(state: WorldState, peopleId: number): number {
  const grown = state.humans.filter((h) => h.alive && h.peopleId === peopleId && ageOf(h, state.tick) >= 5);
  if (grown.length === 0) return 0;
  return grown.reduce((sum, h) => sum + h.belief.faith, 0) / grown.length;
}
