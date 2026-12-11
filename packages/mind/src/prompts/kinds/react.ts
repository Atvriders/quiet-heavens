import { fill } from '../fill.js';
import type { ReactPayload } from '../payloads.js';

/** P-REACT (03-prompts.md). */
export const REACT_TEMPLATE = `Something has just happened: {eventText}
React as yourself. What goes through you, what (if anything) do you say aloud and to whom, what will you remember, do you pray, and do you decide to do something right now?
Answer in JSON: {SCHEMA_HINT}`;

export function reactBlock(hint: string, p: Partial<ReactPayload>): string {
  return fill(REACT_TEMPLATE, { eventText: p.eventText, SCHEMA_HINT: hint });
}
