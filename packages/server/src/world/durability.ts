import { clipText, calendarAt, DAYS_PER_YEAR, TICKS_PER_DAY, TICKS_PER_YEAR, type MindRequest } from '@qh/contracts';
import { murmurPressure, requestMurmurChat, whisperHistoryFor } from '@qh/sim';
import type { CreatorMessageInput } from '@qh/sim';
import type { Db } from '../db/db.js';
import type { WorldRunner } from './registry.js';

/**
 * P7.6 / S16 restart safety.
 *
 * A Creator message is inserted with its Ledger row and committed before its
 * HTTP 200 is sent (insertCreatorMessage); the reply may be requested later.
 * After a restore, every Creator message whose reply had not landed at or
 * before the snapshot tick is delivered again: its reply is reused from
 * mind_log when it is already there, otherwise it is requested again.
 * C-RESTART: everything else written about the time after the snapshot is
 * removed first, because that time now happens again, differently.
 */

export interface CreatorMessageInsert {
  worldId: string;
  threadId: number;
  tick: number;
  participants: number[];
  text: string;
  kind: 'speech' | 'commandment';
  factId: number | null;
}

/** Commits the creator message row and its Ledger row together; returns the message id. */
export function insertCreatorMessage(db: Db, input: CreatorMessageInsert): number {
  const id = (
    db.prepare('SELECT COALESCE(MAX(id), 0) + 1 AS id FROM messages WHERE world_id = ?').get(input.worldId) as {
      id: number;
    }
  ).id;
  db.tx(() => {
    db.prepare(
      'INSERT INTO messages (world_id, id, thread_id, tick, author, kind, text, native, fact_id, status, delivered_tick) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL)',
    ).run(
      input.worldId,
      id,
      input.threadId,
      input.tick,
      'creator',
      input.kind,
      input.text.slice(0, 2000),
      input.factId,
      'pending',
    );
    const seq = (
      db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS seq FROM ledger WHERE world_id = ?').get(input.worldId) as {
        seq: number;
      }
    ).seq;
    db.prepare('INSERT INTO ledger (world_id, seq, tick, kind, summary, details_json) VALUES (?, ?, ?, ?, ?, ?)').run(
      input.worldId,
      seq,
      input.tick,
      input.kind === 'commandment' ? 'covenant.commandment' : 'creator.message',
      clipText(input.text, 120),
      JSON.stringify({
        threadId: input.threadId,
        messageId: id,
        toIds: input.participants,
        factId: input.factId,
      }),
    );
  });
  return id;
}

interface CreatorMessageRow {
  id: number;
  thread_id: number;
  tick: number;
  kind: string;
  text: string;
  fact_id: number | null;
}

interface ThreadRow {
  id: number;
  kind: string;
  participants_json: string;
}

/** Creator messages whose reply did not land at or before the snapshot tick. */
export function undeliveredCreatorMessages(db: Db, worldId: string, snapshotTick: number): CreatorMessageRow[] {
  return db
    .prepare(
      "SELECT id, thread_id, tick, kind, text, fact_id FROM messages WHERE world_id = ? AND author = 'creator' AND (delivered_tick IS NULL OR delivered_tick > ?) ORDER BY id",
    )
    .all(worldId, snapshotTick) as unknown as CreatorMessageRow[];
}

function murmurHistory(db: Db, runner: WorldRunner, threadId: number, upToId: number): string {
  const rows = db
    .prepare(
      'SELECT id, author, text FROM messages WHERE world_id = ? AND thread_id = ? AND id <= ? ORDER BY id DESC LIMIT 10',
    )
    .all(runner.id, threadId, upToId) as Array<{ id: number; author: string; text: string }>;
  return rows
    .reverse()
    .map((m) => {
      if (m.author === 'creator') return `Maker: ${m.text}`;
      if (m.author === 'murmur') return `Murmur: ${m.text}`;
      const id = Number(m.author.replace(/^human:/, ''));
      const h = runner.sim.state.humans.find((x) => x.id === id);
      return `${h?.name ?? 'Someone'}: ${m.text}`;
    })
    .join('\n');
}

/** A finished answer from the lost time, reused for the message it belongs to instead of calling a provider again. */
interface LostAnswer {
  kind: string;
  output_json: string;
  source: string;
  created_tick: number;
}

/**
 * C-RESTART: takes back what was written after the snapshot and returns the
 * logged answers, oldest first. Request numbers start again at the snapshot's,
 * so a logged row past it says nothing about the new request with its number.
 */
function takeBackLostTime(db: Db, runner: WorldRunner, snapshotTick: number): LostAnswer[] {
  const { id } = runner;
  const { mindSeq, config } = runner.sim.state;
  for (const [table, also] of [
    ['messages', "AND author <> 'creator'"],
    ['ledger', "AND kind NOT IN ('creator.message', 'covenant.commandment')"],
    ['events', ''],
    ['prayers', ''],
    // The people of a haven brought their memories along, with the dates of their old world.
    ...(config.kind === 'haven' ? [] : [['memories', '']]),
  ] as Array<[string, string]>) {
    db.prepare(`DELETE FROM ${table} WHERE world_id = ? AND tick > ? ${also}`).run(id, snapshotTick);
  }
  const number = "CAST(substr(request_id, instr(request_id, ':') + 1) AS INTEGER)";
  const lost = db
    .prepare(`SELECT kind, output_json, source, created_tick FROM mind_log WHERE world_id = ? AND ${number} > ? ORDER BY ${number}`)
    .all(id, mindSeq) as unknown as LostAnswer[];
  db.prepare(`DELETE FROM mind_log WHERE world_id = ? AND ${number} > ?`).run(id, mindSeq);
  return lost.filter((a) => a.output_json !== 'null');
}

