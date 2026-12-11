import { fill } from '../fill.js';
import type { NamePayload } from '../payloads.js';

/** P-NAME (03-prompts.md). */
export const NAME_TEMPLATE = `{nameQuestion}
Your people's words sound like: {exampleWords}. Use only those sounds.
Answer in JSON with the name, what it means, and (for a god) its domain: {SCHEMA_HINT}`;

export function nameBlock(hint: string, p: Partial<NamePayload>): string {
  return fill(NAME_TEMPLATE, {
    nameQuestion: p.nameQuestion,
    exampleWords: p.exampleWords && p.exampleWords.length ? p.exampleWords.join(', ') : undefined,
    SCHEMA_HINT: hint,
  });
}
