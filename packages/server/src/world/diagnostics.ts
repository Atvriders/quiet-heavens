import type { SnapshotDiagnosticsView } from '@qh/contracts';
import { Sim } from '@qh/sim';
import type { Db } from '../db/db.js';
import type { WorldRunner } from './registry.js';

export interface SnapshotRow {
  tick: number;
  schema: number;
  data: Uint8Array | Buffer;
  created_at: string;
}

export interface ValidatedSnapshot {
  sim: Sim;
  row: SnapshotRow;
  issues: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Structural checks for a restored world state; corruption is reported, never swallowed. */
export function validateSimState(state: unknown, _expectedWorldId: string, expectedTick?: number): string[] {
  const issues: string[] = [];
  if (!isRecord(state)) return ['snapshot state is not an object'];
  // Imported worlds keep the source state's worldId bytes for hash compatibility,
  // so only require that an id string exists.
  if (typeof state.worldId !== 'string' || state.worldId.length === 0) issues.push('snapshot has no worldId');
  if (typeof state.tick !== 'number' || !Number.isFinite(state.tick) || state.tick < 0) {
    issues.push('snapshot tick is not a finite non-negative number');
  } else if (expectedTick !== undefined && state.tick !== expectedTick) {
    issues.push(`snapshot tick ${state.tick} does not match stored tick ${expectedTick}`);
  }
  for (const key of ['humans', 'people', 'settlements', 'structures', 'households', 'deities', 'stories', 'artifacts']) {
    if (!Array.isArray(state[key])) issues.push(`snapshot ${key} is not an array`);
  }
  if (!isRecord(state.map)) issues.push('snapshot map is missing');
  if (!isRecord(state.counters)) issues.push('snapshot counters are missing');
  if (!Array.isArray(state.eventBuffer)) issues.push('snapshot eventBuffer is not an array');
  if (Array.isArray(state.humans)) {
    for (let i = 0; i < Math.min(state.humans.length, 1000); i++) {
      const h = state.humans[i];
      if (!isRecord(h) || typeof h.id !== 'number' || typeof h.alive !== 'boolean') {
        issues.push(`snapshot human at index ${i} is malformed`);
        break;
      }
    }
  }
  return issues;
}

/** Decode and validate one snapshot row. Throwing is contained here, not in the caller. */
export function validateSnapshotRow(worldId: string, row: SnapshotRow): { sim: Sim | null; issues: string[] } {
  try {
    const sim = Sim.restore(new Uint8Array(row.data));
    const issues = validateSimState(sim.state, worldId, row.tick);
    if (issues.length > 0) return { sim: null, issues };
    return { sim, issues: [] };
  } catch (err) {
    return { sim: null, issues: [err instanceof Error ? err.message : String(err)] };
  }
}

/**
 * The newest snapshot that actually restores. Corrupt newer rows are reported
 * in `issues` while an older valid snapshot keeps the world usable.
 */
export function latestValidSnapshot(db: Db, worldId: string, maxRows = 20): {
  valid: ValidatedSnapshot | null;
  issues: string[];
  rows: number;
} {
  const rows = db
    .prepare('SELECT tick, schema, data, created_at FROM snapshots WHERE world_id = ? ORDER BY tick DESC LIMIT ?')
    .all(worldId, maxRows) as unknown as SnapshotRow[];
  const issues: string[] = [];
  for (const row of rows) {
    const checked = validateSnapshotRow(worldId, row);
    if (checked.sim) return { valid: { sim: checked.sim, row, issues: [...issues] }, issues, rows: rows.length };
    issues.push(`snapshot tick ${row.tick}: ${checked.issues.join('; ')}`);
  }
  return { valid: null, issues, rows: rows.length };
}

/** Diagnostics for GET /api/worlds/:id/diagnostics and fault isolation. */
export function snapshotDiagnostics(db: Db, runner: WorldRunner): SnapshotDiagnosticsView {
  let snapshot: SnapshotRow | undefined;
  let snapshotCount = 0;
  let eventCount = 0;
  try {
    snapshot = db
      .prepare('SELECT tick, schema, data, created_at FROM snapshots WHERE world_id = ? ORDER BY tick DESC LIMIT 1')
      .get(runner.id) as SnapshotRow | undefined;
    snapshotCount = Number(
      (db.prepare('SELECT COUNT(*) AS n FROM snapshots WHERE world_id = ?').get(runner.id) as { n: number }).n,
    );
    eventCount = Number(
      (db.prepare('SELECT COUNT(*) AS n FROM events WHERE world_id = ?').get(runner.id) as { n: number }).n,
    );
  } catch (err) {
    return {
      worldId: runner.id,
      tick: runner.sim.state?.tick ?? 0,
      speed: runner.speed,
      eraRunning: runner.eraRunning,
      fault: runner.fault ? { ...runner.fault } : null,
      snapshotTick: null,
      snapshotSchema: null,
      snapshotBytes: null,
      snapshotCreatedAt: null,
      snapshotValid: false,
      snapshotIssues: [err instanceof Error ? err.message : String(err)],
      snapshots: snapshotCount,
      events: eventCount,
    };
  }
  let issues: string[] = [];
  let valid = false;
  if (snapshot) {
    const checked = validateSnapshotRow(runner.id, snapshot);
    issues = checked.issues;
    valid = checked.sim !== null;
  } else {
    issues = ['no snapshot exists for this world'];
  }
  return {
    worldId: runner.id,
    tick: typeof runner.sim?.state?.tick === 'number' ? runner.sim.state.tick : 0,
    speed: runner.speed,
    eraRunning: runner.eraRunning,
    fault: runner.fault ? { ...runner.fault } : null,
    snapshotTick: snapshot?.tick ?? null,
    snapshotSchema: snapshot?.schema ?? null,
    snapshotBytes: snapshot ? snapshot.data.length : null,
    snapshotCreatedAt: snapshot?.created_at ?? null,
    snapshotValid: valid,
    snapshotIssues: issues,
    snapshots: snapshotCount,
    events: eventCount,
  };
}
