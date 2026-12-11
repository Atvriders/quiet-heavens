import { DEFAULT_SETTINGS, type Settings, type Tier } from '@qh/contracts';
import type { Priority } from '@qh/contracts';
import { describe, expect, it } from 'vitest';
import { Governor, startOfUtcDay, type GovernorRequest, type Outcome, type LedgerRow } from './governor/governor.js';
import { actualCost, estimateCost } from './governor/cost.js';
import { TokenBucket } from './governor/bucket.js';

const PRICE = { inPerM: 3, cachedInPerM: 0.3, cacheWritePerM: 3.75, outPerM: 15 };

function baseSettings(over: (s: Settings) => void = () => {}): Pick<Settings, 'ai'> {
  const s = structuredClone(DEFAULT_SETTINGS) as Settings;
  s.ai.prices = { 'test-model': PRICE };
  s.ai.routes = {
    smart: { provider: 'anthropic', model: 'test-model' },
    fast: { provider: 'anthropic', model: 'test-model' },
    bulk: { provider: 'anthropic', model: 'test-model' },
  } as Settings['ai']['routes'];
  over(s);
  return { ai: s.ai };
}

const ROUTES = { smart: { provider: 'anthropic', model: 'test-model', status: 'ok' as const }, fast: { provider: 'anthropic', model: 'test-model', status: 'ok' as const }, bulk: { provider: 'anthropic', model: 'test-model', status: 'ok' as const } };
const ECO_ROUTES = { smart: { provider: 'eco', model: 'eco', status: 'eco' as const }, fast: { provider: 'eco', model: 'eco', status: 'eco' as const }, bulk: { provider: 'eco', model: 'eco', status: 'eco' as const } };

function request(over: Partial<GovernorRequest> & { id: string }): GovernorRequest {
  return {
    worldId: 'w_test',
    kind: 'PLAN',
    tier: 'fast' as Tier,
    priority: 3 as const,
    model: 'test-model',
    provider: 'anthropic',
    ...over,
  } as unknown as GovernorRequest;
}

/** A mock model call: `latency` passes on the fake clock, output tokens as given. */
function mockRun(clock: { now: number }, opts: { output: number | (() => number); latencyMs?: number; fail?: Outcome }) {
  return async (): Promise<Outcome> => {
    clock.now += opts.latencyMs ?? 50;
    if (opts.fail) return opts.fail;
    const output = typeof opts.output === 'function' ? opts.output() : opts.output;
    return {
      ok: true,
      model: 'test-model',
      provider: 'anthropic',
      usage: { inputTokens: 1000, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: output, reasoningTokens: 0 },
    };
  };
}

