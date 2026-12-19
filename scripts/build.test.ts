import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = path.join(ROOT, 'packages', 'mind', 'eco', 'corpus');
const DIST = path.join(ROOT, 'packages', 'mind', 'dist', 'eco', 'corpus');

describe('P11.2 the mind build copies the corpus cleanly', () => {
  it('no stale corpus file survives a rebuild', () => {
    mkdirSync(DIST, { recursive: true });
    const stale = path.join(DIST, 'stale-stale.yaml');
    writeFileSync(stale, '- { id: stale.one, kind: PLAN, part: thought, text: "Old line here." }\n');
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'copy-corpus.mjs')], { cwd: ROOT });
    expect(existsSync(stale)).toBe(false);
    const expected = readdirSync(SRC).filter((f) => f.endsWith('.yaml')).sort();
    const got = readdirSync(DIST).filter((f) => f.endsWith('.yaml')).sort();
    expect(got).toEqual(expected);
    expect(existsSync(path.join(DIST, 'r3-01-openers-pairs.yaml'))).toBe(true);
    rmSync(DIST, { recursive: true, force: true });
  });
});
