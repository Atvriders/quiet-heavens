import { fill } from '../fill.js';
import type { DecidePayload } from '../payloads.js';

/** P-DECIDE (03-prompts.md); the sim builds the question and the option list. */
export const DECIDE_TEMPLATE = `You must choose now: {questionText}
Options: {optionsText}
Choose one option id. Give your reason as you would think it.
Answer in JSON: {SCHEMA_HINT}`;

export function optionsText(options: DecidePayload['options'] | undefined): string {
  if (!options || options.length === 0) return 'unknown';
  return options.map((o) => `- ${o.id}: ${o.label}`).join('\n');
}

export function decideBlock(hint: string, p: Partial<DecidePayload>): string {
  return fill(DECIDE_TEMPLATE, {
    questionText: p.questionText,
    optionsText: optionsText(p.options),
    SCHEMA_HINT: hint,
  });
}
