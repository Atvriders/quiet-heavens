import { emit } from '../core/events.js';
import type { WorldState } from '../core/state.js';
import type { Human } from '../humans/model.js';
import { lexOf } from '../lexicon/coin.js';
import { renderNative } from '../lexicon/render.js';
import { diaryDay } from './diary.js';

/** Where the voice spoke of it: the conversation that hears the rest. */
export interface SpokenIn {
  threadId: number;
  messageId: number;
}
/** So many people of a world come to the voice by themselves on one day. */
export const TELL_A_DAY = 6;

/**
 * C-TELL (round 7): what people say to the voice without having been spoken to. How an errand went always comes (`asked`);
 * everything else is rare, or it would mean nothing: a person once a day, a whole world six times. False: not said, and not to
 * be said later either. The words were chosen beforehand and are complete sentences.
 */
export function tellTheVoice(state: WorldState, h: Human, text: string, spoken: SpokenIn, asked = false): boolean {
  if (!h.alive || !text.trim()) return false;
  if (!asked) {
    const day = diaryDay(state.tick);
    const who = state.toldVoice?.day === day ? state.toldVoice.who : [];
    if (who.length >= TELL_A_DAY || who.includes(h.id)) return false;
    state.toldVoice = { day, who: [...who, h.id] };
  }
  h.recentLines = [...h.recentLines, text].slice(-600);
  emit(state, 'creator.reply', { threadId: spoken.threadId, messageId: spoken.messageId, humanId: h.id, text, native: renderNative(text, lexOf(state, h), [h.name]) });
  return true;
}
