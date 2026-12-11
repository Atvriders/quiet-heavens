import type { AiStatus, MindRequest, ModelPrice, Settings, Tier } from '@qh/contracts';
import type { CompletionUsage } from '../providers/types.js';
import { PriorityQueue } from './queue.js';
import { EcoWindow, TokenBucket } from './bucket.js';
import { OutputEstimator, actualCost, estimateCost } from './cost.js';

export type GovernorError = 'budget' | 'invalid' | 'refusal' | 'error' | 'timeout' | 'rate_limited' | 'eco_full';

export type Outcome =
  | { ok: true; usage: CompletionUsage; model: string; provider: string }
  | { ok: false; error: GovernorError; usage?: CompletionUsage; model?: string; provider?: string };

export interface GovernorRequest extends MindRequest {
  /** the model and provider this request was routed to */
  model: string;
  provider: string;
}

export interface LedgerRow {
  worldId: string | null;
  requestId: string;
  kind: string;
  tier: Tier;
  provider: string;
  model: string;
  status: string;
  usage: CompletionUsage;
  costUsd: number;
  at: number;
}

export interface GovernorHooks {
  /** writes the llm_calls row */
  onCall?: (row: LedgerRow) => void;
  /** a template result is being used instead of a model call */
  onTemplate?: (req: GovernorRequest, error: GovernorError) => void;
}

export interface GovernorDeps {
  clock: () => number;
  settings: Pick<Settings, 'ai'>;
  hooks?: GovernorHooks;
  /** route status from makeAdapters, for AiStatus */
  routes: Record<Tier, { provider: string; model: string; status: 'ok' | 'no_key' | 'eco' }>;
}

const RESERVE_PRIORITIES = new Set([0]);

/**
 * The budget governor (C-BUDGET): a hard cap, two pools, learned output
 * estimates, a sliding dispatch window and a pacing bucket. Eco requests bypass
 * all of it and are limited only by CPU.
 */
export class Governor {
  private queue = new PriorityQueue<{ req: GovernorRequest; run: () => Promise<Outcome> }>();
  private inFlight = new Map<string, { estimate: number; req: GovernorRequest }>();
  private estimator = new OutputEstimator();
  private bucket: TokenBucket;
  private ecoWindow: EcoWindow;
  private spentTodayUsd = 0;
  private dayStart: number;
  private cacheHits = 0;
  private cacheLookups = 0;
  private lastError: string | null = null;
  private ecoInFlight = 0;

  constructor(private deps: GovernorDeps) {
    this.bucket = new TokenBucket(deps.settings.ai.budget.maxRequestsPerMinute, deps.clock);
    this.ecoWindow = new EcoWindow(deps.clock);
    this.dayStart = startOfUtcDay(deps.clock());
  }

  setSettings(settings: Pick<Settings, 'ai'>): void {
    this.deps.settings = settings;
    this.bucket.setCapacity(settings.ai.budget.maxRequestsPerMinute);
  }

  private rollDay(): void {
    const today = startOfUtcDay(this.deps.clock());
    if (today !== this.dayStart) {
      this.dayStart = today;
      this.spentTodayUsd = 0;
    }
  }

  private priceFor(model: string): ModelPrice {
    const price = this.deps.settings.ai.prices[model];
    if (price) return price;
    return { inPerM: 3, cachedInPerM: 0.3, cacheWritePerM: 3.75, outPerM: 15 };
  }

  private pools(): { cap: number; nonReserve: number } {
    const cap = this.deps.settings.ai.budget.dailyCapUsd;
    const reservePct = this.deps.settings.ai.budget.reservePct;
    return { cap, nonReserve: cap * (1 - reservePct / 100) };
  }

  private inFlightEstimates(priority: number): number {
    let sum = 0;
    for (const entry of this.inFlight.values()) {
      if (priority === 0 || !RESERVE_PRIORITIES.has(entry.req.priority)) sum += entry.estimate;
    }
    return sum;
  }

  /** C-BUDGET admission: never dispatch what could break the cap. */
  private admitted(req: GovernorRequest): boolean {
    const { cap, nonReserve } = this.pools();
    const price = this.priceFor(req.model);
    const estimate = estimateCost(price, this.estimator.inputEstimate(req.model, req.kind), this.estimator.estimate(req.model, req.kind));
    const poolLimit = req.priority === 0 ? cap : nonReserve;
    const projected = this.spentTodayUsd + this.inFlightEstimates(req.priority) + estimate;
    return projected <= 0.97 * poolLimit;
  }

  submit(req: GovernorRequest, run: () => Promise<Outcome>): void {
    this.rollDay();
    this.queue.push(req.id, req.priority, { req, run }, this.deps.clock());
    this.pump();
  }

