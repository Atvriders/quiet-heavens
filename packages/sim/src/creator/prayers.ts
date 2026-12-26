import { TICKS_PER_DAY, WONDERS, clipText } from '@qh/contracts';
import type { WorldState } from '../core/state.js';
import { emit } from '../core/events.js';
import { emitMemoryWrite } from '../mind/memoryEvents.js';
import type { MiracleKind } from './miracles.js';

/** Days a prayer may wait before silence starts to cost trust (C-FAITH). */
export const PRAYER_PATIENCE_DAYS = 3;
/** trustInVoice lost per day once the wait passes that patience. */
export const PRAYER_TRUST_DECAY = 0.02;

export interface PrayerState {
  id: number;
  humanId: number;
  tick: number;
  text: string;
  status: 'open' | 'answered' | 'dismissed';
  /** the game day this prayer was last counted against trust */
  chargedThroughDay: number;
}

/** The daily prayer bookkeeping: unanswered words quietly cost trust. */
export function prayersDaily(state: WorldState, dayIndex: number): void {
  for (const prayer of state.prayers) {
    if (prayer.status !== 'open') continue;
    const h = state.humans.find((x) => x.id === prayer.humanId);
    if (!h || !h.alive) {
      prayer.status = 'dismissed';
      continue;
    }
    const ageDays = Math.floor((state.tick - prayer.tick) / 144);
    if (ageDays < PRAYER_PATIENCE_DAYS) continue;
    if (prayer.chargedThroughDay >= dayIndex) continue;
    prayer.chargedThroughDay = dayIndex;
    h.belief.trustInVoice = Math.max(0, h.belief.trustInVoice - PRAYER_TRUST_DECAY);
    if (h.belief.trustInVoice < 0.35 && !h.belief.doubts.includes('My prayers go unanswered.')) {
      h.belief.doubts = [...h.belief.doubts, 'My prayers go unanswered.'].slice(-8);
    }
  }
}

const PRAYER_MIRACLE_WORDS: Partial<Record<MiracleKind, RegExp>> = {
  rain: /\b(?:rain|water|drink|thirst|shower|wet|sky)\b/i,
  calm: /\b(?:storm|wind|calm|quiet|peace)\b/i,
  heal: /\b(?:heal|sick|ill|health|pain|wound|fever)\b/i,
  bless_harvest: /\b(?:harvest|food|crop|grain|hunger|eat|bread|field)\b/i,
  // ext: r6 C-WONDERS §6
  dry_spell: /\b(?:dry|sun|(?:stop|end|enough|less) (?:the |of the |of |this )?rain)\b/i,
  guiding_light: /\b(?:light|lead|guide|way|path|sign)\b/i,
  rainbow: /\b(?:sign|hope|peace)\b/i,
  dark_noon: /\b(?:sign|show (?:me|us) you)\b/i,
  spring: /\b(?:water|drink|thirst|well|spring)\b/i,
  dry_way: /\b(?:cross|across|river|flood|way)\b/i,
  low_water: /\b(?:flood|water|sea|drown)\b/i,
  plenty: /\b(?:food|hunger|eat|berries|roots|fish|starv\w*)\b/i,
  wonder_tree: /\b(?:food|hunger|eat|fruit|tree)\b/i,
  call_herd: /\b(?:food|hunger|eat|meat|hunt|deer|goats?|herd)\b/i,
  turn_wolves: /\b(?:wolf|wolves|pack|beasts?|teeth)\b/i,
  bless_child: /\b(?:child|children|baby|son|daughter)\b/i,
  open_eyes: /\b(?:teach|learn|know|understand|wisdom|how to)\b/i,
  dream: /\b(?:sign|answer|speak|dream|guide)\b/i,
  shield: /\b(?:protect|safe|keep|guard|danger|afraid|shield)\b/i,
};

/** r5 C-RELIGION: a prayer is a person's own hope; the answer is experienced as trust and relief, never forced worship. */
export function closePrayer(state: WorldState, prayer: PrayerState, status: 'answered' | 'dismissed'): void {
  if (prayer.status === status) return;
  prayer.status = status;
  const h = state.humans.find((x) => x.id === prayer.humanId && x.alive);
  if (!h) return;
  if (status === 'answered') {
    h.belief.trustInVoice = Math.min(1, h.belief.trustInVoice + 0.06);
    h.belief.stance = Math.max(-1, Math.min(1, h.belief.stance + 0.03));
    const stillWaiting = state.prayers.some(
      (p) => p.humanId === h.id && p.status === 'open' && Math.floor((state.tick - p.tick) / TICKS_PER_DAY) >= PRAYER_PATIENCE_DAYS,
    );
    if (!stillWaiting) h.belief.doubts = h.belief.doubts.filter((d) => d !== 'My prayers go unanswered.');
    emit(state, 'prayer.answered', { prayerId: prayer.id, humanId: h.id, text: clipText(prayer.text, 160) });
    emitMemoryWrite(state, h.id, {
      kind: 'revelation',
      text: `My prayer was answered: "${clipText(prayer.text, 120)}"`,
      importance: 7,
      core: false,
      tags: ['prayer', 'answered'],
    });
  } else {
    h.belief.trustInVoice = Math.max(0, h.belief.trustInVoice - 0.03);
    if (!h.belief.doubts.includes('I called, and no answer came.')) {
      h.belief.doubts = [...h.belief.doubts, 'I called, and no answer came.'].slice(-8);
    }
  }
}

/** A real wonder answers open prayers whose words ask for what the wonder actually did. */
export function answerMatchingPrayers(state: WorldState, kind: MiracleKind, targetId: number | null): number {
  const words = PRAYER_MIRACLE_WORDS[kind];
  if (!words) return 0;
  const forOne = WONDERS[kind].target === 'person' || kind === 'heal';
  const target = targetId !== null ? state.humans.find((h) => h.id === targetId) : undefined;
  let answered = 0;
  for (const prayer of state.prayers) {
    if (prayer.status !== 'open' || !words.test(prayer.text)) continue;
    if (forOne && prayer.humanId !== targetId) continue;
    if (kind === 'bless_harvest' && target) {
      const h = state.humans.find((x) => x.id === prayer.humanId);
      if (!h || h.peopleId !== target.peopleId) continue;
    }
    closePrayer(state, prayer, 'answered');
    answered += 1;
  }
  return answered;
}

/** Test hook and server bridge: 0.02 per day of silence beyond the patience. */
export function unansweredDays(state: WorldState, prayer: PrayerState): number {
  const open = prayer.status === 'open';
  if (!open) return 0;
  const days = Math.floor((state.tick - prayer.tick) / 144);
  return Math.max(0, days - PRAYER_PATIENCE_DAYS);
}
