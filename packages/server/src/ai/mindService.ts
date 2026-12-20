import type { AiStatus, Lod, MindRequest, MindResult, Settings, Tier } from '@qh/contracts';
import {
  Governor,
  SCHEMAS,
  ecoCompletion,
  makeAdapters,
  renderRequest,
  retrieve,
  scrub,
  toProviderJsonSchema,
  validateWithRepair,
  type Adapters,
  type CompletionRequest,
  type CompletionResult,
  type CompletionUsage,
  type DecryptKey,
  type GovernorError,
  type PostCheckContext,
  type ProviderAdapter,
} from '@qh/mind';
import { EcoEngine, extractFeatures } from '@qh/mind';
import type { Db } from '../db/db.js';
import { CallLedger } from './ledger.js';
import { SqliteMemoryStore } from './memoryRepo.js';

const FRESHNESS_TICKS = 30 * 144;

/** Every fragmentId recorded in an Eco output's additive provenance parts. */
function collectFragmentIds(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) {
    for (const v of value) collectFragmentIds(v, out);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === 'fragmentId' && typeof v === 'string') out.add(v);
      else collectFragmentIds(v, out);
    }
  }
  return out;
}

const ZERO_USAGE: CompletionUsage = {
  inputTokens: 0,
  cachedInputTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
  reasoningTokens: 0,
};

function sumUsage(a: CompletionUsage, b: CompletionUsage): CompletionUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    cachedInputTokens: a.cachedInputTokens + b.cachedInputTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    reasoningTokens: a.reasoningTokens + b.reasoningTokens,
  };
}

export interface MindServiceDeps {
  db: Db;
  settings: () => Settings;
  decryptKey: DecryptKey;
  clock?: () => number;
  /** test seam: replace the provider routes wholesale */
  adapters?: () => Adapters;
}

interface Pending {
  worldId: string;
  req: MindRequest;
  completion: CompletionRequest;
}

/**
 * Turns MindRequests into MindResults: render → governor → provider → validate
 * (one repair) → mind_log. Budget refusals and invalid outputs resolve to the
 * Eco template engine. The server owns every wall-clock call; the sim never
 * awaits.
 */
export class MindService {
  private governor: Governor;
  private adapters: Adapters;
  private ledger: CallLedger;
  private stores = new Map<string, SqliteMemoryStore>();
  private results = new Map<string, MindResult[]>();
  private pending = new Map<string, Pending>();
  private finished = new Set<string>();
  private settingsSignature = '';
  private engine: EcoEngine | null | undefined;
  private seeds = new Map<string, number>();
  /** C-ECO-R3 §5b: fragment uses per world within the last 30 days (freshness). */
  private recentFragments = new Map<
    string,
    Array<{ personId: number | null; peopleId: number | null; fragmentId: string; tick: number }>
  >();

  constructor(private deps: MindServiceDeps) {
    this.ledger = new CallLedger(deps.db);
    const settings = deps.settings();
    this.adapters = deps.adapters?.() ?? makeAdapters(settings, deps.decryptKey);
    this.governor = this.buildGovernor(settings);
    this.settingsSignature = JSON.stringify(settings.ai);
  }

  private buildGovernor(settings: Settings): Governor {
    return new Governor({
      clock: this.deps.clock ?? Date.now,
      settings,
      routes: this.adapters.status,
      hooks: {
        onCall: (row) => this.ledger.write(row),
        onTemplate: (req) => {
          const p = this.pending.get(req.id);
          if (p) {
            this.pending.delete(req.id);
            this.pushTemplate(p.worldId, p.req, p.completion);
          }
        },
      },
    });
  }

  /** Re-read settings when they change (preset/key edits rebuild the routes). */
  private refresh(): void {
    const settings = this.deps.settings();
    const sig = JSON.stringify(settings.ai);
    if (sig === this.settingsSignature) return;
    this.settingsSignature = sig;
    this.adapters = this.deps.adapters?.() ?? makeAdapters(settings, this.deps.decryptKey);
    this.governor = this.buildGovernor(settings);
  }

