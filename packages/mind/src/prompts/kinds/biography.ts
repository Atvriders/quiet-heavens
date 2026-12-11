import { fill } from '../fill.js';
import type { BiographyPayload } from '../payloads.js';

/** P-BIOGRAPHY; system block 1 is STABLE_CHRONICLER. */
export const BIOGRAPHY_TEMPLATE = `For the people of {peopleName} ({peopleSummary}), write short life sketches for these persons: {personsText}
Each: life summary (≤ 60 words), up to 3 memories they would hold, and what they believe about "the voice" given this people's story: "{peopleCreatorVersion}".
Answer in JSON: {SCHEMA_HINT}`;

export function biographyBlock(hint: string, p: Partial<BiographyPayload>): string {
  return fill(BIOGRAPHY_TEMPLATE, {
    peopleName: p.peopleName,
    peopleSummary: p.peopleSummary,
    personsText: p.personsText,
    peopleCreatorVersion: p.peopleCreatorVersion,
    SCHEMA_HINT: hint,
  });
}
