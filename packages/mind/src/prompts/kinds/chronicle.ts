import { fill } from '../fill.js';
import type { ChroniclePayload } from '../payloads.js';

/** P-CHRONICLE; system block 1 is STABLE_CHRONICLER. */
export const CHRONICLE_TEMPLATE = `{scopeText} from Year {fromYear} to Year {toYear}. Events: {eventsText}
Write a title and at most 180 words. Answer in JSON: {SCHEMA_HINT}`;

export function chronicleBlock(hint: string, p: Partial<ChroniclePayload>): string {
  return fill(CHRONICLE_TEMPLATE, {
    scopeText: p.scopeText,
    fromYear: p.fromYear,
    toYear: p.toYear,
    eventsText: p.eventsText,
    SCHEMA_HINT: hint,
  });
}