  /** C-ECO seeds the engine with the world's seed and the request id. */
  setWorldSeed(worldId: string, seed: number): void {
    this.seeds.set(worldId, seed >>> 0);
  }

  store(worldId: string): SqliteMemoryStore {
    let s = this.stores.get(worldId);
    if (!s) {
      s = new SqliteMemoryStore(this.deps.db, worldId);
      this.stores.set(worldId, s);
    }
    return s;
  }

  private queue(worldId: string): MindResult[] {
    let q = this.results.get(worldId);
    if (!q) {
      q = [];
      this.results.set(worldId, q);
    }
    return q;
  }

  private record(worldId: string, req: MindRequest, output: unknown, source: 'llm' | 'template'): void {
    this.deps.db
      .prepare(
        `INSERT OR IGNORE INTO mind_log (world_id, request_id, kind, output_json, source, created_tick, applied_tick)
         VALUES (?, ?, ?, ?, ?, ?, NULL)`,
      )
      .run(worldId, req.id, req.kind, JSON.stringify(output ?? null), source, req.createdTick);
  }

  private finish(worldId: string, req: MindRequest, result: MindResult): void {
    if (this.finished.has(req.id)) return;
    this.finished.add(req.id);
    this.queue(worldId).push(result);
  }

  private pushResult(
    worldId: string,
    req: MindRequest,
    output: unknown,
    source: 'llm' | 'template',
  ): void {
    this.record(worldId, req, output, source);
    this.finish(worldId, req, {
      requestId: req.id,
      worldId,
      kind: req.kind,
      ok: true,
      source,
      output,
      memoriesWritten: [],
    });
  }

  /**
   * The template fallback of P-TEMPLATES: schema-valid output with no model
   * call (until P3.8 replaces the Eco stub with the full engine).
   */
  /** The full Eco engine (C-ECO), falling back to the P-TEMPLATES stub. */
  /** Attach the p:/people: freshness keys for this request's speaker (C-ECO-R3 §5b). */
  private attachRecent(worldId: string, req: MindRequest): MindRequest {
    const cutoff = req.createdTick - FRESHNESS_TICKS;
    const entries = (this.recentFragments.get(worldId) ?? []).filter((e) => e.tick >= cutoff);
    this.recentFragments.set(worldId, entries);
    if (entries.length === 0) return req;
    const first = req.subjects[0];
    const belief = (req.payload.belief ?? {}) as { peopleId?: number };
    const peopleId = typeof belief.peopleId === 'number' ? belief.peopleId : null;
    const ids = new Set<string>();
    for (const e of entries) {
      if (first !== undefined && e.personId === first) ids.add(`p:${e.fragmentId}`);
      if (peopleId !== null && e.peopleId === peopleId) ids.add(`people:${e.fragmentId}`);
    }
    if (ids.size === 0) return req;
    return { ...req, payload: { ...req.payload, recentFragments: [...ids] } };
  }

  private recordRecent(worldId: string, req: MindRequest, output: unknown): void {
    const first = req.subjects[0];
    if (first === undefined) return;
    const ids = collectFragmentIds(output);
    if (ids.size === 0) return;
    const belief = (req.payload.belief ?? {}) as { peopleId?: number };
    const peopleId = typeof belief.peopleId === 'number' ? belief.peopleId : null;
    const list = this.recentFragments.get(worldId) ?? [];
    for (const fragmentId of ids) list.push({ personId: first, peopleId, fragmentId, tick: req.createdTick });
    this.recentFragments.set(worldId, list.slice(-8000));
  }