describe('P3.2 governor', () => {
  it('dispatches by priority, FIFO inside a priority', async () => {
    const clock = { now: 0 };
    const order: string[] = [];
    const gov = new Governor({ clock: () => clock.now, settings: baseSettings((s) => { s.ai.budget.maxConcurrent = 1; s.ai.budget.maxRequestsPerMinute = 1000; }), routes: ROUTES });
    // r3 starts at once (nothing is preempted); the rest wait and then leave in priority order.
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    gov.submit(request({ id: 'r3', priority: 3 }), async () => {
      order.push('r3');
      await gate;
      return { ok: true, model: 'test-model', provider: 'anthropic', usage: { inputTokens: 10, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 10, reasoningTokens: 0 } };
    });
    await new Promise((r) => setTimeout(r, 10));
    for (const p of [5, 0, 1] as Priority[]) {
      gov.submit(request({ id: `r${p}`, priority: p }), async () => {
        order.push(`r${p}`);
        return { ok: true, model: 'test-model', provider: 'anthropic', usage: { inputTokens: 10, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 10, reasoningTokens: 0 } };
      });
    }
    release();
    await new Promise((r) => setTimeout(r, 40));
    expect(order).toEqual(['r3', 'r0', 'r1', 'r5']);
  });

  it('never exceeds maxConcurrent', async () => {
    const clock = { now: 0 };
    let maxSeen = 0;
    const gov = new Governor({
      clock: () => clock.now,
      settings: baseSettings((s) => { s.ai.budget.maxConcurrent = 4; s.ai.budget.maxRequestsPerMinute = 1000; s.ai.budget.dailyCapUsd = 100; }),
      routes: ROUTES,
    });
    for (let i = 0; i < 100; i++) {
      gov.submit(request({ id: `r${i}`, priority: 3 }), mockRun(clock, { output: 50, latencyMs: 1 }));
      maxSeen = Math.max(maxSeen, gov.status().inFlight);
    }
    await new Promise((r) => setTimeout(r, 200));
    expect(maxSeen).toBeLessThanOrEqual(4);
  });

  it('S15: the cap is hard, non-REPLY stays in its pool, modes walk normal→degraded→stopped→exhausted', async () => {
    const clock = { now: Date.UTC(2026, 0, 2, 9, 0, 0) };
    const rows: LedgerRow[] = [];
    const templates: string[] = [];
    let spendSamples: number[] = [];
    let n = 0;
    const gov = new Governor({
      clock: () => clock.now,
      settings: baseSettings((s) => {
        s.ai.prices = { 'test-model': { inPerM: 0.1, cachedInPerM: 0.01, cacheWritePerM: 0.1, outPerM: 0.1 } }; 
        s.ai.budget.dailyCapUsd = 0.01;
        s.ai.budget.reservePct = 20;
        s.ai.budget.maxConcurrent = 4;
        s.ai.budget.maxRequestsPerMinute = 1000;
      }),
      routes: ROUTES,
      hooks: { onCall: (r) => rows.push(r), onTemplate: (r) => templates.push(r.id) },
    });
    const modes = new Set<string>();
    for (let i = 0; i < 50; i++) {
      gov.submit(request({ id: `r${i}`, priority: 3 }), mockRun(clock, { output: () => 500 + ((n++ % 8) * 500), latencyMs: 50 }));
      await new Promise((r) => setTimeout(r, 5));
      modes.add(gov.mode());
      spendSamples.push(gov.spent);
    }
    await new Promise((r) => setTimeout(r, 400));
    spendSamples = spendSamples.concat([gov.spent]);
    // the cap is never broken
    for (const s of spendSamples) expect(s).toBeLessThanOrEqual(0.01 + 1e-9);
    // non-REPLY spend never passes 80% of the cap
    const nonReply = rows.filter((r) => r.status === 'ok').reduce((a, b) => a + b.costUsd, 0);
    expect(nonReply).toBeLessThanOrEqual(0.008 + 1e-9);
    // refused requests become templates with error 'budget'
    expect(templates.length).toBeGreaterThan(0);
    expect(rows.filter((r) => r.status === 'budget').length).toBeGreaterThan(0);
    expect(modes.has('degraded') || modes.has('stopped')).toBe(true);
    // statuses are only from the allowed set
    for (const r of rows) expect(['ok', 'invalid', 'refusal', 'error', 'timeout', 'budget']).toContain(r.status);
  });

  it('a REPLY runs from the reserve while stopped, and gets the template once exhausted', async () => {
    const clock = { now: Date.UTC(2026, 0, 2, 9, 0, 0) };
    const templates: string[] = [];
    const gov = new Governor({
      clock: () => clock.now,
      settings: baseSettings((s) => {
        s.ai.prices = { 'test-model': { inPerM: 0.1, cachedInPerM: 0.01, cacheWritePerM: 0.1, outPerM: 0.1 } };
        s.ai.budget.dailyCapUsd = 0.01;
        s.ai.budget.reservePct = 20;
        s.ai.budget.maxConcurrent = 1;
        s.ai.budget.maxRequestsPerMinute = 1000;
      }),
      routes: ROUTES,
      hooks: { onTemplate: (r) => templates.push(`${r.id}:${r.priority}`) },
    });
    // Burn the non-reserve pool ($0.008) with ordinary work.
    for (let i = 0; i < 40 && gov.mode() !== 'stopped' && gov.mode() !== 'exhausted'; i++) {
      gov.submit(request({ id: `burn${i}`, priority: 3, kind: 'PLAN' }), mockRun(clock, { output: 4000 }));
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(['stopped', 'exhausted']).toContain(gov.mode());
    expect(gov.spent).toBeLessThanOrEqual(0.01 + 1e-9);
    // A REPLY may still run, from the reserve, while the world's work cannot.
    gov.submit(request({ id: 'reply', priority: 0, kind: 'REPLY' }), mockRun(clock, { output: 50 }));
    await new Promise((r) => setTimeout(r, 30));
    expect(templates.some((t) => t.startsWith('reply'))).toBe(false);
    // Push past the cap: now even the reserve is gone and REPLY gets the template.
    for (let i = 0; i < 40 && gov.mode() !== 'exhausted'; i++) {
      gov.submit(request({ id: `deep${i}`, priority: 0, kind: 'REPLY' }), mockRun(clock, { output: 4000 }));
      await new Promise((r) => setTimeout(r, 10));
    }
    expect(gov.mode()).toBe('exhausted');
    gov.submit(request({ id: 'reply2', priority: 0, kind: 'REPLY' }), mockRun(clock, { output: 50 }));
    await new Promise((r) => setTimeout(r, 30));
    expect(templates.some((t) => t.startsWith('reply2'))).toBe(true);
    expect(gov.spent).toBeLessThanOrEqual(0.01 + 1e-9);
  });

  it('learns the output estimate per (model, kind)', async () => {
    const clock = { now: 0 };
    const gov = new Governor({ clock: () => clock.now, settings: baseSettings((s) => { s.ai.budget.dailyCapUsd = 100; s.ai.budget.maxConcurrent = 8; }), routes: ROUTES });
    expect(gov.expectedOutput('test-model', 'PLAN')).toBe(2500);
    for (let i = 0; i < 55; i++) {
      gov.submit(request({ id: `e${i}` }), mockRun(clock, { output: 4000, latencyMs: 1 }));
      await new Promise((r) => setTimeout(r, 2));
    }
    await new Promise((r) => setTimeout(r, 100));
    expect(gov.expectedOutput('test-model', 'PLAN')).toBeGreaterThanOrEqual(3800);
    expect(gov.expectedOutput('test-model', 'REFLECT')).toBe(2500);
  });

  it('Eco bypasses the budget and the paid rate limiter, but not the CPU window', async () => {
    const clock = { now: 0 };
    const gov = new Governor({ clock: () => clock.now, settings: baseSettings((s) => { s.ai.budget.dailyCapUsd = 0; s.ai.budget.maxRequestsPerMinute = 1; }), routes: ECO_ROUTES });
    let done = 0;
    for (let i = 0; i < 1000; i++) {
      gov.submit(request({ id: `eco${i}`, provider: 'eco', model: 'eco' }), async () => {
        done += 1;
        return { ok: true, model: 'eco', provider: 'eco', usage: { inputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0, reasoningTokens: 0 } };
      });
    }
    await new Promise((r) => setTimeout(r, 50));
    // the 600/s window holds the rest back; time moves and they flow
    expect(done).toBeGreaterThan(0);
    expect(done).toBeLessThanOrEqual(600);
    clock.now += 1000;
    gov.pump();
    await new Promise((r) => setTimeout(r, 100));
    expect(done).toBeGreaterThan(600);
    expect(gov.spent).toBe(0);
  });

  it('rate limit: at most maxRequestsPerMinute dispatches per minute', () => {
    let now = 0;
    const bucket = new TokenBucket(6, () => now);
    let taken = 0;
    for (let i = 0; i < 20; i++) if (bucket.take()) taken++;
    expect(taken).toBe(6);
    now += 60_000;
    expect(bucket.take()).toBe(true);
  });

  it('resets spend at 00:00 UTC', async () => {
    const clock = { now: Date.UTC(2026, 0, 2, 23, 59, 0) };
    const gov = new Governor({ clock: () => clock.now, settings: baseSettings((s) => { s.ai.budget.dailyCapUsd = 10; s.ai.budget.maxConcurrent = 4; }), routes: ROUTES });
    gov.submit(request({ id: 'a' }), mockRun(clock, { output: 1000 }));
    await new Promise((r) => setTimeout(r, 30));
    expect(gov.status().spentTodayUsd).toBeGreaterThan(0);
    clock.now = startOfUtcDay(clock.now) + 24 * 3600 * 1000 + 1000;
    expect(gov.status().spentTodayUsd).toBe(0);
  });

  it('costs are per million tokens, cache aware', () => {
    const usage = { inputTokens: 1_000_000, cachedInputTokens: 500_000, cacheWriteTokens: 0, outputTokens: 100_000, reasoningTokens: 0 };
    // 0.5M at $3 + 0.5M at $0.30 + 0.1M at $15 = 1.5 + 0.15 + 1.5
    expect(actualCost(usage, PRICE)).toBeCloseTo(3.15, 6);
    expect(estimateCost(PRICE, 1_000_000, 0)).toBeCloseTo(3, 6);
  });
});
