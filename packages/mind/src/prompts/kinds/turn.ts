import { fill } from '../fill.js';
import type { TurnPayload } from '../payloads.js';

/** P-CONVERSE-TURN (03-prompts.md). */
export const TURN_TEMPLATE = `You are talking with {otherNames}. So far:
{transcriptText}
Say your next line (or end the conversation).
Answer in JSON: {SCHEMA_HINT}`;

export function transcriptText(transcript: TurnPayload['transcript'] | undefined): string {
  if (!transcript || transcript.length === 0) return 'Nothing has been said yet.';
  return transcript.map((l) => `- ${l.speaker}: "${l.text.trim()}"`).join('\n');
}

export function turnBlock(hint: string, p: Partial<TurnPayload>): string {
  return fill(TURN_TEMPLATE, {
    otherNames: p.otherNames && p.otherNames.length ? p.otherNames.join(', ') : undefined,
    transcriptText: transcriptText(p.transcript),
    SCHEMA_HINT: hint,
  });
}
