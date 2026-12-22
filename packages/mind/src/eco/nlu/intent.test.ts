// LOCKED FILE (Quiet Heavens round 4, written by Claude). Copy it into the repo byte for byte.
// C-NLU-R4: villagers understand messages nobody wrote a rule for.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { describe, expect, test } from 'vitest';
import { intentOf } from '../features.js';
import {
  INTENTS, UNSURE_BELOW, intentModel, loadIntentExamples, loadWordGroups, trainIntentModel, understandIntent, wordsOf,
  type IntentExample,
} from './intent.js';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const examples = loadIntentExamples();
const groups = loadWordGroups();
const fixture = (name: string) => YAML.parse(readFileSync(here(`../../../eco/fixtures/${name}`), 'utf8')) as IntentExample[];
const plain = (t: string) => wordsOf(t).words.join(' ');

describe('C-NLU-R4: the written examples', () => {
  test('every kind of message has at least 90 examples, and no example appears twice', () => {
    for (const intent of INTENTS) expect(examples.filter((e) => e.intent === intent).length, intent).toBeGreaterThanOrEqual(90);
    expect(new Set(examples.map((e) => e.text.toLowerCase())).size).toBe(examples.length);
  });

  test('no message that measures understanding is among the examples', () => {
    const known = new Set(examples.map((e) => plain(e.text)));
    const leaked = ['creator-messages.yaml', 'creator-messages-heldout.yaml'].flatMap(fixture).filter((m) => known.has(plain(m.text)));
    expect(leaked.map((m) => m.text)).toEqual([]);
  });
});

describe('C-NLU-R4: understanding messages it has not seen', () => {
  test('five-way cross-check over the examples: at least 78% right on the part held back', () => {
    let right = 0;
    for (let fold = 0; fold < 5; fold++) {
      const model = trainIntentModel(examples.filter((_, i) => i % 5 !== fold), groups);
      right += examples.filter((e, i) => i % 5 === fold && model.read(e.text).intent === e.intent).length;
    }
    expect(right / examples.length).toBeGreaterThanOrEqual(0.78);
  }, 60_000);

  test.each(['creator-messages.yaml', 'creator-messages-heldout.yaml'])('%s: at least 85%', (name) => {
    const set = fixture(name);
    const misses = set.map((m) => ({ ...m, got: understandIntent(m.text) })).filter((m) => m.got !== m.intent);
    expect(1 - misses.length / set.length, JSON.stringify(misses, null, 1)).toBeGreaterThanOrEqual(0.85);
  });

  test('says "unclear" when there is nothing to understand, and when it is unsure', () => {
    for (const text of ['', '   ', '???', '...', '!!', ':)', 'sdkfj wlekrj', 'mrp blon tivvet']) expect(understandIntent(text), text).toBe('unclear');
    const doubtful = examples.map((e) => intentModel().read(e.text)).filter((r) => r.confidence < UNSURE_BELOW);
    expect(doubtful.length).toBeLessThan(examples.length * 0.05);
  });

  test('quotation marks round a word are not part of it, and a message of nothing else is read at once', () => {
    expect(wordsOf(`'Hello,' he said. ''Don't go, 'tis late.''`).words).toEqual(['hello', 'he', 'said', 'do', 'not', 'go', 'tis', 'late']);
    understandIntent('wake up');
    const before = performance.now();
    expect(understandIntent("'".repeat(200_000))).toBe('unclear');
    expect(performance.now() - before).toBeLessThan(500);
  });

  test('reads spellings alike', () => {
    for (const [a, b] of [["don't be afraid", 'dont be afraid'], ["I'm sorry about the flood", 'im sorry about the flood'], ['do you trust me', 'do u trust me']] as const) {
      expect(understandIntent(a)).toBe(understandIntent(b));
    }
  });
});

describe('C-NLU-R4: one reader, everywhere', () => {
  test('intentOf is this reader, and the old pattern list is gone', () => {
    for (const e of examples.filter((_, i) => i % 40 === 0)) expect(intentOf(e.text), e.text).toBe(understandIntent(e.text));
    const source = readFileSync(here('../features.ts'), 'utf8');
    expect(source).not.toContain('RegExp[]');
    expect(source).not.toMatch(/intent rules/i);
  });

  test('the same files always give the same reader, quickly', () => {
    const started = Date.now();
    const again = trainIntentModel(examples, groups);
    expect(Date.now() - started).toBeLessThan(5_000);
    for (const m of fixture('creator-messages-heldout.yaml')) expect(again.read(m.text)).toEqual(intentModel().read(m.text));
  });

  test('the build ships the examples and the word groups', () => {
    const script = readFileSync(here('../../../../../scripts/copy-corpus.mjs'), 'utf8');
    expect(script).toMatch(/nlu/);
  });
});
