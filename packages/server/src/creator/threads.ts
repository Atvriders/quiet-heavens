import { MESSAGE_MAX, type MessageView, type ThreadView } from '@qh/contracts';
import { canReach, murmurPressure, requestMurmurChat, whisperHistoryFor } from '@qh/sim';
import type { Db } from '../db/db.js';
import { insertCreatorMessage } from '../world/durability.js';
import type { WorldRunner } from '../world/registry.js';

interface ThreadRow {
  id: number;
  kind: string;
  participants_json: string;
  created_tick: number;
}

interface MessageRow {
  id: number;
  thread_id: number;
  tick: number;
  author: string;
  kind: string;
  text: string;
  native: string | null;
  fact_id: number | null;
  status: string;
}

export class ThreadError extends Error {
  constructor(
    readonly code: 'not_found' | 'not_reachable' | 'invalid_input',
    message: string,
  ) {
    super(message);
    this.name = 'ThreadError';
  }
}

const AUTHOR_RE = /^human:(\d+)$/;

/**
 * C-API threads: one row per conversation, messages appended in the same
 * transaction as the Ledger row for the Creator act (C-DB).
 */
export class ThreadService {
  constructor(
    private readonly db: Db,
    private readonly runnerFor: (worldId: string) => WorldRunner | undefined,
  ) {}

  private runner(worldId: string): WorldRunner {
    const runner = this.runnerFor(worldId) ?? undefined;
    if (!runner) throw new ThreadError('not_found', 'No such world.');
    return runner;
  }

  private nextId(table: 'threads' | 'messages', worldId: string): number {
    const row = this.db
      .prepare(`SELECT COALESCE(MAX(id), 0) + 1 AS id FROM ${table} WHERE world_id = ?`)
      .get(worldId) as { id: number } | undefined;
    return row?.id ?? 1;
  }

  list(worldId: string): ThreadView[] {
    const rows = this.db
      .prepare('SELECT * FROM threads WHERE world_id = ? ORDER BY id DESC')
      .all(worldId) as unknown as ThreadRow[];
    return rows.map((r) => this.view(worldId, r));
  }

  private view(worldId: string, row: ThreadRow): ThreadView {
    const participants = (JSON.parse(row.participants_json) as number[]).map((id) => {
      const h = this.runner(worldId).sim.state.humans.find((x) => x.id === id);
      return { id, name: h?.name ?? 'someone', alive: Boolean(h?.alive) };
    });
    const last = this.db
      .prepare('SELECT MAX(tick) AS tick FROM messages WHERE world_id = ? AND thread_id = ?')
      .get(worldId, row.id) as { tick: number | null } | undefined;
    const pending = this.db
      .prepare(
        "SELECT COUNT(*) AS n FROM messages WHERE world_id = ? AND thread_id = ? AND status = 'pending'",
      )
      .get(worldId, row.id) as { n: number } | undefined;
    const reply = this.db
      .prepare("SELECT id, tick, author, text FROM messages WHERE world_id = ? AND thread_id = ? AND author <> 'creator' ORDER BY id DESC LIMIT 1")
      .get(worldId, row.id) as Pick<MessageRow, 'id' | 'tick' | 'author' | 'text'> | undefined;
    return {
      id: row.id,
      kind: row.kind === 'murmur' ? 'murmur' : 'humans',
      conversation: row.kind === 'murmur' ? 'murmur' : participants.length > 1 ? 'group' : 'private',
      participants,
      lastMessageTick: last?.tick ?? null,
      pending: pending?.n ?? 0,
      lastReply: reply ? { id: reply.id, tick: reply.tick, humanId: Number(AUTHOR_RE.exec(reply.author)?.[1]) || null, text: reply.text } : null,
    };
  }

