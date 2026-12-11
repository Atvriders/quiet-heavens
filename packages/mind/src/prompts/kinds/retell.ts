import { fill } from '../fill.js';
import type { RetellPayload } from '../payloads.js';

/** P-RETELL (03-prompts.md). */
export const RETELL_TEMPLATE = `You are telling {listenerNames} the story of {storyTitle}. As you remember it: "{tellerVersion}"
Tell it in your own words in AT MOST {budget} words. Keep what matters most to you; let the rest go.
Answer in JSON: {SCHEMA_HINT}`;

export function retellBlock(hint: string, p: Partial<RetellPayload>): string {
  return fill(RETELL_TEMPLATE, {
    listenerNames: p.listenerNames && p.listenerNames.length ? p.listenerNames.join(', ') : undefined,
    storyTitle: p.storyTitle,
    tellerVersion: p.tellerVersion,
    budget: p.budgetWords,
    SCHEMA_HINT: hint,
  });
}
