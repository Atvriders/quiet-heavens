import { clipText } from '@qh/contracts';
import type { MemoryItem, MemoryKind } from '@qh/contracts';
import { rank, type MemoryInput, type MemoryStore } from '@qh/mind';
import type { Db } from '../db/db.js';

interface MemoryRow {
  id: number;
  human_id: number;
  tick: number;
  kind: string;
  text: string;
  importance: number;
  people_json: string;
  tags_json: string;
  core: number;
}

function toItem(row: MemoryRow): MemoryItem {
  return {
    id: row.id,
    humanId: row.human_id,
    tick: row.tick,
    kind: row.kind as MemoryKind,
    text: row.text,
    importance: row.importance,
    people: JSON.parse(row.people_json) as number[],
    tags: JSON.parse(row.tags_json) as string[],
    core: row.core === 1,
  };
}

/** The C-MEMORY store over the `memories` table (one instance per world). */
export class SqliteMemoryStore implements MemoryStore {
  constructor(
    private db: Db,
    private worldId: string,
  ) {}

  /** C-MEMORY cap: 300 non-core memories per person. */
  static readonly NON_CORE_CAP = 300;
  static readonly COMPRESS_BATCH = 50;

  add(item: MemoryInput): number {
    const id = this.insert(item);
    if (!item.core && this.countNonCore(item.humanId) > SqliteMemoryStore.NON_CORE_CAP) {
      this.compress(item.humanId, item.tick);
    }
    return id;
  }

  private insert(item: MemoryInput): number {
    const next = this.db
      .prepare('SELECT COALESCE(MAX(id), 0) + 1 AS next FROM memories WHERE world_id = ?')
      .get(this.worldId) as { next: number };
    const id = next.next;
    this.db
      .prepare(
        `INSERT INTO memories (world_id, id, human_id, tick, kind, text, importance, people_json, tags_json, core)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        this.worldId,
        id,
        item.humanId,
        item.tick,
        item.kind,
        clipText(item.text, 280),
        Math.max(1, Math.min(10, Math.round(item.importance))),
        JSON.stringify(item.people ?? []),
        JSON.stringify(item.tags ?? []),
        item.core ? 1 : 0,
      );
    return id;
  }

  /**
   * C-MEMORY overflow: the 50 oldest non-core memories with importance <= 4
   * become one summary memory. Bounded per person, so the table cannot grow
   * without limit across a long game.
   */
  private compress(humanId: number, tick: number): void {
    while (this.countNonCore(humanId) > SqliteMemoryStore.NON_CORE_CAP) {
      const candidates = this.compressCandidates(humanId, SqliteMemoryStore.COMPRESS_BATCH);
      if (candidates.length === 0) break;
      const ids = candidates.map((c) => c.id);
      const topics = [...new Set(candidates.map((c) => c.kind))].join(', ');
      const some = candidates.map((c) => clipText(c.text, 32)).join('; ');
      const text = clipText(`Summary of ${candidates.length} old memories (${topics}): ${some}`, 280);
      this.db.tx(() => {
        const del = this.db.prepare('DELETE FROM memories WHERE world_id = ? AND id = ?');
        for (const id of ids) del.run(this.worldId, id);
        this.insert({
          humanId,
          tick: Math.max(tick, ...candidates.map((c) => c.tick)),
          kind: 'summary',
          text,
          importance: 5,
          people: [],
          tags: ['summary'],
          core: false,
        });
      });
    }
  }

  all(humanId: number): MemoryItem[] {
    const rows = this.db
      .prepare('SELECT * FROM memories WHERE world_id = ? AND human_id = ? ORDER BY tick, id')
      .all(this.worldId, humanId) as unknown as MemoryRow[];
    return rows.map(toItem);
  }

  recent(humanId: number, n: number): MemoryItem[] {
    const rows = this.db
      .prepare('SELECT * FROM memories WHERE world_id = ? AND human_id = ? ORDER BY tick DESC, id DESC LIMIT ?')
      .all(this.worldId, humanId, n) as unknown as MemoryRow[];
    return rows.map(toItem);
  }

  core(humanId: number): MemoryItem[] {
    const rows = this.db
      .prepare('SELECT * FROM memories WHERE world_id = ? AND human_id = ? AND core = 1')
      .all(this.worldId, humanId) as unknown as MemoryRow[];
    const own = rows.map(toItem);
    const byNewest = (a: MemoryItem, b: MemoryItem) => b.tick - a.tick || b.id - a.id;
    const isRevelation = (i: MemoryItem) => i.kind === 'revelation' || i.tags.includes('revelation');
    const revelations = own.filter((i) => isRevelation(i)).sort(byNewest).slice(0, 20);
    const others = own.filter((i) => !isRevelation(i)).sort(byNewest).slice(0, 8);
    return [...revelations, ...others];
  }

  search(humanId: number, query: string, k: number): MemoryItem[] {
    return rank(this.all(humanId), query, k);
  }

  countNonCore(humanId: number): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS n FROM memories WHERE world_id = ? AND human_id = ? AND core = 0')
      .get(this.worldId, humanId) as { n: number };
    return row.n;
  }

  compressCandidates(humanId: number, n = 50): MemoryItem[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM memories WHERE world_id = ? AND human_id = ? AND core = 0 AND importance <= 4
         ORDER BY tick, id LIMIT ?`,
      )
      .all(this.worldId, humanId, n) as unknown as MemoryRow[];
    return rows.map(toItem);
  }

  replaceWithSummary(humanId: number, ids: number[], summary: MemoryItem): void {
    this.db.tx(() => {
      const del = this.db.prepare('DELETE FROM memories WHERE world_id = ? AND id = ?');
      for (const id of ids) del.run(this.worldId, id);
      this.add({
        humanId,
        tick: summary.tick,
        kind: summary.kind,
        text: summary.text,
        importance: summary.importance,
        people: summary.people,
        tags: summary.tags,
        core: false,
      });
    });
  }
}
