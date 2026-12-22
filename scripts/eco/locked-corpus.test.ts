// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21; first version: round 3). Copy it into the repo byte-for-byte.
// The r3-*.yaml and r4-*.yaml corpus files, the example messages the reader learns from, the reader itself and the locked
// tests were written by hand by Claude. They are copied as they are and never edited, reworded, extended or regenerated.
// This test pins each file's SHA-256 (locked-corpus.json, paths from the repo root).
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const MANIFEST = JSON.parse(readFileSync(new URL('./locked-corpus.json', import.meta.url), 'utf8')) as Record<string, string>;
const FILES = Object.keys(MANIFEST);
const sha256 = (file: string): string => createHash('sha256').update(readFileSync(path.join(ROOT, file))).digest('hex');

describe('files written by Claude (rounds 3 and 4, locked)', () => {
  test('every locked file is present', () => {
    expect(FILES.length).toBeGreaterThan(25);
    expect(FILES.filter((f) => !existsSync(path.join(ROOT, f)))).toEqual([]);
  });

  test('every locked file is byte-for-byte as Claude wrote it', () => {
    expect(FILES.filter((f) => existsSync(path.join(ROOT, f)) && sha256(f) !== MANIFEST[f])).toEqual([]);
  });

  test('no other r3 or r4 corpus file, example bank or word list exists', () => {
    for (const dir of ['packages/mind/eco/corpus', 'packages/mind/eco/nlu']) {
      const present = readdirSync(path.join(ROOT, dir)).filter((f) => dir.endsWith('nlu') || /^r[34]-/.test(f)).map((f) => `${dir}/${f}`);
      expect(present.sort()).toEqual(FILES.filter((f) => f.startsWith(`${dir}/`)).sort());
    }
  });
});
