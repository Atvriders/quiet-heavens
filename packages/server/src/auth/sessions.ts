import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '../db/db.js';

export const SESSION_COOKIE = 'qh_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export interface Session {
  id: string; // sha256(cookie value)
  createdAt: string;
  expiresAt: string;
}

export function createSession(db: Db, now: number = Date.now()): { cookieValue: string; session: Session } {
  const cookieValue = randomBytes(32).toString('base64url');
  const session: Session = {
    id: sha256Hex(cookieValue),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
  };
  db.prepare('INSERT INTO sessions (id, created_at, expires_at) VALUES (?, ?, ?)').run(
    session.id,
    session.createdAt,
    session.expiresAt,
  );
  return { cookieValue, session };
}

export function getSession(db: Db, cookieValue: string, now: number = Date.now()): Session | null {
  const row = db.prepare('SELECT id, created_at, expires_at FROM sessions WHERE id = ?').get(sha256Hex(cookieValue)) as
    | { id: string; created_at: string; expires_at: string }
    | undefined;
  if (!row) return null;
  const created = Date.parse(row.created_at);
  // P8.1: a session may never outlive 30 days from creation, even if a row's
  // expires_at were tampered with.
  if (!Number.isFinite(created) || created + SESSION_TTL_MS <= now || Date.parse(row.expires_at) <= now) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(row.id);
    return null;
  }
  return { id: row.id, createdAt: row.created_at, expiresAt: row.expires_at };
}

export function deleteSession(db: Db, cookieValue: string): void {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sha256Hex(cookieValue));
}

export function deleteAllSessions(db: Db): void {
  db.prepare('DELETE FROM sessions').run();
}

export function countSessions(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM sessions').get() as { n: number };
  return row.n;
}