  /** r7 C-TALK-PAGE: the newest message between the player and this one person. */
  lastWith(worldId: string, humanId: number): { id: number; tick: number; mine: boolean; text: string } | null {
    const row = this.db
      .prepare(
        "SELECT m.id, m.tick, m.author, m.text FROM messages m JOIN threads t ON t.world_id = m.world_id AND t.id = m.thread_id WHERE m.world_id = ? AND t.kind = 'humans' AND t.participants_json = ? ORDER BY m.id DESC LIMIT 1",
      )
      .get(worldId, JSON.stringify([humanId])) as Pick<MessageRow, 'id' | 'tick' | 'author' | 'text'> | undefined;
    return row ? { id: row.id, tick: row.tick, mine: row.author === 'creator', text: row.text } : null;
  }

  /** Whole-number ids, no duplicates, at least one. */
  private checkIds(ids: unknown): number[] {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new ThreadError('invalid_input', 'humanIds must be a non-empty array.');
    }
    const out: number[] = [];
    for (const raw of ids) {
      const id = Number(raw);
      if (!Number.isInteger(id) || id <= 0) {
        throw new ThreadError('invalid_input', 'humanIds must be whole numbers.');
      }
      if (!out.includes(id)) out.push(id);
    }
    return out;
  }

  create(worldId: string, input: { humanIds?: unknown; murmur?: unknown }): ThreadView {
    const runner = this.runner(worldId);
    if (input.murmur === true) {
      const id = this.nextId('threads', worldId);
      this.db
        .prepare(
          'INSERT INTO threads (world_id, id, kind, participants_json, created_tick) VALUES (?, ?, ?, ?, ?)',
        )
        .run(worldId, id, 'murmur', '[]', runner.sim.tick);
      return this.view(worldId, {
        id,
        kind: 'murmur',
        participants_json: '[]',
        created_tick: runner.sim.tick,
      });
    }
    const ids = this.checkIds(input.humanIds);
    for (const id of ids) {
      const verdict = canReach(runner.sim.state, id);
      if (verdict === 'unknown') {
        throw new ThreadError('not_reachable', `No human ${id}.`);
      }
      if (verdict !== 'ok') {
        throw new ThreadError('not_reachable', `Human ${id} cannot hear you (${verdict}).`);
      }
    }
    // One open thread per set of people: reuse instead of multiplying rows.
    const wanted = [...ids].sort((a, b) => a - b).join(',');
    const existing = (
      this.db
        .prepare("SELECT * FROM threads WHERE world_id = ? AND kind = 'humans' ORDER BY id DESC")
        .all(worldId) as unknown as ThreadRow[]
    ).find(
      (r) =>
        (JSON.parse(r.participants_json) as number[])
          .slice()
          .sort((a, b) => a - b)
          .join(',') === wanted,
    );
    if (existing) {
      this.answerPrayers(worldId, ids);
      return this.view(worldId, existing);
    }
    const id = this.nextId('threads', worldId);
    this.db
      .prepare(
        'INSERT INTO threads (world_id, id, kind, participants_json, created_tick) VALUES (?, ?, ?, ?, ?)',
      )
      .run(worldId, id, 'humans', JSON.stringify(ids), runner.sim.tick);
    this.answerPrayers(worldId, ids);
    return this.view(worldId, {
      id,
      kind: 'humans',
      participants_json: JSON.stringify(ids),
      created_tick: runner.sim.tick,
    });
  }

  /** Opening a conversation with someone answers the prayers they left open. */
  private answerPrayers(worldId: string, humanIds: readonly number[]): void {
    if (humanIds.length === 0) return;
    const runner = this.runner(worldId);
    const rows = this.db
      .prepare("SELECT id FROM prayers WHERE world_id = ? AND status = 'open'")
      .all(worldId) as unknown as Array<{ id: number }>;
    const open = this.db.prepare("UPDATE prayers SET status = 'answered' WHERE world_id = ? AND id = ?");
    for (const row of rows) {
      const owner = runner.sim.state.prayers.find((p) => p.id === row.id);
      if (!owner || !humanIds.includes(owner.humanId)) continue;
      open.run(worldId, row.id);
      runner.sim.resolvePrayer(row.id, 'answered');
    }
  }

  messages(worldId: string, threadId: number, before: number | null, limit: number): MessageView[] {
    this.runner(worldId);
    const rows = (
      before !== null && Number.isFinite(before)
        ? this.db
            .prepare(
              'SELECT * FROM messages WHERE world_id = ? AND thread_id = ? AND id < ? ORDER BY id DESC LIMIT ?',
            )
            .all(worldId, threadId, before, limit)
        : this.db
            .prepare('SELECT * FROM messages WHERE world_id = ? AND thread_id = ? ORDER BY id DESC LIMIT ?')
            .all(worldId, threadId, limit)
    ) as unknown as MessageRow[];
    return rows.reverse().map((r) => this.messageView(worldId, r));
  }

  messageView(worldId: string, row: MessageRow): MessageView {
    const m = AUTHOR_RE.exec(row.author);
    const human = m ? this.runner(worldId).sim.state.humans.find((h) => h.id === Number(m[1])) : undefined;
    return {
      id: row.id,
      threadId: row.thread_id,
      tick: row.tick,
      author:
        row.author === 'creator'
          ? { kind: 'creator' }
          : row.author === 'murmur'
            ? { kind: 'murmur' }
            : { kind: 'human', humanId: Number(m?.[1] ?? 0), name: human?.name ?? 'someone' },
      kind: row.kind as MessageView['kind'],
      text: row.text,
      native: row.native,
      status: row.status as MessageView['status'],
      factId: row.fact_id,
    };
  }

  /** Post a Creator message: the row and its Ledger entry land together. */
  post(
    worldId: string,
    threadId: number,
    body: { text?: unknown; kind?: unknown; factId?: unknown },
  ): MessageView {
    const runner = this.runner(worldId);
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    if (!text) throw new ThreadError('invalid_input', 'A message needs text.');
    if (text.length > MESSAGE_MAX) throw new ThreadError('invalid_input', `A message can have at most ${MESSAGE_MAX} characters.`);
    const kind = body.kind === 'commandment' ? 'commandment' : 'speech';
    const factId =
      typeof body.factId === 'number' && Number.isInteger(body.factId) ? body.factId : null;
    const thread = this.db
      .prepare('SELECT * FROM threads WHERE world_id = ? AND id = ?')
      .get(worldId, threadId) as ThreadRow | undefined;
    if (!thread) throw new ThreadError('not_found', 'No such thread.');
    const participants = JSON.parse(thread.participants_json) as number[];
    if (participants.length > 0) {
      for (const id of participants) {
        if (canReach(runner.sim.state, id) !== 'ok') {
          throw new ThreadError('not_reachable', `Human ${id} cannot hear you any more.`);
        }
      }
    }
    // The message row and its Ledger row are committed before the HTTP 200
    // (P7.6 / S16), so a crash right after the 200 can replay the delivery.
    const id = insertCreatorMessage(this.db, {
      worldId,
      threadId,
      tick: runner.sim.tick,
      participants,
      text,
      kind,
      factId,
    });
    runner.deliverCreatorMessage({
      threadId,
      messageId: id,
      toIds: participants,
      text,
      kind,
      factId,
    });
    if (thread.kind === 'murmur') {
      // P6.4: the Murmur answers in its own thread (priority 0 MURMUR_CHAT).
      const history = this.messages(worldId, threadId, null, 100)
        .slice(-10)
        .map((m) =>
          m.author.kind === 'creator'
            ? `Maker: ${m.text}`
            : m.author.kind === 'murmur'
              ? `Murmur: ${m.text}`
              : `${m.author.name}: ${m.text}`,
        )
        .join('\n');
      const state = runner.sim.state;
      requestMurmurChat(state, {
        threadId,
        messageId: id,
        creatorMessage: text,
        chatHistory: history || 'Nothing yet.',
        murmurSummary: `${whisperHistoryFor(state)}\nPressure: ${Math.round(murmurPressure(state))}`,
      });
    }
    const row = this.db
      .prepare('SELECT * FROM messages WHERE world_id = ? AND id = ?')
      .get(worldId, id) as unknown as MessageRow;
    return this.messageView(worldId, row);
  }
}
