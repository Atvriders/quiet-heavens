import { fill, joinLines } from '../fill.js';
import { factsText } from '../../facts.js';
import type { ReplyPayload } from '../payloads.js';

/** P-REPLY (03-prompts.md). The voice is never attributed to anyone. */
export const REPLY_TEMPLATE = `The voice that is not a sound has come into you. It means: "{creatorMessage}"
{groupText}
{priorContactText}
{verificationText}
{factsLine}Answer it, in your own way. You may ask, thank, doubt, refuse, or stay silent in your answer ("..." is allowed). Say what you now think the voice is, and whether you will tell others.
Answer in JSON: {SCHEMA_HINT}`;

export function groupText(otherNames: readonly string[] | undefined): string {
  if (!otherNames || otherNames.length === 0) return '';
  return `${otherNames.join(', ')} also felt it.`;
}

export function priorContactText(priorContacts: readonly string[] | undefined): string {
  if (!priorContacts || priorContacts.length === 0) return 'You have never heard it before.';
  const newest = priorContacts.slice(-6);
  return joinLines(['Before this, it came to you:', ...newest.map((t) => `- "${t.trim()}"`)]);
}

export function verificationText(v: ReplyPayload['verification'] | undefined): string {
  if (!v) return '';
  return v.status === 'true'
    ? `Earlier it told you ${v.fact}; it was true.`
    : `It told you ${v.fact}; you have not checked.`;
}

export function replyBlock(hint: string, p: Partial<ReplyPayload>): string {
  return fill(REPLY_TEMPLATE, {
    creatorMessage: p.creatorMessage,
    groupText: groupText(p.otherNames),
    priorContactText: priorContactText(p.priorContacts),
    verificationText: verificationText(p.verification),
    factsLine: p.facts ? `${factsText(p.facts)}\n` : '',
    SCHEMA_HINT: hint,
  });
}
