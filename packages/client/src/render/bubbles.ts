import type { SimEvent } from '@qh/contracts';

export type BubbleKind = 'speech' | 'thought' | 'prayer';

export interface Bubble {
  id: number;
  humanId: number;
  kind: BubbleKind;
  english: string;
  native: string | null;
  bornAt: number;
  /** prayers stay a little longer as a candle flame */
  ttlMs: number;
}

export const BUBBLE_MS = 8000;
export const PRAYER_MS = 14_000;

/** Turns the live event stream into bubbles; null for everything else. */
export function bubbleFromEvent(ev: SimEvent, now: number): Bubble | null {
  switch (ev.type) {
    case 'speech':
      return {
        id: ev.seq,
        humanId: ev.speakerId,
        kind: 'speech',
        english: ev.english,
        native: ev.native,
        bornAt: now,
        ttlMs: BUBBLE_MS,
      };
    case 'thought':
      return { id: ev.seq, humanId: ev.humanId, kind: 'thought', english: ev.text, native: null, bornAt: now, ttlMs: BUBBLE_MS };
    case 'prayer':
      return { id: ev.seq, humanId: ev.humanId, kind: 'prayer', english: ev.text, native: null, bornAt: now, ttlMs: PRAYER_MS };
    default:
      return null;
  }
}

/** Native words by default (the world as its people hear it); English on toggle. */
export function bubbleText(b: Bubble, translate: boolean): string {
  if (b.kind !== 'speech') return b.english;
  if (translate) return b.english;
  return b.native && b.native.trim() ? b.native : '(gestures)';
}

export function pruneBubbles(bubbles: readonly Bubble[], now: number): Bubble[] {
  return bubbles.filter((b) => now - b.bornAt < b.ttlMs);
}
