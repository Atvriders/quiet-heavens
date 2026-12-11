import type { Db } from '../db/db.js';
import type { LedgerRow } from '@qh/mind';

/**
 * `llm_calls` accounting (C-BUDGET / C-DB): one row per dispatched request, and
 * `spentToday` summed since 00:00 UTC. Key text never reaches this table.
 */
export class CallLedger {
  constructor(private db: Db) {}

  write(row: LedgerRow, latencyMs = 0, error: string | null = null): void {
    this.db
      .prepare(
        `INSERT INTO llm_calls
         (world_id, request_id, kind, tier, provider, model, status, input_tokens,
          cached_input_tokens, cache_write_tokens, output_tokens, reasoning_tokens,
          cost_usd, latency_ms, created_at, error)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.worldId,
        row.requestId,
        row.kind,
        row.tier,
        row.provider,
        row.model,
        row.status,
        Math.round(row.usage.inputTokens),
        Math.round(row.usage.cachedInputTokens),
        Math.round(row.usage.cacheWriteTokens),
        Math.round(row.usage.outputTokens),
        Math.round(row.usage.reasoningTokens),
        row.costUsd,
        Math.round(latencyMs),
        new Date(row.at).toISOString(),
        error,
      );
  }

  private midnightIso(nowMs: number): string {
    const d = new Date(nowMs);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
  }

  spentToday(nowMs = Date.now()): number {
    const row = this.db
      .prepare('SELECT COALESCE(SUM(cost_usd), 0) AS total FROM llm_calls WHERE created_at >= ?')
      .get(this.midnightIso(nowMs)) as { total: number } | undefined;
    return row?.total ?? 0;
  }

  cacheHitRate(nowMs = Date.now()): number {
    const row = this.db
      .prepare(
        'SELECT COALESCE(SUM(cached_input_tokens),0) AS hit, COALESCE(SUM(input_tokens),0) AS total FROM llm_calls WHERE created_at >= ?',
      )
      .get(this.midnightIso(nowMs)) as { hit: number; total: number } | undefined;
    if (!row || row.total === 0) return 0;
    return Math.round((row.hit / row.total) * 1000) / 1000;
  }

  count(nowMs = Date.now()): number {
    const row = this.db
      .prepare('SELECT COUNT(*) AS n FROM llm_calls WHERE created_at >= ?')
      .get(this.midnightIso(nowMs)) as { n: number } | undefined;
    return row?.n ?? 0;
  }
}
