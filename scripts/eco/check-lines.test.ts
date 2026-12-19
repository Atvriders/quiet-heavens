// LOCKED FILE (Quiet Heavens round 3, written by Claude 2026-12-19; round 2 version 2026-12-18). Copy it into the repo byte-for-byte.
// Proves scripts/eco/check-lines.mjs can pass and can fail (START_HERE §1 rule 2), and gates the real corpus.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { checkCorpus, checkRecords, checkRound3, derives, hygiene, loadCorpus, TICS } from './check-lines.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CORPUS_DIR = path.join(ROOT, 'packages/mind/eco/corpus');

type Fragment = { id: string; kind: string; part: string; text: string };
type Corpus = { fragments: Map<string, Fragment>; grammar: Record<string, string[]>; problems: unknown[] };
type Violation = { rule: string };

const corpus = loadCorpus(CORPUS_DIR) as Corpus;

/** A small seeded PRNG so the emulation is repeatable. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SLOTS: Record<string, string> = {
  name: 'Ash', other: 'Dune', partner: 'Lin', child: 'Kai', place: 'the river bend', landmark: 'the White Stone',
  deity: 'the River Mother', voice_name: 'the Voice', creator_noun: 'river', need: 'food', weather: 'rain',
  season: 'spring', event: 'the flood', discovery: 'fire', story_excerpt: 'the first fire', entities: 'the river',
  ground: 'Dune',
};

/** The value the emulated engine uses for a slot; recorded in the dump exactly like the real engine must. */
const slotValue = (n: string): string => SLOTS[n] ?? (n.startsWith('native:') ? 'veka' : 'stone');
const slotsOf = (f: Fragment): Record<string, string> =>
  Object.fromEntries([...f.text.matchAll(/\{([a-z_]+(?::[A-Z_]+)?)\}/g)].map((m) => [m[1]!, slotValue(m[1]!)]));

