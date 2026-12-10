import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONCEPT_KEYWORDS, CONCEPTS, type Concept } from './culture.js';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));

describe('lexicon', () => {
  it('has exactly 118 core concepts, all unique', () => {
    expect(CONCEPTS.length).toBe(118);
    expect(new Set(CONCEPTS).size).toBe(118);
  });

  it('is identical to the concept list inside P-STABLE-HUMAN (docs/design/03-prompts.md)', () => {
    const text = readFileSync(`${repoRoot}docs/design/03-prompts.md`, 'utf8');
    const line = text.split('\n').find((l) => l.startsWith('Concept list (for "coin"):'));
    expect(line).toBeDefined();
    const list = line!.replace('Concept list (for "coin"):', '').trim().split(/\s+/);
    expect(list).toEqual([...CONCEPTS]);
  });

  it('every concept has 1..4 lowercase keywords', () => {
    for (const c of CONCEPTS) {
      const kw = CONCEPT_KEYWORDS[c];
      expect(kw, c).toBeDefined();
      expect(kw.length, c).toBeGreaterThanOrEqual(1);
      expect(kw.length, c).toBeLessThanOrEqual(4);
      for (const k of kw) expect(k, c).toBe(k.toLowerCase());
    }
  });

  it('no keyword maps to two concepts', () => {
    const seen = new Map<string, Concept>();
    for (const c of CONCEPTS) {
      for (const k of CONCEPT_KEYWORDS[c]) {
        expect(seen.has(k), `${k} in ${seen.get(k)} and ${c}`).toBe(false);
        seen.set(k, c);
      }
    }
  });
});
