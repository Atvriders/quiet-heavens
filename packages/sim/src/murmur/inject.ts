import type { WorldState } from '../core/state.js';
import type { WhisperState } from './state.js';

/**
 * C-MURMUR injection: the next mind request built for this person carries the
 * whisper as `payload.intrusive` (rendered as "A thought rises in you: …",
 * never with a source). Consumed once.
 */
export function takeIntrusiveWhisper(state: WorldState, humanId: number): WhisperState | null {
  const w = state.murmur.whispers.find((x) => x.targetId === humanId && x.perceived && !x.delivered);
  if (!w) return null;
  w.delivered = true;
  w.injectedTick = state.tick;
  return w;
}

/** A perceived whisper waiting to be injected (read-only). */
export function pendingIntrusiveWhisper(state: WorldState, humanId: number): WhisperState | null {
  return state.murmur.whispers.find((x) => x.targetId === humanId && x.perceived && !x.delivered) ?? null;
}