/**
 * Re-delivers every undelivered Creator message after a restore and either
 * queues its logged reply or submits the new requests to the mind service.
 * Returns how many messages were replayed.
 */
export function replayUndeliveredCreatorMessages(db: Db, runner: WorldRunner, snapshotTick: number): number {
  const rows = undeliveredCreatorMessages(db, runner.id, snapshotTick);
  const lost = takeBackLostTime(db, runner, snapshotTick);
  for (const row of rows) {
    const thread = db
      .prepare('SELECT id, kind, participants_json FROM threads WHERE world_id = ? AND id = ?')
      .get(runner.id, row.thread_id) as ThreadRow | undefined;
    if (!thread) continue;
    const participants = JSON.parse(thread.participants_json) as number[];
    const kind: CreatorMessageInput['kind'] = row.kind === 'commandment' ? 'commandment' : 'speech';
    // The restored snapshot predates the reply: the message is pending again.
    db.prepare("UPDATE messages SET status = 'pending', delivered_tick = NULL WHERE world_id = ? AND id = ?").run(
      runner.id,
      row.id,
    );
    const input: CreatorMessageInput = {
      threadId: row.thread_id,
      messageId: row.id,
      toIds: participants,
      text: row.text,
      kind,
      factId: row.fact_id,
    };
    runner.deliverCreatorMessage(input);
    if (thread.kind === 'murmur') {
      const state = runner.sim.state;
      requestMurmurChat(state, {
        threadId: row.thread_id,
        messageId: row.id,
        creatorMessage: row.text,
        chatHistory: murmurHistory(db, runner, row.thread_id, row.id) || 'Nothing yet.',
        murmurSummary: `${whisperHistoryFor(state)}\nPressure: ${Math.round(murmurPressure(state))}`,
      });
    }
    const created = runner.sim.drainMindRequests();
    const resubmit: MindRequest[] = [];
    for (const req of created) {
      runner.trackRecoveredRequest(req);
      // Asked when the message was sent, or by an earlier restart from this same snapshot.
      const at = lost.findIndex((a) => a.kind === req.kind && (a.created_tick === row.tick || a.created_tick === snapshotTick));
      const [answer] = at < 0 ? [] : lost.splice(at, 1);
      if (answer) {
        db.prepare(
          'INSERT INTO mind_log (world_id, request_id, kind, output_json, source, created_tick, applied_tick) VALUES (?, ?, ?, ?, ?, ?, NULL)',
        ).run(runner.id, req.id, req.kind, answer.output_json, answer.source, req.createdTick);
        runner.recoverMindResult({
          requestId: req.id,
          worldId: runner.id,
          kind: req.kind,
          ok: true,
          source: answer.source === 'llm' ? 'llm' : 'template',
          output: JSON.parse(answer.output_json) as unknown,
          memoriesWritten: [],
        });
      } else resubmit.push(req);
    }
    if (resubmit.length > 0) runner.mind?.submit(runner.id, resubmit);
  }
  return rows.length;
}

/** C-DB retention windows. */
export const RETENTION = {
  humanStatsYears: 2,
  ephemeralEventYears: 5,
  mindLogDays: 60,
  prayerYears: 2,
} as const;

/**
 * C-DB retention: human stats kept 2 game years, ephemeral events (speech,
 * thought, weather.day, expired-request diagnostics) pruned after 5 game years,
 * mind_log pruned after 60 game days. Called once per game day.
 */
export function pruneRetention(
  db: Db,
  worldId: string,
  tick: number,
): { events: number; stats: number; mindLog: number; prayers: number } {
  const dayIndex = calendarAt(tick).dayIndex;
  const statsCutoff = dayIndex - RETENTION.humanStatsYears * DAYS_PER_YEAR;
  const eventCutoff = tick - RETENTION.ephemeralEventYears * TICKS_PER_YEAR;
  const mindCutoff = tick - RETENTION.mindLogDays * TICKS_PER_DAY;
  const events = db
    .prepare(
      "DELETE FROM events WHERE world_id = ? AND type IN ('speech', 'thought', 'weather.day', 'mind.expired') AND tick < ?",
    )
    .run(worldId, eventCutoff);
  const stats = db
    .prepare("DELETE FROM stats WHERE world_id = ? AND scope LIKE 'human:%' AND day_index < ?")
    .run(worldId, statsCutoff);
  const mindLog = db.prepare('DELETE FROM mind_log WHERE world_id = ? AND created_tick < ?').run(worldId, mindCutoff);
  const prayerCutoff = tick - RETENTION.prayerYears * TICKS_PER_YEAR;
  const prayers = db.prepare('DELETE FROM prayers WHERE world_id = ? AND tick < ?').run(worldId, prayerCutoff);
  return {
    events: Number(events.changes),
    stats: Number(stats.changes),
    mindLog: Number(mindLog.changes),
    prayers: Number(prayers.changes),
  };
}
