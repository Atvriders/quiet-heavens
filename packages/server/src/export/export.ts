import { gzipSync } from 'node:zlib';
import type { Db } from '../db/db.js';

/** C-API: `.qhworld.json.gz` — a gzipped JSON world file. */
export const WORLD_FILE_FORMAT = 'qhworld';
export const WORLD_FILE_VERSION = 1;

/** The per-world tables a world file carries. Columns never include world_id. */
export const TABLE_SPECS = [
  { key: 'events', table: 'events', order: 'seq', columns: ['seq', 'tick', 'type', 'payload_json'] },
  {
    key: 'memories',
    table: 'memories',
    order: 'id',
    columns: ['id', 'human_id', 'tick', 'kind', 'text', 'importance', 'people_json', 'tags_json', 'core'],
  },
  { key: 'threads', table: 'threads', order: 'id', columns: ['id', 'kind', 'participants_json', 'created_tick'] },
  {
    key: 'messages',
    table: 'messages',
    order: 'id',
    columns: ['id', 'thread_id', 'tick', 'author', 'kind', 'text', 'native', 'fact_id', 'status', 'delivered_tick'],
  },
  { key: 'inputs', table: 'inputs', order: 'seq', columns: ['seq', 'tick', 'kind', 'payload_json'] },
  { key: 'prayers', table: 'prayers', order: 'id', columns: ['id', 'human_id', 'tick', 'text', 'status', 'context_json'] },
  {
    key: 'covenant_rules',
    table: 'covenant_rules',
    order: 'id',
    columns: ['id', 'message_id', 'rule_json', 'created_tick'],
  },
  { key: 'ledger', table: 'ledger', order: 'seq', columns: ['seq', 'tick', 'kind', 'summary', 'details_json'] },
  {
    key: 'chronicle',
    table: 'chronicle',
    order: 'id',
    columns: ['id', 'tick_from', 'tick_to', 'scope', 'people_id', 'text', 'source'],
  },
  {
    key: 'stats',
    table: 'stats',
    order: 'day_index, scope',
    columns: ['day_index', 'scope', 'faith', 'awareness', 'population', 'extra_json'],
  },
] as const;

export interface WorldFilePayload {
  format: typeof WORLD_FILE_FORMAT;
  version: number;
  exportedAt: string;
  world: {
    id: string;
    name: string;
    seed: number;
    config_json: string;
    created_at: string;
    tick: number;
    speed: number;
    snapshot_tick: number | null;
  };
  snapshot: { tick: number; schema: number; data: string; created_at: string } | null;
  events: Array<Record<string, unknown>>;
  memories: Array<Record<string, unknown>>;
  threads: Array<Record<string, unknown>>;
  messages: Array<Record<string, unknown>>;
  inputs: Array<Record<string, unknown>>;
  prayers: Array<Record<string, unknown>>;
  covenant_rules: Array<Record<string, unknown>>;
  ledger: Array<Record<string, unknown>>;
  chronicle: Array<Record<string, unknown>>;
  stats: Array<Record<string, unknown>>;
}

function tableRows(db: Db, table: string, order: string, worldId: string): Array<Record<string, unknown>> {
  const rows = db.prepare(`SELECT * FROM ${table} WHERE world_id = ? ORDER BY ${order}`).all(worldId) as Array<
    Record<string, unknown>
  >;
  return rows.map((row) => {
    const copy = { ...row };
    delete copy.world_id;
    return copy;
  });
}

/**
 * Everything a world needs to be restored elsewhere: the latest snapshot plus
 * its events, memories, threads, messages, inputs, prayers, covenant, ledger,
 * chronicle and stats. Never settings, secrets, sessions or the server key.
 */
export function buildWorldFile(db: Db, worldId: string): WorldFilePayload | null {
  const world = db
    .prepare(
      'SELECT id, name, seed, config_json, created_at, tick, speed, snapshot_tick FROM worlds WHERE id = ? AND deleted = 0',
    )
    .get(worldId) as WorldFilePayload['world'] | undefined;
  if (!world) return null;
  const snap = db
    .prepare('SELECT tick, schema, data, created_at FROM snapshots WHERE world_id = ? ORDER BY tick DESC LIMIT 1')
    .get(worldId) as { tick: number; schema: number; data: Uint8Array; created_at: string } | undefined;
  const payload: WorldFilePayload = {
    format: WORLD_FILE_FORMAT,
    version: WORLD_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    world,
    snapshot: snap
      ? {
          tick: snap.tick,
          schema: snap.schema,
          data: Buffer.from(snap.data).toString('base64'),
          created_at: snap.created_at,
        }
      : null,
    events: [],
    memories: [],
    threads: [],
    messages: [],
    inputs: [],
    prayers: [],
    covenant_rules: [],
    ledger: [],
    chronicle: [],
    stats: [],
  };
  const target = payload as unknown as Record<string, unknown>;
  for (const spec of TABLE_SPECS) target[spec.key] = tableRows(db, spec.table, spec.order, worldId);
  return payload;
}

export function encodeWorldFile(payload: WorldFilePayload): Buffer {
  return gzipSync(Buffer.from(JSON.stringify(payload)));
}

/** `attachment; filename="<name>.qhworld.json.gz"` safe form of a world name. */
export function exportFileName(worldName: string): string {
  const clean = worldName
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return `${clean || 'world'}.qhworld.json.gz`;
}
