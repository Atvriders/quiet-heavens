/** C-ECO pacing: a REPLY appears after 1.2–4 s, scaled by its length, with the
 * typing indicator. Controlled by settings.ai.eco.typingDelay. */
export const MIN_TYPING_DELAY_MS = 1200;
export const MAX_TYPING_DELAY_MS = 3600;

export function replyTypingDelayMs(text: string): number {
  const chars = [...text].length;
  const scaled = 1000 + chars * 25;
  return Math.max(MIN_TYPING_DELAY_MS, Math.min(MAX_TYPING_DELAY_MS, scaled));
}
