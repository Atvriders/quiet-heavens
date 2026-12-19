// LOCKED FILE (Quiet Heavens round 3, written by Claude 2026-12-19). Copy it into the repo byte-for-byte.
// The r3-*.yaml corpus files were written by hand by Claude. They are copied as they are and never edited, reworded,
// extended or regenerated. This test pins each file's SHA-256 (locked-corpus.json).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DIR = path.join(ROOT, 'packages/mind/eco/corpus');
const MANIFEST = JSON.parse(readFileSync(new URL('./locked-corpus.json', import.meta.url), 'utf8')) as Record<string, string>;
const sha256 = (file: string): string => createHash('sha256').update(readFileSync(path.join(DIR, file))).digest('hex');

describe('hand-written r3 corpus (round 3, locked)', () => {
  test('every r3 file is present, and no other r3 file exists', () => {
    const present = readdirSync(DIR).filter((f) => /^r3-.*\.yaml$/.test(f)).sort();
    expect(present).toEqual(Object.keys(MANIFEST).sort());
  });

  test('every r3 file is byte-for-byte as Claude wrote it', () => {
    const changed = Object.entries(MANIFEST).filter(([file, hash]) => sha256(file) !== hash).map(([file]) => file);
    expect(changed).toEqual([]);
  });
});