  private pushEco(worldId: string, req: MindRequest, memories: ReturnType<typeof retrieve>): void {
    try {
      if (this.engine === undefined) this.engine = new EcoEngine();
      if (this.engine === null) throw new Error('no corpus');
      const withRecent = this.attachRecent(worldId, req);
      const view = extractFeatures(withRecent, memories, this.seeds.get(worldId) ?? 1);
      const output = this.engine.complete(withRecent, memories, view);
      const checked = SCHEMAS[req.kind].safeParse(output);
      if (checked.success) {
        this.recordRecent(worldId, req, checked.data);
        this.pushResult(worldId, req, checked.data, 'template');
        return;
      }
      this.record(worldId, req, null, 'template');
      this.finish(worldId, req, {
        requestId: req.id,
        worldId,
        kind: req.kind,
        ok: false,
        source: 'template',
        output: null,
        error: 'invalid',
        memoriesWritten: [],
      });
    } catch {
      // A missing or broken corpus must never stop the world: the P-TEMPLATES
      // stub still answers with a schema-valid object.
      this.engine = null;
      const completion = renderRequest(req, memories, {
        model: 'eco',
        intrusive: typeof req.payload.intrusive === 'string' ? req.payload.intrusive : null,
        heraldIdea: typeof req.payload.heraldIdea === 'string' ? req.payload.heraldIdea : null,
      });
      this.pushTemplate(worldId, req, completion);
    }
  }

  private pushTemplate(worldId: string, req: MindRequest, completion: CompletionRequest): void {
    // Synchronous by design: Eco results must be ready in the same pump tick,
    // so a request created at dawn applies at the next hour boundary in-loop.
    try {
      const res = ecoCompletion(completion);
      const parsed = JSON.parse(res.text) as unknown;
      const checked = SCHEMAS[req.kind].safeParse(parsed);
      if (checked.success) {
        this.pushResult(worldId, req, checked.data, 'template');
      } else {
        this.record(worldId, req, null, 'template');
        this.finish(worldId, req, {
          requestId: req.id,
          worldId,
          kind: req.kind,
          ok: false,
          source: 'template',
          output: null,
          error: 'invalid',
          memoriesWritten: [],
        });
      }
    } catch {
      this.record(worldId, req, null, 'template');
      this.finish(worldId, req, {
        requestId: req.id,
        worldId,
        kind: req.kind,
        ok: false,
        source: 'template',
        output: null,
        error: 'error',
        memoriesWritten: [],
      });
    }
  }

  private postCtx(req: MindRequest): PostCheckContext {
    const options = req.payload.options;
    const optionIds = Array.isArray(options)
      ? options.map((o) => String((o as { id?: unknown }).id ?? '')).filter(Boolean)
      : undefined;
    return optionIds ? { optionIds } : {};
  }

  submit(worldId: string, reqs: MindRequest[]): void {
    this.refresh();
    for (const req of reqs) this.runOne(worldId, req);
  }

  private runOne(worldId: string, req: MindRequest): void {
    const route = this.adapters.status[req.tier];
    const adapter = this.adapters.byTier[req.tier];
    const lod: Lod = req.tier === 'bulk' ? 'BACKGROUND' : req.tier === 'smart' ? 'FOCAL' : 'ACTIVE';
    const person = req.persons[0];
    const memories = person ? retrieve(this.store(worldId), person.id, req.memoryQuery, lod) : [];
    const intrusive = typeof req.payload.intrusive === 'string' ? req.payload.intrusive : null;
    const heraldIdea = typeof req.payload.heraldIdea === 'string' ? req.payload.heraldIdea : null;
    const completion = renderRequest(req, memories, { model: route.model, intrusive, heraldIdea });
    this.pending.set(req.id, { worldId, req, completion });

    if (route.provider === 'eco') {
      this.pending.delete(req.id);
      this.pushEco(worldId, req, memories);
      return;
    }

    const provider = route.provider;
    this.governor.submit({ ...req, model: route.model, provider }, async () => {
      let usage = ZERO_USAGE;
      let lastRefusal = false;
      let first: CompletionResult;
      try {
        first = await adapter.complete(completion, new AbortController().signal);
      } catch (err) {
        this.pending.delete(req.id);
        this.pushTemplate(worldId, req, completion);
        throw err;
      }
      usage = sumUsage(usage, first.usage);
      lastRefusal = first.refusal;
      const outcome = await validateWithRepair(first, {
        schema: SCHEMAS[req.kind],
        schemaName: req.kind,
        ctx: this.postCtx(req),
        repair: async (bad) => {
          const repaired = await adapter.complete(
            {
              ...completion,
              user: `${completion.user}\n\nYour previous answer was not valid JSON for the schema (${bad.slice(0, 300)}). Answer again with JSON only.`,
            },
            new AbortController().signal,
          );
          usage = sumUsage(usage, repaired.usage);
          lastRefusal = repaired.refusal;
          return repaired.text;
        },
      });
      this.pending.delete(req.id);
      if (outcome.ok) {
        this.pushResult(worldId, req, outcome.value, 'llm');
        return { ok: true, usage, model: route.model, provider };
      }
      this.pushTemplate(worldId, req, completion);
      const error: GovernorError = lastRefusal ? 'refusal' : (outcome.error as GovernorError);
      return { ok: false, error, usage, model: route.model, provider };
    });
  }