  /** Re-attempt dispatch (called after completions and on timers). */
  pump(): void {
    this.rollDay();
    const maxConcurrent = this.deps.settings.ai.budget.maxConcurrent;
    for (;;) {
      const next = this.queue.shift();
      if (!next) return;
      const { req, run } = next.payload;
      if (req.provider === 'eco' || this.deps.routes[req.tier]?.status === 'eco') {
        // Eco: no estimate, no pool, no rate limit — only the CPU window.
        if (!this.ecoWindow.tryTake()) {
          this.queue.push(req.id, req.priority, { req, run }, this.deps.clock());
          this.ecoInFlight = Math.max(0, this.ecoInFlight);
          setTimeout(() => this.pump(), 5).unref?.();
          return;
        }
        this.inFlight.set(req.id, { estimate: 0, req });
        void this.execute(req, run);
        continue;
      }
      if (this.inFlight.size >= maxConcurrent) {
        this.queue.push(req.id, req.priority, { req, run }, this.deps.clock());
        return;
      }
      if (!this.bucket.take()) {
        this.queue.push(req.id, req.priority, { req, run }, this.deps.clock());
        this.scheduleRefill();
        return;
      }
      if (!this.admitted(req)) {
        // Hard cap: the request becomes a template result, it is never sent.
        this.deps.hooks?.onTemplate?.(req, 'budget');
        this.deps.hooks?.onCall?.({
          worldId: req.worldId,
          requestId: req.id,
          kind: req.kind,
          tier: req.tier,
          provider: req.provider,
          model: req.model,
          status: 'budget',
          usage: { inputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0, reasoningTokens: 0 },
          costUsd: 0,
          at: this.deps.clock(),
        });
        continue;
      }
      const price = this.priceFor(req.model);
      const estimate = estimateCost(price, this.estimator.inputEstimate(req.model, req.kind), this.estimator.estimate(req.model, req.kind));
      this.inFlight.set(req.id, { estimate, req });
      void this.execute(req, run);
    }
  }

  private scheduleRefill(): void {
    const wait = Math.max(5, this.bucket.waitMs());
    setTimeout(() => this.pump(), wait).unref?.();
  }

  private async execute(req: GovernorRequest, run: () => Promise<Outcome>): Promise<void> {
    const started = this.deps.clock();
    let outcome: Outcome;
    try {
      outcome = await run();
    } catch (err) {
      outcome = { ok: false, error: 'error' };
      this.lastError = (err as Error).message?.slice(0, 200) ?? 'error';
    } finally {
      this.inFlight.delete(req.id);
    }
    const price = this.priceFor(req.model);
    const usage = outcome.usage ?? { inputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0, reasoningTokens: 0 };
    const cost = outcome.ok ? actualCost(usage, price) : 0;
    if (outcome.ok) {
      this.spentTodayUsd += cost;
      this.estimator.record(req.model, req.kind, usage.outputTokens + usage.reasoningTokens, usage.inputTokens);
      this.cacheLookups += usage.inputTokens;
      this.cacheHits += usage.cachedInputTokens;
    } else {
      this.lastError = outcome.error;
    }
    this.deps.hooks?.onCall?.({
      worldId: req.worldId,
      requestId: req.id,
      kind: req.kind,
      tier: req.tier,
      provider: req.provider,
      model: req.model,
      status: outcome.ok ? 'ok' : outcome.error,
      usage,
      costUsd: cost,
      at: started,
    });
    this.pump();
  }

  mode(): AiStatus['mode'] {
    const tiers = Object.values(this.deps.routes);
    if (tiers.length > 0 && tiers.every((r) => r.status === 'eco')) return 'eco';
    if (tiers.some((r) => r.status === 'no_key')) return 'unavailable';
    const { cap, nonReserve } = this.pools();
    // Admission keeps a 3% safety margin plus one in-flight estimate, so a pool
    // is spent for practical purposes a little before its nominal limit; the
    // thresholds below sit just under the plateau admission produces.
    if (this.spentTodayUsd >= 0.94 * cap) return 'exhausted';
    if (this.spentTodayUsd >= 0.9 * nonReserve) return 'stopped';
    if (nonReserve > 0 && this.spentTodayUsd >= 0.8 * nonReserve) return 'degraded';
    return 'normal';
  }

  /** C-BUDGET degraded mode halves the caps and doubles the intervals. */
  intervalMultiplier(): number {
    const mode = this.mode();
    if (mode === 'degraded' || mode === 'stopped') return 2;
    return 1;
  }

  status(): AiStatus {
    this.rollDay();
    const { cap } = this.pools();
    const routes = {} as AiStatus['routes'];
    for (const tier of ['smart', 'fast', 'bulk'] as Tier[]) {
      const r = this.deps.routes[tier];
      routes[tier] = {
        provider: r.provider as AiStatus['routes'][Tier]['provider'],
        model: r.model,
        status: r.status === 'eco' ? 'ok' : r.status,
      };
    }
    return {
      preset: this.deps.settings.ai.preset,
      routes,
      mode: this.mode(),
      queueDepth: this.queue.size,
      inFlight: this.inFlight.size,
      spentTodayUsd: Math.round(this.spentTodayUsd * 1e6) / 1e6,
      capUsd: cap,
      rpm: this.deps.settings.ai.budget.maxRequestsPerMinute,
      cacheHitRate: this.cacheLookups === 0 ? 0 : Math.round((this.cacheHits / this.cacheLookups) * 1000) / 1000,
      lastError: this.lastError,
    };
  }

  /** Test/ops hook: what the estimator believes for a (model, kind). */
  expectedOutput(model: string, kind: string): number {
    return this.estimator.estimate(model, kind);
  }

  get spent(): number {
    this.rollDay();
    return this.spentTodayUsd;
  }
}

export function startOfUtcDay(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

export { actualCost, estimateCost, TokenBucket, PriorityQueue };
