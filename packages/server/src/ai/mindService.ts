import type { AiStatus, Lod, MindRequest, MindResult, NamedId, Settings, TalkFacts, Tier } from '@qh/contracts';
import {
  Governor,
  ECO_SCHEMAS,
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
import { EcoEngine, RecentUse, extractFeatures, isPrepared, loadTalk, prepareTalk, suggestionsFor } from '@qh/mind';
import type { Db } from '../db/db.js';
import { CallLedger } from './ledger.js';
import { SqliteMemoryStore } from './memoryRepo.js';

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

type Memories = ReturnType<typeof retrieve>;

/** r7: does a longer piece of work in slices of 10 ms, so that the server goes on answering meanwhile. */
export function inSlices(work: Iterator<unknown>): void {
  const turn = (): void => {
    const until = performance.now() + 10;
    try {
      while (performance.now() < until) if (work.next().done) return;
    } catch {
      return; // whoever needs it finds the same trouble, and says so
    }
    setTimeout(turn, 5).unref();
  };
  setTimeout(turn, 5).unref();
}

// A restored snapshot retains its original simulation id. Two copies can
// produce the same request id, but each running world needs its own answer.
// Keep the original id in the result and replay log.
const queueId = (worldId: string, req: MindRequest): string =>
  req.worldId === worldId ? req.id : `${worldId}:${req.id}`;

interface Pending {
  worldId: string;
  req: MindRequest;
  memories: Memories;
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
  /** C-ECO-R4 §5: who said which written line lately, per world. */
  private recent = new Map<string, RecentUse>();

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
            this.pushEco(p.worldId, p.req, p.memories);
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
    const key = queueId(worldId, req);
    if (this.finished.has(key)) return;
    this.finished.add(key);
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

  private recentUse(worldId: string): RecentUse {
    let r = this.recent.get(worldId);
    if (!r) this.recent.set(worldId, (r = new RecentUse()));
    return r;
  }

  private preparing = false;
  /** r7 C-TALK-PAGE: a few things worth saying to this person now, in every mode. None yet while the ways to ask are still being read. */
  suggest(talk: TalkFacts, me: NamedId, seed: number): string[] {
    const data = loadTalk();
    if (isPrepared(data)) return suggestionsFor(talk, me, data, seed);
    if (!this.preparing) inSlices(prepareTalk(data));
    this.preparing = true;
    return [];
  }

  /** The full Eco engine (C-ECO), falling back to the P-TEMPLATES stub: schema-valid output with no model call. */
  private pushEco(worldId: string, req: MindRequest, memories: Memories): void {
    try {
      if (this.engine === undefined) {
        this.engine = new EcoEngine();
        // The first message must not find it unprepared; until then there is time.
        inSlices(this.engine.warmUp());
      }
      if (this.engine === null) throw new Error('no corpus');
      const recent = this.recentUse(worldId);
      const view = extractFeatures(req, memories, this.seeds.get(worldId) ?? 1, recent.view(req));
      const output = this.engine.complete(req, memories, view);
      const checked = ECO_SCHEMAS[req.kind].safeParse(output);
      if (checked.success) {
        // C-ECO-R4 §5: from the engine's own answer; the schema drops `parts`, so checked.data names no lines.
        recent.record(req, output);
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
    // C-SPEED: Eco reads the request itself, so no prompt is built for it.
    // C-ECO-R4 §9: it also stands in for a tier without a working key.
    if (route.status !== 'ok') {
      this.pushEco(worldId, req, memories);
      return;
    }
    const intrusive = typeof req.payload.intrusive === 'string' ? req.payload.intrusive : null;
    const heraldIdea = typeof req.payload.heraldIdea === 'string' ? req.payload.heraldIdea : null;
    const completion = renderRequest(req, memories, { model: route.model, intrusive, heraldIdea });
    const id = queueId(worldId, req);
    this.pending.set(id, { worldId, req, memories });

    const provider = route.provider;
    this.governor.submit({ ...req, worldId, id, model: route.model, provider }, async () => {
      let usage = ZERO_USAGE;
      let lastRefusal = false;
      let first: CompletionResult;
      try {
        first = await adapter.complete(completion, new AbortController().signal);
      } catch (err) {
        this.pending.delete(id);
        this.pushEco(worldId, req, memories);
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
      this.pending.delete(id);
      if (outcome.ok) {
        this.pushResult(worldId, req, outcome.value, 'llm');
        return { ok: true, usage, model: route.model, provider };
      }
      this.pushEco(worldId, req, memories);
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
