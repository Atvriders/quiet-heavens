import type { z } from 'zod';
import { toProviderJsonSchema } from '../jsonSchema.js';

/**
 * A compact JSON example of the required fields, generated from the zod schema
 * (03-prompts.md: "SCHEMA_HINT ... generated from the zod schema at build
 * time"). Placeholders are illustrative only; the schema itself is enforced by
 * zod after the parse.
 */
export function schemaHint(schema: z.ZodType): string {
  const example = exampleOf(toProviderJsonSchema(schema));
  return JSON.stringify(example);
}

const ALIAS: Record<string, string> = {
  thought: 'one short sentence',
  says: 'spoken words',
  name: 'a name',
  text: 'text',
  gloss: 'what it means',
  speaker: 'a name',
  target: 'a name or a thing',
  to: 'a name',
  by: 'a name',
  description: 'an idea in a few words',
  reason: 'why',
  why: 'why',
  action: 'ACTION_KIND',
  when: 'any',
  prayer: 'a prayer or null',
  prayerTo: 'a name or null',
  concept: 'CONCEPT',
  title: 'a title',
};

const NUM_ALIAS: Record<string, number> = {
  importance: 5,
  perDays: 7,
  min: 2,
};

function exampleOf(node: unknown): unknown {
  if (Array.isArray(node)) return node.length ? exampleOf(node[0]) : null;
  if (node === null || typeof node !== 'object') return null;
  const obj = node as Record<string, unknown>;
  const type = obj.type;

  // nullable unions: pick the non-null branch
  for (const key of ['anyOf', 'oneOf'] as const) {
    const branches = obj[key];
    if (Array.isArray(branches)) {
      const real = branches.find((b) => (b as Record<string, unknown>)?.type !== 'null');
      return real === undefined ? null : exampleOf(real);
    }
  }
  if (Array.isArray(type)) {
    return type.includes('null') && type.length === 1 ? null : exampleOf({ ...obj, type: type[0] });
  }
  if (Array.isArray(obj.enum)) return obj.enum[0];
  if (obj.const !== undefined) return obj.const;

  switch (type) {
    case 'object': {
      const props = (obj.properties ?? {}) as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [key, sub] of Object.entries(props)) {
        const value = exampleOf(sub);
        out[key] =
          typeof value === 'string' && ALIAS[key] !== undefined
            ? ALIAS[key]
            : typeof value === 'number' && NUM_ALIAS[key] !== undefined
              ? NUM_ALIAS[key]
              : value;
      }
      return out;
    }
    case 'array':
      return obj.items === undefined ? [] : [exampleOf(obj.items)];
    case 'integer':
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'string':
      return 'text';
    default:
      return null;
  }
}
