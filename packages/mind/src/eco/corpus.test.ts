import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { corpusDir, loadCorpus } from './corpus.js';
import type { EcoCorpus } from './types.js';

const REWRITTEN = new Set([
  'CONVERSE_SCENE/opener', 'CONVERSE_SCENE/beat', 'CONVERSE_SCENE/response', 'CONVERSE_SCENE/closer',
  'CONVERSE_TURN/line', 'REPLY/core', 'REPLY/opener', 'REPLY/followup', 'REPLY/echo', 'REPLY/situation',
  'PLAN/prayer', 'MURMUR_PLAN/whisper', 'MURMUR_CHAT/line',
  // r5: the glued lines of round 1 are gone from the inner life, too
  'PLAN/thought', 'REFLECT/insight', 'REFLECT/conception', 'REFLECT/doubt', 'REACT/memory', 'REACT/line', 'REACT/thought', 'CONVERSE_SCENE/memory',
]);

interface RawFragment {
  id: string;
  kind: string;
  part: string;
  added?: string;
}

describe('P11.2 hand-written corpus replaces the generated one', () => {
  it('every fragment of the rewritten kinds is hand-written (added r3, r4 or r5)', () => {
    const corpus = loadCorpus();
    const rewritten = corpus.fragments.filter((f) => REWRITTEN.has(`${f.kind}/${f.part}`));
    expect(rewritten.length).toBeGreaterThan(3000);
    expect(rewritten.filter((f) => !/^r[345]$/.test(f.added ?? '')).slice(0, 5)).toEqual([]);
    expect(rewritten.filter((f) => !/^r[345]\./.test(f.id)).slice(0, 5)).toEqual([]);
    // The part kinds the contract removed are gone.
    expect(corpus.fragments.filter((f) => f.kind === 'REPLY' && ['ground', 'thought', 'memory', 'insight'].includes(f.part))).toEqual([]);
    // CONVERSE_SCENE memory and PLAN thought survive (C-ECO-R3 §1).
    expect(corpus.fragments.filter((f) => f.kind === 'CONVERSE_SCENE' && f.part === 'memory').length).toBeGreaterThan(0);
    expect(corpus.fragments.filter((f) => f.kind === 'PLAN' && f.part === 'thought').length).toBeGreaterThan(0);
  });

  it('the loader picks up every r3 file, and a deleted file is simply absent', async () => {
    const dir = corpusDir();
    const r3Files = readdirSync(dir).filter((f) => /^r3-.*\.yaml$/.test(f)).sort();
    expect(r3Files).toHaveLength(15);
    const corpus = loadCorpus();
    const ids = new Set(corpus.fragments.map((f) => f.id));
    for (const file of r3Files) {
      const list = parse(readFileSync(path.join(dir, file), 'utf8')) as RawFragment[];
      expect(list.length, file).toBeGreaterThan(0);
      for (const fragment of list) expect(ids.has(fragment.id), `${file}: ${fragment.id}`).toBe(true);
    }
    // A real loader function can load an arbitrary directory.
    const mod = (await import('./corpus.js')) as unknown as { loadCorpusFrom?: (dir: string) => EcoCorpus };
    expect(typeof mod.loadCorpusFrom).toBe('function');
    const tmp = mkdtempSync(path.join(tmpdir(), 'qh-corpus-loader-'));
    try {
      copyFileSync(path.join(dir, 'grammar.yaml'), path.join(tmp, 'grammar.yaml'));
      writeFileSync(path.join(tmp, 'b-one.yaml'), '- { id: t.one, kind: PLAN, part: thought, text: "One line here." }\n');
      writeFileSync(path.join(tmp, 'b-two.yaml'), '- { id: t.two, kind: PLAN, part: thought, text: "Two line here." }\n');
      const both = mod.loadCorpusFrom!(tmp);
      expect(both.fragments.map((f) => f.id).sort()).toEqual(['t.one', 't.two']);
      rmSync(path.join(tmp, 'b-two.yaml'));
      const one = mod.loadCorpusFrom!(tmp);
      expect(one.fragments.map((f) => f.id)).toEqual(['t.one']);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
