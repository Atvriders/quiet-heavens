import type { z } from 'zod';
import type { SCHEMAS, SchemaName } from './schemas.js';

export type ValidationOutcome =
  | { ok: true; value: unknown }
  | { ok: false; error: 'refusal' | 'invalid' };

/** The first balanced JSON object in a string (models like to add prose). */
export function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export interface PostCheckContext {
  /** names of people present or known, places, resources */
  knownNames?: Set<string>;
  /** allowed option ids for DECIDE */
  optionIds?: string[];
  /** discoveries the speaker holds, for `taught` */
  knownBy?: (name: string) => string[];
}

/** The post-parse table of P-SCHEMAS. Never throws. */
export function postCheck(schemaName: SchemaName, value: unknown, ctx: PostCheckContext = {}): { ok: boolean; value: unknown } {
  try {
    const v = value as Record<string, unknown>;
    const known = ctx.knownNames;
    const knownName = (n: unknown) => typeof n === 'string' && (!known || known.size === 0 || known.has(n));

    if (schemaName === 'DECIDE' && ctx.optionIds && !ctx.optionIds.includes(String(v.choice))) {
      return { ok: false, value };
    }

    if (schemaName === 'CONVERSE_SCENE') {
      const lines = Array.isArray(v.lines) ? (v.lines as Array<Record<string, unknown>>) : [];
      const outcomes = Array.isArray(v.outcomes) ? (v.outcomes as Array<Record<string, unknown>>) : [];
      const keptLines = lines.filter((l) => knownName(l.speaker));
      const keptOutcomes = outcomes.filter((o) => knownName(o.name));
      if (keptLines.length < 2 || keptOutcomes.length < 1) return { ok: false, value };
      for (const o of keptOutcomes) {
        const changes = Array.isArray(o.relationshipChanges) ? (o.relationshipChanges as Array<Record<string, unknown>>) : [];
        o.relationshipChanges = changes.filter((c) => knownName(c.name));
      }
      v.lines = keptLines;
      v.outcomes = keptOutcomes;
    }

    if (schemaName === 'MURMUR_PLAN') {
      const whispers = Array.isArray(v.whispers) ? (v.whispers as Array<Record<string, unknown>>) : [];
      const kept = whispers.filter((w) => knownName(w.target) && String(w.text ?? '').trim().split(/\s+/).length <= 30);
      v.whispers = kept;
    }

    // Mention/stance consistency: no mention means no stance, logged not invalid.
    const tags = v.tags as Record<string, unknown> | undefined;
    if (tags && tags.mentionsCreator === false && typeof tags.stanceToCreator === 'number' && tags.stanceToCreator !== 0) {
      tags.stanceToCreator = 0;
    }
    return { ok: true, value };
  } catch {
    return { ok: false, value };
  }
}

export interface CompleteValidatedOptions {
  schema: z.ZodType;
  schemaName: SchemaName;
  ctx?: PostCheckContext;
  /** issues one repair completion; returns new text */
  repair: (bad: string) => Promise<string>;
}

/**
 * Validation (C-PROVIDERS): extract, parse, repair once, give up as `invalid`.
 * This function never throws: a bad model must never break the tick.
 */
export async function validateWithRepair(
  first: { text: string; refusal: boolean },
  opts: CompleteValidatedOptions,
): Promise<ValidationOutcome> {
  if (first.refusal) return { ok: false, error: 'refusal' };
  const attempt = (text: string): ValidationOutcome => {
    const parsed = extractJson(text);
    if (parsed === null) return { ok: false, error: 'invalid' };
    const result = opts.schema.safeParse(parsed);
    if (!result.success) return { ok: false, error: 'invalid' };
    const checked = postCheck(opts.schemaName, result.data, opts.ctx);
    if (!checked.ok) return { ok: false, error: 'invalid' };
    return { ok: true, value: checked.value };
  };
  const firstTry = attempt(first.text);
  if (firstTry.ok) return firstTry;
  let repaired: string;
  try {
    repaired = await opts.repair(first.text);
  } catch {
    return { ok: false, error: 'invalid' };
  }
  const secondTry = attempt(repaired);
  if (secondTry.ok) return secondTry;
  return { ok: false, error: 'invalid' };
}

export type { SCHEMAS };
