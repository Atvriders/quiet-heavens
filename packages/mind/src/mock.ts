import type { MindKind, ProviderId } from '@qh/contracts';
import type { CompletionRequest, CompletionResult, ProviderAdapter } from './providers/types.js';
import { ecoAdapter } from './providers/Eco.js';

/**
 * The scripted mock of docs/03-prompts.md: entries match on kind, subject
 * (persona "You are <name>.") and a substring of the rendered user prompt.
 * Unmatched requests fall back to the Eco templates. Every rendered prompt is
 * recorded so tests can assert on prompt content.
 */
export interface MockScriptEntry {
  kind?: MindKind | MindKind[];
  subjectName?: string;
  contains?: string;
  /** a JSON-serializable schema-valid output */
  output?: unknown;
  /** raw assistant text (used to script invalid JSON) */
  raw?: string;
  refusal?: boolean;
}

export interface MockProviderOptions {
  script?: MockScriptEntry[];
  /** provider-side latency; the sim must never wait for it */
  delayMs?: number;
  model?: string;
  ecoFallback?: boolean;
  inputTokens?: number;
  outputTokens?: number;
}

export interface MockProvider {
  readonly adapter: ProviderAdapter;
  readonly prompts: CompletionRequest[];
  readonly callCount: () => number;
}

export function mockProvider(opts: MockProviderOptions = {}, id: ProviderId = 'anthropic'): MockProvider {
  const prompts: CompletionRequest[] = [];
  const eco = ecoAdapter();
  let calls = 0;

  const adapter: ProviderAdapter = {
    id,
    async complete(req: CompletionRequest, signal: AbortSignal): Promise<CompletionResult> {
      calls += 1;
      prompts.push(req);
      const started = Date.now();
      if (opts.delayMs && opts.delayMs > 0) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, opts.delayMs);
          signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(new Error('aborted'));
          }, { once: true });
        });
      }
      if (signal.aborted) throw new Error('aborted');
      const entry = (opts.script ?? []).find((e) => {
        if (e.kind !== undefined) {
          const kinds = Array.isArray(e.kind) ? e.kind : [e.kind];
          if (!kinds.includes(req.kind)) return false;
        }
        if (e.subjectName && !(req.system.persona ?? '').includes(`You are ${e.subjectName}.`)) return false;
        if (e.contains && !req.user.includes(e.contains)) return false;
        return true;
      });
      if (!entry) {
        if (opts.ecoFallback === false) throw new Error('no mock script entry');
        return eco.complete(req, signal);
      }
      return {
        text: entry.raw ?? JSON.stringify(entry.output ?? {}),
        refusal: entry.refusal ?? false,
        model: opts.model ?? 'mock-model',
        latencyMs: Date.now() - started,
        usage: {
          inputTokens: opts.inputTokens ?? 100,
          cachedInputTokens: 0,
          cacheWriteTokens: 0,
          outputTokens: opts.outputTokens ?? 50,
          reasoningTokens: 0,
        },
      };
    },
  };

  return { adapter, prompts, callCount: () => calls };
}
