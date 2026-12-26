import type { SimEvent } from '@qh/contracts';

export type BubbleKind = 'speech' | 'thought' | 'prayer';

export interface Bubble {
  id: number;
  humanId: number;
  kind: BubbleKind;
  english: string;
  native: string | null;
  bornAt: number;
  /** the same for all lines of one talk */
  talk: string | null;
  /** prayers stay a little longer as a candle flame */
  ttlMs: number;
}

export const BUBBLE_MS = 8000;
export const PRAYER_MS = 14_000;
/** time to read a line before the other one answers */
export const TURN_MS = 1800;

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
        talk: `${ev.tick}|${[...new Set([ev.speakerId, ...ev.toIds])].sort((a, b) => a - b).join()}`,
        ttlMs: BUBBLE_MS,
      };
    case 'thought':
      return {
        id: ev.seq,
        humanId: ev.humanId,
        kind: 'thought',
        english: ev.text,
        native: null,
        bornAt: now,
        talk: null,
        ttlMs: BUBBLE_MS,
      };
    case 'prayer':
      return {
        id: ev.seq,
        humanId: ev.humanId,
        kind: 'prayer',
        english: ev.text,
        native: null,
        bornAt: now,
        talk: null,
        ttlMs: PRAYER_MS,
      };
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

/** A whole talk arrives in one moment. Each line waits until the one before it has been read. */
export function inTurn(before: readonly Bubble[], b: Bubble): Bubble {
  const last = b.talk && before.findLast((o) => o.talk === b.talk);
  return last ? { ...b, bornAt: Math.max(b.bornAt, last.bornAt + TURN_MS) } : b;
}

export function pruneBubbles(bubbles: readonly Bubble[], now: number): Bubble[] {
  return bubbles.filter((b) => now - b.bornAt < b.ttlMs);
}

interface Size {
  width: number;
  height: number;
}
export interface Rect extends Size {
  left: number;
  top: number;
}
export interface Candidate extends Size {
  id: number;
  humanId: number;
  x: number;
  y: number;
}
export type Placed = Candidate & Rect;
export function overlaps(a: Rect, b: Rect, gap = 0) {
  return (
    a.left < b.left + b.width + gap &&
    b.left < a.left + a.width + gap &&
    a.top < b.top + b.height + gap &&
    b.top < a.top + a.height + gap
  );
}
/** Newest first, preserving the last viable offset as the map moves. */
export function placeBubbles(
  lines: Candidate[],
  covers: Rect[],
  screen: Size,
  selected: number | null,
  previous: Placed[] = [],
) {
  const placed: Placed[] = [];
  const ordered = lines
    .slice()
    .reverse()
    .sort((a, b) => Number(b.humanId === selected) - Number(a.humanId === selected));
  const faces = ordered.map(({ x, y }) => ({ left: x - 18, top: y - 3, width: 36, height: 45 }));
  for (const line of ordered) {
    if (placed.length === 6) break;
    const { id, x, y, width: w, height: h } = line;
    if (
      x < 0 ||
      y < 0 ||
      x > screen.width ||
      y > screen.height ||
      covers.some((b) => overlaps(b, { left: x, top: y, width: 1, height: 1 }))
    )
      continue;
    const old = previous.find((b) => b.id === id);
    const slots: [number, number][] = [];
    if (old) slots.push([x + old.left - old.x, y + old.top - old.y]);
    for (const lift of [0, h + 12]) {
      for (const left of [x - w / 2, x - w - 15, x + 15]) slots.push([left, y - h - 16 - lift]);
      slots.push([x + 30, y - h / 2 - lift], [x - w - 30, y - h / 2 - lift]);
      if (!lift) slots.push([x - w / 2, y + 54], [x - w - 15, y + 54], [x + 15, y + 54]);
    }
    for (const [u, v] of slots) {
      const b = {
        ...line,
        left: Math.max(8, Math.min(Math.round(u), screen.width - w - 8)),
        top: Math.round(v),
      };
      if (b.top < 7 || b.top + h > screen.height - 7 || b.left + w > screen.width - 7) continue;
      if (
        placed.some((p) => overlaps(b, p, 9)) ||
        covers.some((p) => overlaps(b, p, 6)) ||
        faces.some((p) => overlaps(b, p, 4))
      )
        continue;
      placed.push(b);
      break;
    }
  }
  return placed;
}
