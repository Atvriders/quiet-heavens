import type { ProviderId } from '@qh/contracts';
import { ProviderError, scrub, type CompletionRequest, type CompletionResult, type ProviderAdapter } from './types.js';

export interface OpenAiCompatOptions {
  id: ProviderId;
  baseUrl: string;
  apiKey: string | null;
  /** DeepSeek rejects max_tokens; an OpenAI-compatible endpoint sends it only when set. */
  sendMaxTokens: number | null;
  jsonMode: 'json_object' | 'none';
  fetchImpl?: typeof fetch;
}

/** DeepSeek and any OpenAI-compatible endpoint (C-PROVIDERS). */
export function openAiCompatAdapter(opts: OpenAiCompatOptions): ProviderAdapter {
  const doFetch = opts.fetchImpl ?? fetch;
  return {
    id: opts.id,
    async complete(req: CompletionRequest, signal: AbortSignal): Promise<CompletionResult> {
      const started = Date.now();
      if (!opts.apiKey) throw new ProviderError('bad_key', 'no key');
      const body: Record<string, unknown> = {
        model: req.model,
        messages: [
          { role: 'system', content: req.system.stable + '\n\n' + (req.system.persona ?? '') },
          { role: 'user', content: req.user },
        ],
        stream: false,
      };
      if (opts.jsonMode === 'json_object') body.response_format = { type: 'json_object' };
      if (opts.sendMaxTokens !== null) body.max_tokens = opts.sendMaxTokens;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 120_000);
      const onAbort = () => controller.abort();
      signal.addEventListener('abort', onAbort, { once: true });
      try {
        const res = await doFetch(`${opts.baseUrl.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${opts.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        const text = await res.text();
        if (res.status === 401 || res.status === 403) throw new ProviderError('bad_key', scrub(`bad key (${res.status})`, opts.apiKey));
        if (res.status === 429) throw new ProviderError('rate_limit', 'rate limited');
        if (!res.ok) throw new ProviderError('invalid', scrub(`${res.status} ${text.slice(0, 300)}`, opts.apiKey));
        const json = JSON.parse(text) as {
          choices?: Array<{ message?: { content?: string | null }; finish_reason?: string }>;
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            prompt_cache_hit_tokens?: number;
            prompt_tokens_details?: { cached_tokens?: number };
            completion_tokens_details?: { reasoning_tokens?: number };
          };
          model?: string;
        };
        const choice = json.choices?.[0];
        return {
          text: choice?.message?.content ?? '',
          refusal: choice?.finish_reason === 'content_filter',
          model: json.model ?? req.model,
          latencyMs: Date.now() - started,
          usage: {
            inputTokens: json.usage?.prompt_tokens ?? 0,
            cachedInputTokens: json.usage?.prompt_cache_hit_tokens ?? json.usage?.prompt_tokens_details?.cached_tokens ?? 0,
            cacheWriteTokens: 0,
            outputTokens: json.usage?.completion_tokens ?? 0,
            reasoningTokens: json.usage?.completion_tokens_details?.reasoning_tokens ?? 0,
          },
        };
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        throw new ProviderError('network', scrub((err as Error).message, opts.apiKey));
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
      }
    },
  };
}
