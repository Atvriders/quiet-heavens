import { z } from 'zod';

const STRIP = new Set([
  'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'minLength', 'maxLength',
  'minItems', 'maxItems', 'pattern', 'format', 'default', '$schema',
]);

/**
 * Provider JSON Schema (C-PROVIDERS): zod's JSON Schema with every range keyword
 * stripped, `additionalProperties: false` on every object and every key required.
 * The ranges are re-checked by zod after parsing.
 */
export function toProviderJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' }) as Record<string, unknown>;
  return walk(raw) as Record<string, unknown>;
}

function walk(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(walk);
  if (node === null || typeof node !== 'object') return node;
  const out: Record<string, unknown> = {};
  const obj = node as Record<string, unknown>;
  for (const [k, v] of Object.entries(obj)) {
    if (STRIP.has(k)) continue;
    out[k] = walk(v);
  }
  if (out.type === 'object') {
    out.additionalProperties = false;
    const props = (out.properties ?? {}) as Record<string, unknown>;
    out.required = Object.keys(props);
  }
  return out;
}
