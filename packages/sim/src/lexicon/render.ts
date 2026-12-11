import { CONCEPTS, CONCEPT_KEYWORDS, type Concept } from '@qh/contracts';

/** keyword → concept for single-token keywords (multiword ones never match a token). */
const KEYWORD_CONCEPT: ReadonlyMap<string, Concept> = new Map(
  CONCEPTS.flatMap((c) => CONCEPT_KEYWORDS[c].filter((k) => !k.includes('-')).map((k) => [k, c] as const)),
);

/**
 * C-LEXICON rendering: tokenize on non-letters, replace keyword tokens with the
 * concept's word, keep names, drop the rest. Nothing left → "(gestures)".
 */
export function renderNative(
  english: string,
  lexicon: Record<string, string>,
  names: readonly string[] = [],
): string {
  const tokens = english.match(/[A-Za-z][A-Za-z']*/g) ?? [];
  const nameSet = new Set(names.map((n) => n.toLowerCase()));
  const out: string[] = [];
  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (nameSet.has(lower)) {
      out.push(token);
      continue;
    }
    const concept = KEYWORD_CONCEPT.get(lower);
    if (concept && lexicon[concept]) out.push(lexicon[concept]!);
  }
  return out.length > 0 ? out.join(' ') : '(gestures)';
}
