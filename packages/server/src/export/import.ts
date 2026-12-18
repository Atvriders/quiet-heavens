import { gunzipSync } from 'node:zlib';
import { DEFAULT_WORLD_CONFIG, type WorldConfig } from '@qh/contracts';
import { Sim } from '@qh/sim';
import type { Db } from '../db/db.js';
import { newWorldId } from '../world/ids.js';
import { TABLE_SPECS, WORLD_FILE_FORMAT, WORLD_FILE_VERSION, type WorldFilePayload } from './export.js';

export class WorldFileError extends Error {
  readonly code = 'bad_world_file';
  constructor(message: string) {
    super(message);
    this.name = 'WorldFileError';
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export interface DecodedWorldFile {
  file: WorldFilePayload;
  config: WorldConfig;
  snapshotBytes: Uint8Array | null;
  snapshotTick: number | null;
  snapshotSchema: number;
  snapshotCreatedAt: string | null;
}

/**
 * P7.5: validates a `.qhworld.json.gz` completely before anything touches the
 * database. Any malformed gzip, JSON, header, table or snapshot is a
 * WorldFileError (`bad_world_file`).
 */
export function decodeWorldFile(bytes: Uint8Array): DecodedWorldFile {
  let raw: Buffer;
  try {
    raw = gunzipSync(bytes, { maxOutputLength: 256 * 1024 * 1024 });
  } catch {
    throw new WorldFileError('The file is not valid gzip.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new WorldFileError('The file is not valid JSON.');
  }
  if (!isRecord(parsed)) throw new WorldFileError('The world file is not an object.');
  if (parsed.format !== WORLD_FILE_FORMAT) throw new WorldFileError('Not a Quiet Heavens world file.');
  if (parsed.version !== WORLD_FILE_VERSION) {
    throw new WorldFileError(`Unsupported world file version ${String(parsed.version)}.`);
  }
  const world = parsed.world;
  if (
    !isRecord(world) ||
    typeof world.name !== 'string' ||
    typeof world.seed !== 'number' ||
    typeof world.config_json !== 'string'
  ) {
    throw new WorldFileError('The world file has no world header.');
  }
  let configRaw: unknown;
  try {
    configRaw = JSON.parse(world.config_json);
  } catch {
    throw new WorldFileError('The world config is not valid JSON.');
  }
  if (!isRecord(configRaw)) throw new WorldFileError('The world config is not an object.');
  const cfg = configRaw as Partial<WorldConfig>;
  const config: WorldConfig = {
    ...DEFAULT_WORLD_CONFIG,
    ...cfg,
    seed: typeof cfg.seed === 'number' ? cfg.seed : world.seed,
    name: typeof cfg.name === 'string' ? cfg.name : world.name,
    vows: { ...DEFAULT_WORLD_CONFIG.vows, ...(cfg.vows ?? {}) },
    murmur: { ...DEFAULT_WORLD_CONFIG.murmur, ...(cfg.murmur ?? {}) },
    sigil: cfg.sigil ?? DEFAULT_WORLD_CONFIG.sigil,
  };
  for (const spec of TABLE_SPECS) {
    const rows = parsed[spec.key];
    if (!Array.isArray(rows)) throw new WorldFileError(`The world file is missing ${spec.key}.`);
    for (const row of rows) {
      if (!isRecord(row)) throw new WorldFileError(`The world file has an invalid ${spec.key} row.`);
    }
  }
  let snapshotBytes: Uint8Array | null = null;
  let snapshotTick: number | null = null;
  let snapshotSchema = 1;
  let snapshotCreatedAt: string | null = null;
  if (parsed.snapshot !== null && parsed.snapshot !== undefined) {
    const snap = parsed.snapshot;
    if (!isRecord(snap) || typeof snap.data !== 'string' || typeof snap.tick !== 'number') {
      throw new WorldFileError('The snapshot is malformed.');
    }
    snapshotBytes = new Uint8Array(Buffer.from(snap.data, 'base64'));
    if (snapshotBytes.length === 0) throw new WorldFileError('The snapshot is empty.');
    snapshotSchema = typeof snap.schema === 'number' ? snap.schema : 1;
    snapshotTick = snap.tick;
    snapshotCreatedAt = typeof snap.created_at === 'string' ? snap.created_at : null;
    try {
      const sim = Sim.restore(snapshotBytes);
      const st = sim.state;
      if (!st || !Array.isArray(st.humans) || !Array.isArray(st.people) || !st.map) {
        throw new Error('state');
      }
    } catch {
      throw new WorldFileError('The snapshot could not be restored.');
    }
  }
  return {
    file: parsed as unknown as WorldFilePayload,
    config,
    snapshotBytes,
    snapshotTick,
    snapshotSchema,
    snapshotCreatedAt,
  };
}

function insertRows(
  db: Db,
  table: string,
  columns: readonly string[],
  worldId: string,
  rows: Array<Record<string, unknown>>,
): void {
  const sql = `INSERT INTO ${table} (world_id, ${columns.join(', ')}) VALUES (?, ${columns.map(() => '?').join(', ')})`;
  const stmt = db.prepare(sql);
  for (const row of rows) stmt.run(worldId, ...columns.map((c) => row[c] ?? null));
}

export interface ImportedWorld {
  id: string;
  createdAt: string;
  config: WorldConfig;
  sim: Sim;
}

/**
 * P7.5: inserts a world file as a brand-new world id inside one transaction —
 * any bad row rolls the whole import back (no partial rows). The snapshot bytes
 * are kept verbatim so the restored state hashes the same as the original.
 */
export function insertWorldFile(db: Db, bytes: Uint8Array, nowIso: string): ImportedWorld {
  const decoded = decodeWorldFile(bytes);
  const { file } = decoded;
  const id = newWorldId();
  const world = file.world;
  const sim = decoded.snapshotBytes
    ? Sim.restore(decoded.snapshotBytes)
    : Sim.create({ worldId: id, config: decoded.config });
  try {
    db.tx(() => {
      db.prepare(
        'INSERT INTO worlds (id, name, seed, config_json, created_at, tick, speed, snapshot_tick, deleted) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 0)',
      ).run(
        id,
        world.name,
        world.seed,
        world.config_json,
        nowIso,
        typeof world.tick === 'number' ? world.tick : (decoded.snapshotTick ?? 0),
        decoded.snapshotTick,
      );
      if (decoded.snapshotBytes) {
        db.prepare('INSERT INTO snapshots (world_id, tick, schema, data, created_at) VALUES (?, ?, ?, ?, ?)').run(
          id,
          decoded.snapshotTick ?? 0,
          decoded.snapshotSchema,
          Buffer.from(decoded.snapshotBytes),
          decoded.snapshotCreatedAt ?? nowIso,
        );
      }
      for (const spec of TABLE_SPECS) {
        insertRows(db, spec.table, spec.columns, id, file[spec.key as keyof WorldFilePayload] as Array<Record<string, unknown>>);
      }
    });
  } catch (err) {
    if (err instanceof WorldFileError) throw err;
    throw new WorldFileError('The world file has invalid rows.');
  }
  return { id, createdAt: nowIso, config: decoded.config, sim };
}
