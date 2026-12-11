import { fill, joinLines } from '../fill.js';
import type { ReflectPayload } from '../payloads.js';

/** P-REFLECT (03-prompts.md), with its two conditional hints. */
export const REFLECT_TEMPLATE = `It is night. Think back over what has happened. What do you now understand about yourself, the people around you, the world, and the voice?
{signatureHint}
{summarizeHint}
Answer in JSON: {SCHEMA_HINT}`;

export function signatureHint(sightings: readonly string[] | undefined): string {
  if (!sightings || sightings.length === 0) return '';
  const lines = [`You have seen a strange shape: ${sightings.join('; ')}. Think about it if it matters to you.`];
  if (sightings.length >= 2) lines.push('You have now seen the same shape in two different places.');
  return lines.join('\n');
}

export function summarizeHint(oldMemories: readonly string[] | undefined): string {
  if (!oldMemories || oldMemories.length === 0) return '';
  const list = oldMemories.map((m) => `- ${m.trim()}`).join('\n');
  return `Also write \`summary\`: the gist of these old memories in your own words:\n${list}`;
}

export function reflectBlock(hint: string, p: Partial<ReflectPayload>): string {
  return joinLines([
    fill(REFLECT_TEMPLATE, {
      signatureHint: signatureHint(p.sightings),
      summarizeHint: summarizeHint(p.oldMemories),
      SCHEMA_HINT: hint,
    }),
  ]);
}
