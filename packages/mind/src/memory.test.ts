
import { InMemoryMemoryStore, rank, retrieve, bm25 } from './memory/store.js';
import { describe, expect, it } from 'vitest';

function seededStore() {
  const store = new InMemoryMemoryStore();
  const texts = [
    'We drank from the river Ner.',
    'Ner was high and the ford was closed.',
    'The ford by the river was cold.',
    'Ash gathered reeds in the marsh.',
    'A deer crossed the grass at dawn.',
    'The fire would not catch.',
    'Rain fell for three days.',
    'Berries ripened on the bush.',
    'The old woman told of the sky.',
    'We built the lean-to before dark.',
  ];
  for (let i = 0; i < 30; i++) {
    store.add({
      humanId: 1,
      tick: i * 144,
      kind: 'observation',
      text: `${texts[i % texts.length]} (${i})`,
      importance: 1 + (i % 9),
      people: [],
      tags: [],
    });
  }
  return store;
}

describe('P3.3 memory store', () => {
  it('ranks by the C-MEMORY score with a pinned order', () => {
    const store = seededStore();
    const items = store.all(1);
    // Pinned after inspecting the ranking: the Ner documents lead, newest first.
    const ranked = rank(items, 'river Ner', 5, 30 * 144);
    expect(ranked.map((r) => r.id)).toEqual([21, 11, 1, 23, 27]);
    for (const m of ranked.slice(0, 3)) expect(m.text.toLowerCase()).toContain('ner');
  });

  it('always includes core memories, newest first', () => {
    const store = new InMemoryMemoryStore();
    store.add({ humanId: 2, tick: 10, kind: 'revelation', text: 'The maker spoke.', importance: 10, core: true, tags: ['revelation'] });
    store.add({ humanId: 2, tick: 20, kind: 'thought', text: 'A bond.', importance: 8, core: true });
    for (let i = 0; i < 5; i++) store.add({ humanId: 2, tick: 30 + i, kind: 'observation', text: `ordinary ${i}`, importance: 2 });
    const got = retrieve(store, 2, 'ordinary', 'BACKGROUND');
    expect(got.some((m) => m.text === 'A bond.')).toBe(true);
    expect(got.some((m) => m.text === 'The maker spoke.')).toBe(true);
    expect(store.core(2).map((m) => m.text)).toEqual(['The maker spoke.', 'A bond.']);
  });

  it('caps revelations at 20 and other core memories at 8', () => {
    const store = new InMemoryMemoryStore();
    for (let i = 0; i < 25; i++) store.add({ humanId: 3, tick: i, kind: 'revelation', text: `rev ${i}`, importance: 10, core: true, tags: ['revelation'] });
    for (let i = 0; i < 12; i++) store.add({ humanId: 3, tick: 100 + i, kind: 'thought', text: `core ${i}`, importance: 8, core: true });
    const core = store.core(3);
    expect(core.filter((c) => c.text.startsWith('rev'))).toHaveLength(20);
    expect(core.filter((c) => c.text.startsWith('core'))).toHaveLength(8);
  });

  it('compresses the 50 oldest low-importance memories on overflow', () => {
    const store = new InMemoryMemoryStore();
    for (let i = 0; i < 300; i++) {
      store.add({ humanId: 4, tick: i, kind: 'observation', text: `memory ${i}`, importance: i % 6 === 0 ? 7 : 3 });
    }
    expect(store.countNonCore(4)).toBe(300);
    const candidates = store.compressCandidates(4, 50);
    expect(candidates).toHaveLength(50);
    for (const c of candidates) expect(c.importance).toBeLessThanOrEqual(4);
    // the summary replaces them: 300 - 50 + 1 = 251
    store.replaceWithSummary(4, candidates.map((c) => c.id), {
      id: 9999,
      humanId: 4,
      tick: 999,
      kind: 'summary',
      text: 'A summary of early days.',
      importance: 5,
      people: [],
      tags: ['summary'],
      core: false,
    });
    expect(store.countNonCore(4)).toBe(251);
    for (let i = 300; i < 400; i++) store.add({ humanId: 4, tick: i, kind: 'observation', text: `more ${i}`, importance: 3 });
    expect(store.countNonCore(4)).toBe(351);
  });

  it('BM25 is deterministic and ties break by id', () => {
    const docs = ['the river is high', 'the river is high', 'nothing here'];
    const a = bm25(docs, 'river');
    const b = bm25(docs, 'river');
    expect(a).toEqual(b);
    expect(a[0]).toBeCloseTo(a[1]!, 10);
    const store = new InMemoryMemoryStore();
    store.add({ humanId: 5, tick: 0, kind: 'observation', text: 'the river is high', importance: 5 });
    store.add({ humanId: 5, tick: 0, kind: 'observation', text: 'the river is high', importance: 5 });
    expect(store.search(5, 'river', 2).map((m) => m.id)).toEqual([1, 2]);
  });

  it('retrieval sizes follow the LOD', () => {
    const store = new InMemoryMemoryStore();
    for (let i = 0; i < 40; i++) store.add({ humanId: 6, tick: i, kind: 'observation', text: `river note ${i}`, importance: 3 });
    expect(retrieve(store, 6, 'river', 'FOCAL').length).toBe(12);
    expect(retrieve(store, 6, 'river', 'ACTIVE').length).toBe(6);
    expect(retrieve(store, 6, 'river', 'BACKGROUND').length).toBe(3);
  });
});
