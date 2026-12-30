// LOCKED FILE (Quiet Heavens round 4, written by Claude 2026-12-21; earlier versions: rounds 2 and 3). Copy it into the repo byte-for-byte.
// Proves scripts/eco/check-lines.mjs can pass and can fail (START_HERE §1 rule 2), and gates the real corpus.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';
import { loadTalk } from '../../packages/mind/src/eco/talk/data.js';
import { checkCorpus, checkRecords, checkRound3, derives, hygiene, loadCorpus, TIC_STARTS, TICS } from './check-lines.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CORPUS_DIR = path.join(ROOT, 'packages/mind/eco/corpus');

type Fragment = { id: string; kind: string; part: string; text: string };
type Corpus = { fragments: Map<string, Fragment>; grammar: Record<string, string[]>; problems: unknown[]; talk: Map<string, Fragment> };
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

/** What a correct round-4 engine does: one #rule# choice, slot fill, capitalised sentence starts, voice. It never cuts. */
function render(f: Fragment, r: () => number): string {
  const pick = <T,>(xs: T[]): T => xs[Math.floor(r() * xs.length)]!;
  let t = f.text.replace(/#([a-z0-9_]+)#/g, (all, n: string) => (corpus.grammar[n]?.length ? pick(corpus.grammar[n]!) : all));
  t = t.replace(/\{([a-z_]+(?::[A-Z_]+)?)\}/g, (_a, n: string) => slotValue(n));
  t = t.replace(/(^|[.!?]\s+)([a-z])/g, (_a, p: string, c: string) => p + c.toUpperCase());
  const first = t.split(/\s+/)[0]!;
  if (r() < 0.15 && t.split(/\s+/).length >= 4 && TIC_STARTS.has(first.toLowerCase()) && /^[^!?]*\./.test(t)) {
    const tic = pick(TICS);
    const lead = /^I('|$)/.test(first) ? t : `${t.charAt(0).toLowerCase()}${t.slice(1)}`;
    t = `${tic[0]!.toUpperCase()}${tic.slice(1)}, ${lead}`;
  }
  const mood = r();
  if (mood < 0.1) return t.endsWith('.') ? `${t.slice(0, -1)}…` : /[!?…]$/.test(t) ? t : `${t}…`;
  if (mood < 0.2 && t.endsWith('.')) return `${t.slice(0, -1)}!`;
  return t;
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

  test('every written line without a slot or rule derives from itself', () => {
    const plain = [...corpus.fragments.values()].filter((f) => !/[{#]/.test(f.text));
    expect(plain.length).toBeGreaterThan(3000);
    expect(plain.filter((f) => !derives(f.text, f, corpus.grammar, {})).map((f) => f.text)).toEqual([]);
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
    expect(violations.map((v) => v.rule)).toContain('P4 part is not its whole fragment');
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
    expect(rules).toContain('P2 text is not the whole parts joined by single spaces');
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
        'C9 not a hand-written fragment of rounds 3 to 6',
      ]));
      expect(rules.filter((r) => r.startsWith('C8'))).toHaveLength(1); // the gated copy (r2) passes
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('check-lines round 4: what v1.2.0 shipped fails', () => {
  type Part = { fragmentId: string; text: string; slots: Record<string, string> };
  const rulesFor = (records: unknown[]): string[] =>
    (checkRecords(records, corpus) as { violations: Violation[] }).violations.map((v) => v.rule);
  const startingWith = (start: string): Fragment => {
    const f = spoken.find((x) => x.text.startsWith(start));
    if (!f) throw new Error(`no fragment starts with "${start}"`);
    return f;
  };
  const say = (f: Fragment, text: string): { kind: string; text: string; parts: Part[] } =>
    ({ kind: f.kind, text, parts: [{ fragmentId: f.id, text, slots: slotsOf(f) }] });
  const CUT = 'P4 part is not its whole fragment';

  test('a line cut after its first clause, or clipped with "…", fails; the whole line passes', () => {
    const f = startingWith('Turn from the gods I can touch, after you');
    expect(rulesFor([say(f, f.text)])).toEqual([]);
    expect(rulesFor([say(f, 'Turn from the gods I can touch.')])).toContain(CUT);
    expect(rulesFor([say(f, `${f.text.split(' ').slice(0, 7).join(' ')}…`)])).toContain(CUT);
  });

  test('every way of shortening a line fails, for 300 real lines', () => {
    const r = rng(20261221);
    const passed: string[] = [];
    for (let i = 0; i < 300; i += 1) {
      const f = spoken[Math.floor(r() * spoken.length)]!;
      const words = render(f, () => 0.99).split(/\s+/);
      if (words.length < 5) continue;
      const keep = 3 + Math.floor(r() * (words.length - 4));
      const start = words.slice(0, keep).join(' ').replace(/[.,;:!?…]+$/, '');
      for (const text of [`${start}.`, `${start}…`, `${start}!`, words.slice(1).join(' ')]) {
        if (!rulesFor([say(f, text)]).includes(CUT)) passed.push(`${f.id}: ${text}`);
      }
    }
    expect(passed).toEqual([]);
  }, 120_000);

  test('a unit that drops one of its parts, or shows less than they say, fails', () => {
    const f = startingWith('Turn from the gods I can touch, after you');
    const whole = say(f, f.text);
    expect(rulesFor([{ ...whole, text: 'Turn from the gods I can touch' }])).toContain('P2 text is not the whole parts joined by single spaces');
  });

  test('a filler word may only open a plain statement', () => {
    const plain = spoken.find((f) => /^The [a-z ]+\.$/.test(f.text) && f.text.split(' ').length >= 4)!;
    const lead = `${plain.text.charAt(0).toLowerCase()}${plain.text.slice(1)}`;
    expect(rulesFor([say(plain, `Mind you, ${lead}`)])).toEqual([]);
    expect(rulesFor([say(plain, `Truly, ${lead}`)])).toContain(CUT); // not one of the seven filler words
    const order = spoken.find((f) => /^Keep [a-z ]+\.$/.test(f.text))!;
    expect(rulesFor([say(order, `Well, ${order.text.charAt(0).toLowerCase()}${order.text.slice(1)}`)])).toContain(CUT); // "Well, keep the fire."
  });

  test('lines heard again too soon fail (F1, F2); the same lines spread out pass', () => {
    const lines = spoken.filter((f) => f.kind === 'CONVERSE_SCENE' && !f.text.includes('{') && !f.text.includes('#')).slice(0, 300);
    expect(lines).toHaveLength(300);
    const at = (f: Fragment, tick: number, speakerId: number) => ({ ...say(f, f.text), tick, speakerId });
    // 600 lines: every line twice, 600 ticks (four days) apart, by two people. Nobody hears one twice within 3 days.
    const spread = lines.flatMap((f, i) => [at(f, i * 2, 1), at(f, i * 2 + 600, 2)]);
    expect(rulesFor(spread)).toEqual([]);
    // The same 600 lines, the second time one day later: F1. By the same person: F2.
    const F1 = 'F1 more than 1% of spoken lines were already said in the last 3 days';
    const F2 = 'F2 more than 1% of spoken lines were already said by the same person in the last 30 days';
    expect(rulesFor(lines.flatMap((f, i) => [at(f, i * 2, 1), at(f, i * 2 + 144, 2)]))).toEqual([F1]);
    expect(rulesFor(lines.flatMap((f, i) => [at(f, i * 2, 1), at(f, i * 2 + 600, 1)]))).toEqual([F2]);
    // Under 500 spoken lines there is too little to judge.
    expect(rulesFor(lines.slice(0, 200).flatMap((f, i) => [at(f, i, 1), at(f, i + 1, 1)]))).toEqual([]);
  });
});

describe('check-lines round 7: what is said to the voice stands in eco/talk/lines', () => {
  const talk = [...corpus.talk.values()];
  const rulesFor = (f: Fragment, id: string, text: string): string[] =>
    (checkRecords([{ kind: 'REPLY', text, parts: [{ fragmentId: id, text, slots: {} }] }], corpus) as { violations: Violation[] })
      .violations.map((v) => v.rule);

  test('it knows the same lines under the same ids as the engine', () => {
    const engine = loadTalk();
    const ids = [...engine.cells.keys()].flatMap((cell) => engine.lines(cell).map((l) => l.id));
    expect(ids.length).toBeGreaterThan(5000);
    expect(new Set(talk.map((f) => f.id))).toEqual(new Set(ids));
  });

  test('a whole line passes, a line cut short and a line nobody wrote fail', () => {
    const plain = talk.filter((f) => !f.text.includes('{') && f.text.split(' ').length >= 6 && hygiene(f.text).length === 0);
    expect(plain.length).toBeGreaterThan(1000);
    for (const f of plain.slice(0, 200)) {
      expect(rulesFor(f, f.id, f.text), f.text).toEqual([]);
      expect(rulesFor(f, f.id, `${f.text.split(' ').slice(0, 4).join(' ').replace(/[.,!?]+$/, '')}.`), f.text).toContain('P4 part is not its whole fragment');
      expect(rulesFor(f, `${f.id}x`, f.text)).toContain('P3 unknown fragmentId');
    }
  });
});

describe('check-lines: the shipped corpus', () => {
  test('passes every corpus rule (v1.0.0 failed with 408 glued REPLY openers; v1.1.0 with C6–C9)', () => {
    const violations = checkCorpus(corpus) as Array<Violation & { id?: string; text?: string }>;
    expect(violations.slice(0, 10)).toEqual([]);
  });
});
