// LOCKED FILE (Quiet Heavens round 2, written by Claude 2026-12-18). Copy it into the repo byte-for-byte.
// C-ECO "Understanding" must hold on messages the builder did not write (see the fixture's header).
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { describe, expect, test } from 'vitest';
import { intentOf } from './features.js';

type Labelled = { text: string; intent: string };
const load = (name: string): Labelled[] =>
  YAML.parse(readFileSync(fileURLToPath(new URL(`../../eco/fixtures/${name}`, import.meta.url)), 'utf8')) as Labelled[];

function score(set: Labelled[]): { accuracy: number; misses: Array<Labelled & { got: string }> } {
  const misses = set.map((m) => ({ ...m, got: String(intentOf(m.text)) })).filter((m) => m.got !== m.intent);
  return { accuracy: (set.length - misses.length) / set.length, misses };
}

describe('C-ECO understanding on held-out messages (round 2, locked)', () => {
  test('the reviewer-written set scores >= 85%', () => {
    const set = load('creator-messages-heldout.yaml');
    expect(set).toHaveLength(34);
    const { accuracy, misses } = score(set);
    expect(accuracy, JSON.stringify(misses, null, 1)).toBeGreaterThanOrEqual(0.85);
  });

  test("the builder's own 60 still score >= 85%", () => {
    const set = load('creator-messages.yaml');
    expect(set.length).toBeGreaterThanOrEqual(60);
    const { accuracy, misses } = score(set);
    expect(accuracy, JSON.stringify(misses, null, 1)).toBeGreaterThanOrEqual(0.85);
  });

  test('no fixture text is copied into the source', () => {
    const dir = fileURLToPath(new URL('.', import.meta.url));
    const src = (readdirSync(dir, { recursive: true }) as string[])
      .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
      .map((f) => readFileSync(path.join(dir, f), 'utf8'))
      .join('\n')
      .toLowerCase();
    const copied = load('creator-messages-heldout.yaml').filter((m) => src.includes(m.text.toLowerCase().replace(/[.?!]$/, '')));
    expect(copied.map((m) => m.text)).toEqual([]);
  });
});