  drainResults(worldId: string): MindResult[] {
    return this.results.get(worldId)?.splice(0) ?? [];
  }

  status(): AiStatus {
    this.refresh();
    return this.governor.status();
  }

  /** Cheap enough for the pump: the governor reads no tables for this. */
  ecoMode(): boolean {
    this.refresh();
    return this.governor.mode() === 'eco';
  }

  /** actual spend over the last 5 real minutes × 12 (C-LOD projected spend) */
  projectedUsdPerHour(): number {
    const since = new Date((this.deps.clock ?? Date.now)() - 5 * 60_000).toISOString();
    const row = this.deps.db
      .prepare('SELECT COALESCE(SUM(cost_usd), 0) AS total FROM llm_calls WHERE created_at >= ?')
      .get(since) as { total: number } | undefined;
    return (row?.total ?? 0) * 12;
  }

  /** (non-reserve pool − spend today) / max(4, hours until 00:00 UTC), C-BUDGET. */
  pacingUsdPerHour(): number {
    const settings = this.deps.settings();
    const budget = settings.ai.budget;
    const nonReserve = budget.dailyCapUsd * (1 - budget.reservePct / 100);
    const spent = this.status().spentTodayUsd;
    const now = new Date((this.deps.clock ?? Date.now)());
    const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const hours = Math.max(0, (midnight - now.getTime()) / 3_600_000);
    return (nonReserve - spent) / Math.max(4, hours);
  }

  budgetCaps(): { maxFocal: number; maxActive: number; maxRequestsPerMinute: number } {
    const b = this.deps.settings().ai.budget;
    return { maxFocal: b.maxFocal, maxActive: b.maxActive, maxRequestsPerMinute: b.maxRequestsPerMinute };
  }

  /** One tiny real call for the settings page (C-API test-provider). */
  async testProvider(tier: Tier): Promise<{ ok: boolean; model: string; latencyMs: number; error?: string }> {
    this.refresh();
    const route = this.adapters.status[tier];
    const adapter = this.adapters.byTier[tier];
    const clock = this.deps.clock ?? Date.now;
    if (route.provider === 'eco') return { ok: true, model: 'eco', latencyMs: 0 };
    if (route.status !== 'ok') return { ok: false, model: route.model, latencyMs: 0, error: route.status };
    const started = clock();
    try {
      const res = await adapter.complete(
        {
          kind: 'NAME',
          tier,
          model: route.model,
          system: { stable: 'You answer only with one JSON object.', persona: null },
          user: 'Name the river in one word. Answer in JSON: {"name":"word","gloss":"what it means","domain":null}',
          schemaName: 'NAME',
          jsonSchema: toProviderJsonSchema(SCHEMAS.NAME),
          effort: 'low',
        },
        AbortSignal.timeout(20_000),
      );
      return { ok: true, model: res.model, latencyMs: clock() - started };
    } catch (err) {
      let key: string | null = null;
      try {
        key = this.deps.decryptKey(route.provider);
      } catch {
        key = null;
      }
      return {
        ok: false,
        model: route.model,
        latencyMs: clock() - started,
        error: scrub((err as Error).message, key).slice(0, 200),
      };
    }
  }

  /** Tests: the adapters the service is currently routing to. */
  currentAdapters(): Adapters {
    return this.adapters;
  }

  providerFor(tier: Tier): ProviderAdapter {
    return this.adapters.byTier[tier];
  }
}
