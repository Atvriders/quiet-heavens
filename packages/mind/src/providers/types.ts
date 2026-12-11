import type { MindKind, ProviderId, Tier } from '@qh/contracts';

export interface CompletionRequest {
  kind: MindKind;
  tier: Tier;
  model: string;
  system: { stable: string; persona: string | null };
  user: string;
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  effort: 'low' | 'medium';
}

export interface CompletionUsage {
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  reasoningTokens: number;
}

export interface CompletionResult {
  text: string;
  refusal: boolean;
  model: string;
  latencyMs: number;
  usage: CompletionUsage;
}

export interface ProviderAdapter {
  readonly id: ProviderId;
  complete(req: CompletionRequest, signal: AbortSignal): Promise<CompletionResult>;
}

export type ProviderStatus = 'ok' | 'bad_key' | 'rate_limit' | 'invalid' | 'network';

export class ProviderError extends Error {
  constructor(
    public status: ProviderStatus,
    message: string,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

/** Never let a key reach a message or a log line. */
export function scrub(text: string, key: string | null): string {
  let out = text
    .replace(/\bsk-[A-Za-z0-9_-]{8,}/g, '[redacted]')
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[redacted]');
  if (key && key.length >= 4) out = out.split(key).join('[redacted]');
  return out;
}
