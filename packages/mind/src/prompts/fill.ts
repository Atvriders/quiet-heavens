/**
 * Placeholder filling for the prompt templates (P-CONTEXT, P-PERSONA, kind
 * blocks). A missing value renders as `unknown`, never `undefined`, and no
 * `{placeholder}` token survives a render.
 */
export function fill(template: string, values: Record<string, unknown>): string {
  return template.replace(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g, (_all, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(values, key)) return 'unknown';
    const v = values[key];
    if (v === undefined || v === null) return 'unknown';
    if (typeof v === 'string') return v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    if (Array.isArray(v)) {
      const parts = v.filter((x) => x !== null && x !== undefined).map((x) => String(x));
      return parts.length ? parts.join(', ') : 'unknown';
    }
    return String(v);
  });
}

/** Joins non-empty parts with a newline; empty parts leave no blank lines. */
export function joinLines(parts: Array<string | null | undefined>): string {
  return parts
    .map((p) => (p ?? '').trimEnd())
    .filter((p) => p.length > 0)
    .join('\n');
}
