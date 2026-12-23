import type { Situation } from '@qh/contracts';
import { fill } from '../fill.js';
import type { MurmurChatPayload, MurmurPlanPayload } from '../payloads.js';

/** P-MURMUR-PLAN; system block 1 is STABLE_MURMUR plus "Your name: {murmurName}." */
export const MURMUR_PLAN_TEMPLATE = `World now: {calendarText}. {weatherText}
Weather to come (only you know this): {forecastText}
People (public view): {peopleDigest}
Your recent whispers and what followed: {whisperHistory}
Your notes: {murmurNotes}
You may place {whispersAvailable} whispers over the next three days. Choose targets and words.
Answer in JSON: {SCHEMA_HINT}`;

/** P-MURMUR-CHAT; system block 1 is STABLE_MURMUR. */
export const MURMUR_CHAT_TEMPLATE = `The one who made this world speaks to you: "{creatorMessage}"
Earlier between you: {chatHistory}
What you have done lately: {murmurSummary}
Answer the maker in your own voice. You may be defiant, curious, or cold; never servile; never lie about what you can do.
Answer in JSON: {SCHEMA_HINT}`;

export function murmurPlanBlock(
  hint: string,
  p: Partial<MurmurPlanPayload>,
  s: Situation | null,
): string {
  const base = fill(MURMUR_PLAN_TEMPLATE, {
    calendarText: s?.calendarText ?? 'unknown',
    weatherText: s?.weatherText ?? 'unknown',
    forecastText: p.forecastText,
    peopleDigest: p.peopleDigest,
    whisperHistory: p.whisperHistory ?? 'Nothing yet.',
    murmurNotes: p.murmurNotes ?? 'Nothing yet.',
    whispersAvailable: p.whispersAvailable,
    SCHEMA_HINT: hint,
  });
  const hints = Array.isArray(p.tacticHints) ? p.tacticHints.filter((h) => typeof h === 'string' && h.trim()) : [];
  if (hints.length === 0) return base;
  return `${base}\nPublic pressures you may use (true, known facts):\n${hints.map((h) => `- ${h}`).join('\n')}`;
}

export function murmurChatBlock(hint: string, p: Partial<MurmurChatPayload>): string {
  return fill(MURMUR_CHAT_TEMPLATE, {
    creatorMessage: p.creatorMessage,
    chatHistory: p.chatHistory ?? 'Nothing yet.',
    murmurSummary: p.murmurSummary ?? 'Nothing yet.',
    SCHEMA_HINT: hint,
  });
}
