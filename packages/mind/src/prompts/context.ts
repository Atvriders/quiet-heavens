import { calendarAt, type MemoryItem, type PersonContext, type Situation } from '@qh/contracts';
import { fill } from './fill.js';

export const CONTEXT_TEMPLATE = `Now: {calendarText}. {weatherText}
You are at {placeText}. Around you: {nearbyText}
Your body: {needsText}. Mood: {moodWord}.
Your plan today: {planText}
What you believe about the voice: {creatorText}
Other powers you honor: {deitiesText}
People in your life: {relationshipsText}
What you remember (most relevant first):
{memoriesText}
Recent moments:
{recentEventsText}
{intrusiveText}
{ideaHintText}
{heraldIdeaText}`;

/** Mood words, plain and few. */
export function moodWord(mood: number): string {
  if (mood >= 60) return 'glad';
  if (mood >= 20) return 'content';
  if (mood > -20) return 'even';
  if (mood > -60) return 'low';
  return 'wretched';
}

/** "- (Year 2, autumn) text"; core memories carry a star (P-CONTEXT). */
export function formatMemory(m: MemoryItem): string {
  const cal = calendarAt(m.tick);
  const star = m.core ? '★ ' : '';
  return `- ${star}(Year ${cal.year}, ${cal.season}) ${m.text.trim()}`;
}

export function memoriesText(memories: readonly MemoryItem[]): string {
  if (memories.length === 0) return 'Nothing kept yet.';
  return memories.map(formatMemory).join('\n');
}

export function recentEventsText(lines: readonly string[]): string {
  if (lines.length === 0) return 'Nothing worth noting.';
  return lines.map((l) => `- ${l.trim()}`).join('\n');
}

/** P-CONTEXT: the user-message head before the kind block. */
export function renderContext(
  p: PersonContext,
  s: Situation | null,
  memories: readonly MemoryItem[],
  intrusive: string | null,
  heraldIdea: string | null = null,
): string {
  return fill(CONTEXT_TEMPLATE, {
    calendarText: s?.calendarText ?? 'unknown',
    weatherText: s?.weatherText ?? 'unknown',
    placeText: s?.placeText ?? 'unknown',
    nearbyText: s?.nearbyText ?? 'unknown',
    needsText: p.needsText,
    moodWord: moodWord(p.mood),
    planText: p.planText && p.planText.trim() ? p.planText : 'nothing planned yet',
    creatorText: p.creatorText,
    deitiesText: p.deitiesText,
    relationshipsText: p.relationshipsText,
    memoriesText: memoriesText(memories),
    recentEventsText: recentEventsText(s?.recentEventsText ?? []),
    intrusiveText: intrusive ? `A thought rises in you: "${intrusive.trim()}"` : '',
    ideaHintText: p.ideaHint ? `An idea keeps returning: "${p.ideaHint.trim()}"` : '',
    heraldIdeaText: heraldIdea ? `An idea came to you in the night: "${heraldIdea.trim()}"` : '',
  });
}
