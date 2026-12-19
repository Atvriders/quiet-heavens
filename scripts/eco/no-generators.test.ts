// LOCKED FILE (Quiet Heavens round 3, written by Claude 2026-12-19). Copy it into the repo byte-for-byte.
// Eco text is written by hand, line by line. In v1.0.0 and v1.1.0 every corpus file was produced by scripts that glued
// phrases together (generate-*.mjs, author-*-r2.mjs, grow-*.mjs, …), and players read machine text. This test fails if
// any such script is back, or if any non-test source writes into the corpus folder.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const BANNED = /^(generate-|author-|grow-|finish-|fix-event-frames|make-corpus|build-corpus)/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (['node_modules', 'dist', '.git', '.tmp', 'e2e', 'test-results', 'evidence'].includes(name)) continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(mjs|cjs|js|ts|mts)$/.test(name) && !/\.(test|spec)\.[a-z]+$/.test(name)) out.push(p);
  }
  return out;
}

describe('Eco corpus is written by hand (round 3, locked)', () => {
  test('no corpus generator scripts exist', () => {
    const found = walk(path.join(ROOT, 'scripts')).map((p) => path.basename(p)).filter((n) => BANNED.test(n));
    expect(found).toEqual([]);
  });

  test('no source file writes into packages/mind/eco/corpus', () => {
    const writers = [...walk(path.join(ROOT, 'scripts')), ...walk(path.join(ROOT, 'packages'))].filter((p) => {
      const src = readFileSync(p, 'utf8');
      return /eco[/\\]corpus/.test(src) && /\b(writeFileSync|appendFileSync|writeFile|createWriteStream)\b/.test(src);
    });
    expect(writers.map((p) => path.relative(ROOT, p))).toEqual([]);
  });
});
