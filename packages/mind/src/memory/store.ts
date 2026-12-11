import type { MemoryItem, MemoryKind } from '@qh/contracts';

export interface MemoryInput {
  humanId: number;
  tick: number;
  kind: MemoryKind;
  text: string;
  importance: number;
  people?: number[];
  tags?: string[];
  core?: boolean;
}

/** The store interface of C-MEMORY: SQLite in the server, in memory in tests. */
export interface MemoryStore {
  add(item: MemoryInput): number;
  recent(humanId: number, n: number): MemoryItem[];
  core(humanId: number): MemoryItem[];
  search(humanId: number, query: string, k: number): MemoryItem[];
  countNonCore(humanId: number): number;
  compressCandidates(humanId: number, n: number): MemoryItem[];
  all(humanId: number): MemoryItem[];
  replaceWithSummary(humanId: number, ids: number[], summary: MemoryItem): void;
}

export class InMemoryMemoryStore implements MemoryStore {
  private items: MemoryItem[] = [];
  private nextId = 1;

  add(item: MemoryInput): number {
    const id = this.nextId++;
    this.items.push({
      id,
      humanId: item.humanId,
      tick: item.tick,
      kind: item.kind,
      text: item.text,
      importance: Math.max(1, Math.min(10, Math.round(item.importance))),
      people: item.people ?? [],
      tags: item.tags ?? [],
      core: item.core ?? false,
    });
    return id;
  }

  private own(humanId: number): MemoryItem[] {
    return this.items.filter((i) => i.humanId === humanId);
  }

  all(humanId: number): MemoryItem[] {
    return this.own(humanId).sort((a, b) => a.tick - b.tick || a.id - b.id);
  }

  recent(humanId: number, n: number): MemoryItem[] {
    return this.own(humanId)
      .sort((a, b) => b.tick - a.tick || b.id - a.id)
      .slice(0, n);
  }

  /** C-MEMORY: every Creator revelation (newest 20) plus the newest 8 other core memories. */
  core(humanId: number): MemoryItem[] {
    const own = this.own(humanId);
    const revelations = own
      .filter((i) => i.core && (i.kind === 'revelation' || i.tags.includes('revelation')))
      .sort((a, b) => b.tick - a.tick || b.id - a.id)
      .slice(0, 20);
    const others = own
      .filter((i) => i.core && !(i.kind === 'revelation' || i.tags.includes('revelation')))
      .sort((a, b) => b.tick - a.tick || b.id - a.id)
      .slice(0, 8);
    return [...revelations, ...others];
  }

  search(humanId: number, query: string, k: number): MemoryItem[] {
    return rank(this.own(humanId), query, k);
  }

  countNonCore(humanId: number): number {
    return this.own(humanId).filter((i) => !i.core).length;
  }

  /** The 50 oldest non-core memories with importance ≤ 4. */
  compressCandidates(humanId: number, n = 50): MemoryItem[] {
    return this.own(humanId)
      .filter((i) => !i.core && i.importance <= 4)
      .sort((a, b) => a.tick - b.tick || a.id - b.id)
      .slice(0, n);
  }

  replaceWithSummary(humanId: number, ids: number[], summary: MemoryItem): void {
    const drop = new Set(ids);
    this.items = this.items.filter((i) => i.humanId !== humanId || !drop.has(i.id));
    this.items.push({ ...summary, humanId, core: false });
  }
}

/** BM25 over one person's memories, ties broken by id (deterministic). */
export function bm25(texts: string[], query: string): number[] {
  const qTokens = tokenize(query);
  const docs = texts.map(tokenize);
  const N = docs.length || 1;
  const avgLen = docs.reduce((s, d) => s + d.length, 0) / N || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const k1 = 1.5;
  const b = 0.75;
  return docs.map((d) => {
    const counts = new Map<string, number>();
    for (const t of d) counts.set(t, (counts.get(t) ?? 0) + 1);
    let score = 0;
    for (const q of qTokens) {
      const f = counts.get(q) ?? 0;
      if (f === 0) continue;
      const n = df.get(q) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avgLen)));
    }
    return score;
  });
}

export function tokenize(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .filter((t) => t.length > 1);
}

/**
 * C-MEMORY ranking: recency (0.5^(ageDays/7)) + importance/10 + 1.5·relevance,
 * relevance normalised to 1 over the candidates. Ties break on the newer tick.
 */
export function rank(items: MemoryItem[], query: string, k: number, nowTick?: number): MemoryItem[] {
  if (items.length === 0) return [];
  const now = nowTick ?? Math.max(...items.map((i) => i.tick));
  const raw = bm25(
    items.map((i) => i.text),
    query,
  );
  const max = Math.max(1e-9, ...raw);
  const scored = items.map((item, idx) => {
    const ageDays = Math.max(0, now - item.tick) / 144;
    const recency = Math.pow(0.5, ageDays / 7);
    const relevance = raw[idx]! / max;
    return { item, score: recency + item.importance / 10 + 1.5 * relevance };
  });
  scored.sort((a, b) => b.score - a.score || b.item.tick - a.item.tick || a.item.id - b.item.id);
  return scored.slice(0, k).map((s) => s.item);
}

export const K_BY_LOD: Record<'FOCAL' | 'ACTIVE' | 'BACKGROUND', number> = { FOCAL: 12, ACTIVE: 6, BACKGROUND: 3 };

/** Everything a prompt gets: k by tier plus the core memories (no duplicates). */
export function retrieve(store: MemoryStore, humanId: number, query: string, lod: 'FOCAL' | 'ACTIVE' | 'BACKGROUND'): MemoryItem[] {
  const k = K_BY_LOD[lod] ?? 3;
  const chosen = store.search(humanId, query, k);
  const core = store.core(humanId);
  const seen = new Set(chosen.map((i) => i.id));
  return [...chosen, ...core.filter((i) => !seen.has(i.id))];
}
