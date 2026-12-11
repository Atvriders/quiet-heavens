import Anthropic from '@anthropic-ai/sdk';
import { ProviderError, scrub, type CompletionRequest, type CompletionResult, type ProviderAdapter } from './types.js';

export interface AnthropicOptions {
  apiKey: string | null;
  baseURL?: string;
  fetchImpl?: typeof fetch;
}

function isFallbackModel(model: string): boolean {
  return model.includes('opus') || model.includes('sonnet');
}

/** The official SDK, with the exact request shape of C-PROVIDERS. */
export function anthropicAdapter(opts: AnthropicOptions): ProviderAdapter {
  const client = new Anthropic({
    apiKey: opts.apiKey ?? 'missing',
    maxRetries: 2,
    timeout: 120_000,
    ...(opts.baseURL ? { baseURL: opts.baseURL } : {}),
    ...(opts.fetchImpl ? { fetch: opts.fetchImpl } : {}),
  });

  return {
    id: 'anthropic',
    async complete(req: CompletionRequest, signal: AbortSignal): Promise<CompletionResult> {
      const started = Date.now();
      if (!opts.apiKey) throw new ProviderError('bad_key', 'no key');
      const system = [
        { type: 'text' as const, text: req.system.stable, cache_control: { type: 'ephemeral' as const } },
        ...(req.system.persona
          ? [{ type: 'text' as const, text: req.system.persona, cache_control: { type: 'ephemeral' as const } }]
          : []),
      ];
      const common = {
        model: req.model,
        max_tokens: 8000,
        system,
        messages: [{ role: 'user' as const, content: req.user }],
        output_config: {
          effort: req.effort,
          format: { type: 'json_schema' as const, schema: req.jsonSchema },
        },
      };
      try {
        const res = isFallbackModel(req.model)
          ? await client.beta.messages.create(
              { ...common, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } as never,
              { signal },
            )
          : await client.messages.create(common as never, { signal });
        const blocks = (res as unknown as { content?: Array<{ type: string; text?: string }> }).content ?? [];
        const text = blocks.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
        const usage = ((res as unknown as { usage?: Record<string, number> }).usage ?? {}) as Record<string, number>;
        return {
          text,
          refusal: (res as unknown as { stop_reason?: string }).stop_reason === 'refusal',
          model: (res as unknown as { model?: string }).model ?? req.model,
          latencyMs: Date.now() - started,
          usage: {
            inputTokens: usage.input_tokens ?? 0,
            cachedInputTokens: usage.cache_read_input_tokens ?? 0,
            cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
            outputTokens: usage.output_tokens ?? 0,
            reasoningTokens: 0,
          },
        };
      } catch (err) {
        const e = err as { status?: number; message?: string; name?: string };
        if (e.status === 401 || e.status === 403) throw new ProviderError('bad_key', scrub(`bad key (${e.status})`, opts.apiKey));
        if (e.status === 429) throw new ProviderError('rate_limit', 'rate limited');
        if (e.status === 400) throw new ProviderError('invalid', scrub(e.message ?? 'bad request', opts.apiKey));
        if (err instanceof ProviderError) throw err;
        throw new ProviderError('network', scrub(e.message ?? 'network error', opts.apiKey));
      }
    },
  };
}
