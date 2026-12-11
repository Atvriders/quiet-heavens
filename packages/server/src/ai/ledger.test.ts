import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CallLedger } from './ledger.js';
import { openDb } from '../db/db.js';
import { migrate } from '../db/migrate.js';

describe('llm_calls ledger', () => {
  let db: ReturnType<typeof openDb>;
  let ledger: CallLedger;

  beforeEach(() => {
    db = openDb(':memory:');
    migrate(db);
    ledger = new CallLedger(db);
  });
  afterEach(() => db.close());

  const row = (id: string, cost: number, createdAt: number) => ({
    worldId: 'w_test',
    requestId: id,
    kind: 'PLAN',
    tier: 'fast' as const,
    provider: 'anthropic',
    model: 'test-model',
    status: 'ok',
    usage: { inputTokens: 1000, cachedInputTokens: 250, cacheWriteTokens: 0, outputTokens: 500, reasoningTokens: 0 },
    costUsd: cost,
    at: createdAt,
  });

  it('writes rows and sums spend since 00:00 UTC', () => {
    const now = Date.UTC(2026, 0, 2, 12, 0, 0);
    ledger.write(row('a', 0.25, now));
    ledger.write(row('b', 0.5, now));
    expect(ledger.spentToday(now)).toBeCloseTo(0.75, 6);
    expect(ledger.count(now)).toBe(2);
    expect(ledger.cacheHitRate(now)).toBeCloseTo(0.25, 3);
    // a call from yesterday does not count
    ledger.write(row('c', 9, Date.UTC(2026, 0, 1, 12, 0, 0)));
    expect(ledger.spentToday(now)).toBeCloseTo(0.75, 6);
  });

  it('records failures with their status and error text', () => {
    const now = Date.UTC(2026, 0, 2, 12, 0, 0);
    ledger.write({ ...row('d', 0, now), status: 'timeout' }, 120_000, 'timed out');
    const got = db.prepare('SELECT status, error, cost_usd FROM llm_calls WHERE request_id = ?').get('d') as { status: string; error: string; cost_usd: number };
    expect(got.status).toBe('timeout');
    expect(got.error).toBe('timed out');
    expect(got.cost_usd).toBe(0);
  });
});
