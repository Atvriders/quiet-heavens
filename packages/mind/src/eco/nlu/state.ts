/** C-ECO conversation state: where this exchange sits in the thread. */
export type ContactState = 'first' | 'repeat' | 'after_silence' | 'after_unanswered';

export interface ThreadStateInput {
  /** how many messages the Creator has sent to this person before */
  priorMessages?: number;
  /** game days since the voice last spoke to them */
  silentDays?: number;
  /** prayers this person left open (unanswered) */
  unansweredPrayers?: number;
}

export const SILENCE_DAYS = 30;

export function contactState(input: ThreadStateInput): ContactState {
  if ((input.priorMessages ?? 0) === 0) return 'first';
  if ((input.unansweredPrayers ?? 0) > 0) return 'after_unanswered';
  if ((input.silentDays ?? 0) >= SILENCE_DAYS) return 'after_silence';
  return 'repeat';
}
