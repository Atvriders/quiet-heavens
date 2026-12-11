import { fill } from '../fill.js';

/** P-PLAN (03-prompts.md). */
export const PLAN_TEMPLATE = `It is morning. Decide what you mean to do today: up to five intentions, in order, using only things you can actually do.
If you feel you must pray today, write the prayer as you would say it, and to whom.
If an idea for doing something new comes to you, say it plainly.
Answer in JSON: {SCHEMA_HINT}`;

export function planBlock(hint: string): string {
  return fill(PLAN_TEMPLATE, { SCHEMA_HINT: hint });
}