const NAMES = new Set(['Ash', 'Dune', 'Lin', 'Kai', 'Sky-that-speaks']);
/** What a correct round-2 engine does: one #rule# choice, slot fill, capitalised sentence starts, voice, clip. */
function render(f: Fragment, r: () => number): string {
  const pick = <T,>(xs: T[]): T => xs[Math.floor(r() * xs.length)]!;
  let t = f.text.replace(/#([a-z0-9_]+)#/g, (all, n: string) => (corpus.grammar[n]?.length ? pick(corpus.grammar[n]!) : all));
  t = t.replace(/\{([a-z_]+(?::[A-Z_]+)?)\}/g, (_a, n: string) => slotValue(n));
  t = t.replace(/(^|[.!?]\s+)([a-z])/g, (_a, p: string, c: string) => p + c.toUpperCase());
  if (r() < 0.3 && t.length > 48 && t.includes(', ')) {
    const first = t.slice(0, t.indexOf(', ')).trim();
    if (first.split(' ').length >= 3) t = `${first}.`;
  }
  if (r() < 0.15 && t.split(' ').length > 3) {
    const [w0, ...rest] = t.split(' ');
    const bare = w0!.replace(/[^A-Za-z']/g, '');
    const isName = NAMES.has(bare) || bare === 'I';
    const lead = isName ? w0! : `${w0!.charAt(0).toLowerCase()}${w0!.slice(1)}`;
    const tic = pick(TICS);
    t = [`${tic[0]!.toUpperCase()}${tic.slice(1)},`, lead, ...rest].join(' ');
  }
  const mood = r();
  if (mood < 0.1) t = t.endsWith('.') ? `${t.slice(0, -1)}…` : /[!?…]$/.test(t) ? t : `${t}…`;
  else if (mood < 0.2 && t.endsWith('.')) t = `${t.slice(0, -1)}!`;
  const max = pick([20, 20, 12, 7]);
  const words = t.split(/\s+/);
  return words.length <= max ? t : `${words.slice(0, max).join(' ').replace(/[.,;:!?…]+$/, '')}…`;
}

const spoken = [...corpus.fragments.values()].filter(
  (f) => ['CONVERSE_SCENE', 'CONVERSE_TURN', 'REPLY', 'PLAN', 'MURMUR_PLAN', 'MURMUR_CHAT'].includes(f.kind)
    && !/[.!?][,;]/.test(f.text),
);

describe('check-lines: it passes real corpus lines', () => {
  test('600 renderings of real fragments all derive from their fragment', () => {
    const r = rng(20261218);
    const records = Array.from({ length: 600 }, () => {
      const f = spoken[Math.floor(r() * spoken.length)]!;
      const text = render(f, r);
      return { kind: f.kind, text, parts: [{ fragmentId: f.id, text, slots: slotsOf(f) }] };
    });
    const { violations } = checkRecords(records, corpus) as { violations: Array<Violation & { part?: string; fragment?: string }> };
    const provenance = violations.filter((v) => v.rule.startsWith('P'));
    expect(provenance.slice(0, 5)).toEqual([]);
  }, 120_000);

  test('a two-fragment reply joined by one space passes', () => {
    const replies = spoken.filter((f) => f.kind === 'REPLY');
    const r = rng(7);
    const a = render(replies[0]!, r);
    const b = render(replies[1]!, r);
    const { violations } = checkRecords([{ kind: 'REPLY', text: `${a} ${b}`, parts: [
      { fragmentId: replies[0]!.id, text: a, slots: slotsOf(replies[0]!) }, { fragmentId: replies[1]!.id, text: b, slots: slotsOf(replies[1]!) },
    ] }], corpus) as { violations: Violation[] };
    expect(violations.filter((v) => v.rule.startsWith('P'))).toEqual([]);
  });
});

describe('check-lines: it fails what v1.0.0 shipped', () => {
  // Displayed by v1.0.0 (scripts/eco/quality.mjs, seed 1): word chains from packages/mind/src/eco/variety.ts.
  const WORD_CHAINS = [
    'Dune: tough bead along golden hammer before merry shuttle behind grass.',
    'I seek smooth bead above brave gorge beneath noble horn; Dune.',
    'Ash: great mat over firm thumb grass above clumsy sage.',
    'Ash: truly keen lake into gaunt boot for wary sprout the slender grass.',
    'Dune: soft field of little berry onto guarded row.',
    'lone necklace beneath raw flask; Dune; smile sound.',
    'Cedar: silly fern upon true peak without moist silence grass of fierce dew.',
    'Cedar: wild load among happy pan through rude darkness grass before slim stream.',
    'Birch: tired shoot into whole summit.',
    'Birch: glad tear between noble evening after sandy raspberry toward grass in spring.',
  ];

  test('no v1.0.0 word-chain line derives from any conversation fragment', () => {
    const scene = [...corpus.fragments.values()].filter((f) => f.kind === 'CONVERSE_SCENE' || f.kind === 'CONVERSE_TURN');
    expect(scene.length).toBeGreaterThan(100);
    // The names in each line stand in for its {other}/{name} slots, as the engine recorded them.
    const slotsFor = (line: string): Record<string, string> => {
      const names = ['Dune', 'Ash', 'Cedar', 'Birch'].filter((n) => line.includes(n));
      return { ...SLOTS, other: names[0] ?? 'Dune', name: names[1] ?? names[0] ?? 'Ash' };
    };
    const produced = WORD_CHAINS.filter((line) => scene.some((f) => derives(line, f, corpus.grammar, slotsFor(line))));
    expect(produced).toEqual([]);
  }, 120_000);

  test('a word-chain line claimed by a real fragment is a P4 violation', () => {
    const f = [...corpus.fragments.values()].find((x) => x.kind === 'CONVERSE_SCENE')!;
    const { violations } = checkRecords([{ kind: 'CONVERSE_SCENE', text: WORD_CHAINS[0], parts: [{ fragmentId: f.id, text: WORD_CHAINS[0], slots: SLOTS }] }], corpus) as { violations: Violation[] };
    expect(violations.map((v) => v.rule)).toContain('P4 part does not come from its fragment');
  });

  test('the v1.0.0 reply defects fail hygiene', () => {
    expect(hygiene('There truly is a voice in the quiet., and I stand as I am.')).toContain('H1 clause glued after a sentence end');
    expect(hygiene('You again. If you made us You speak of maker and sky.')).toContain('H3 run-on: a new sentence starts mid-sentence');
    expect(hygiene('You again. Something is hidden You speak of the White Stone.')).toContain('H3 run-on: a new sentence starts mid-sentence');
    expect(hygiene('The day is good. the river is low.')).toContain('H2 sentence starts in lowercase');
    expect(hygiene('The rain is heavy over the the river bend.')).toContain('H6 doubled word ("the the")');
    expect(hygiene('Talked with Dune about spring. …!')).toContain('H7 stacked end punctuation (". …", "…!", ".!")');
    expect(hygiene('You steady me. I will breathe.')).toEqual([]);
  });

  test('a unit without provenance, or not equal to its joined parts, fails', () => {
    const f = spoken[0]!;
    const { violations } = checkRecords([
      { kind: 'REPLY', text: 'I hear you.' },
      { kind: 'REPLY', text: 'I hear you. I remember Ash.', parts: [{ fragmentId: f.id, text: 'I hear you.', slots: SLOTS }] },
      { kind: 'REPLY', text: 'You are here, Dune.', parts: [{ fragmentId: 'scene.converse_scene.opener.1', text: 'You are here, Dune.' }] },
    ], corpus) as { violations: Violation[] };
    const rules = violations.map((v) => v.rule);
    expect(rules).toContain('P1 no provenance (parts missing)');
    expect(rules).toContain('P2 text is not the parts joined by single spaces');
    if (corpus.fragments.get('scene.converse_scene.opener.1')?.text.includes('{')) expect(rules).toContain('P5 slot values not recorded');
  });

  test('corpus rules catch glued clauses, chained or nested rules and thin fragments', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'qh-check-lines-'));
    try {
      writeFileSync(path.join(dir, 'grammar.yaml'), 'adj:\n  - tough\n  - golden\nnoun:\n  - bead\n  - "#adj# hammer"\n');
      writeFileSync(path.join(dir, 'scene.yaml'), [
        '- { id: a, kind: CONVERSE_SCENE, part: beat, text: "{other}: #adj# #noun# along the grass." }',
        '- { id: b, kind: REPLY, part: opener, text: "You say you are the maker., and I stand as I am." }',
        '- { id: c, kind: CONVERSE_SCENE, part: beat, text: "{other}, {place}, then." }',
        '- { id: d, kind: CONVERSE_SCENE, part: beat, text: "The river is low today." }',
        '- { id: d, kind: CONVERSE_SCENE, part: beat, text: "The river is high today." }',
      ].join('\n'));
      const rules = (checkCorpus(loadCorpus(dir)) as Violation[]).map((v) => v.rule);
      expect(rules).toEqual(expect.arrayContaining([
        'C3 two #rule# in a row', 'C1 clause glued after a sentence end', 'C2 fewer than 2 written words',
        'C4 duplicate id', 'G1 nested rule',
      ]));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('check-lines round 3: what v1.1.0 shipped fails', () => {
  test('mid-sentence capitals fail (H8), names and proper nouns pass', () => {
    const h8 = 'H8 capital in mid-sentence ("Maybe, Keep…", "I recall The day…")';
    expect(hygiene('Maybe, Keep the fire alive tonight.')).toContain(h8);
    expect(hygiene('Birch, The spring will not wait, Birch.')).toContain(h8);
    expect(hygiene('I still recall The day passed quietly by the grass.')).toContain(h8);
    expect(hygiene('Well, Dune, come and sit.')).toEqual([]);
    expect(hygiene('We walked as far as The Violet Tree.')).toEqual([]);
  });

  test('reused sentences, stock endings, ungated claims and old generated lines fail (C6–C9)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'qh-check-lines-r3-'));
    try {
      writeFileSync(path.join(dir, 'grammar.yaml'), 'softener:\n  - I could be wrong.\n');
      const frag = (id: string, part: string, text: string, extra = '') =>
        `- { id: ${id}, kind: CONVERSE_SCENE, part: ${part}, when: { topic: food, stanceBand: cold }, text: "${text}", added: r3${extra} }`;
      writeFileSync(path.join(dir, 'scene.yaml'), [
        frag('a', 'beat', '{other}, the house is quiet since the burial. I am glad of that.'),
        frag('b', 'beat', 'The fish are small this year. I am glad of that.'),
        frag('c', 'beat', 'My knees ache in the cold. I am glad of that.'),
        frag('d', 'beat', 'One more ending for the pile, and then we can bear it.'),
        frag('e', 'beat', 'Another line that ends the same way, and we can bear it.'),
        frag('f', 'beat', 'A third line that ends the same way, and we can bear it.'),
        frag('g', 'beat', 'A fourth line that ends the same way, and we can bear it.'),
        frag('h', 'beat', 'A fifth line that ends the same way, and we can bear it.'),
        '- { id: old1, kind: CONVERSE_SCENE, part: closer, when: {}, text: "Until the evening, then." }',
        '- { id: r1, kind: REPLY, part: core, when: { intent: comfort, contact: first }, text: "My door is marked, yet your comfort reaches me.", added: r3 }',
        '- { id: r2, kind: REPLY, part: situation, when: { situation: marked }, text: "My door is marked, yet your comfort reaches me.", added: r3 }',
      ].join('\n'));
      const rules = (checkRound3(loadCorpus(dir) as Corpus) as Violation[]).map((v) => v.rule);
      expect(rules).toEqual(expect.arrayContaining([
        'C6 sentence in more than 2 fragments', 'C7 4-word ending in more than 4 fragments',
        'C8 reply claims a personal event without a situation condition',
        'C9 not a round-3 written fragment (old generated lines must be removed)',
      ]));
      expect(rules.filter((r) => r.startsWith('C8'))).toHaveLength(1); // the gated copy (r2) passes
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('check-lines: the shipped corpus', () => {
  test('passes every corpus rule (v1.0.0 failed with 408 glued REPLY openers; v1.1.0 with C6–C9)', () => {
    const violations = checkCorpus(corpus) as Array<Violation & { id?: string; text?: string }>;
    expect(violations.slice(0, 10)).toEqual([]);
  });
});
