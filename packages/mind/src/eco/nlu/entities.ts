import { words } from './normalize.js';

export interface EntityList {
  people?: string[];
  landmarks?: string[];
  concepts?: string[];
}

/**
 * C-ECO entities: the living people's names, landmarks and concept nouns the
 * message actually names, in the order they appear.
 */
export function entitiesIn(message: string, known: EntityList = {}): string[] {
  const w = new Set(words(message));
  const found: string[] = [];
  for (const name of known.people ?? []) {
    if (words(name).some((part) => part.length > 2 && w.has(part))) found.push(name);
  }
  for (const name of known.landmarks ?? []) {
    if (words(name).some((part) => part.length > 3 && w.has(part))) found.push(name);
  }
  for (const name of known.concepts ?? []) {
    if (w.has(name.toLowerCase())) found.push(name);
  }
  return [...new Set(found)].slice(0, 3);
}
