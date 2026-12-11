import type { AiSettingsInput, PresetId, ProviderId, Settings, Tier, TierRoute } from '@qh/contracts';
import { SCHEMAS, type SchemaName } from './schemas.js';
import { anthropicAdapter } from './providers/anthropic.js';
import { openAiCompatAdapter } from './providers/openaiCompat.js';
import { ecoAdapter } from './providers/Eco.js';
import type { CompletionRequest, ProviderAdapter } from './providers/types.js';
import { validateWithRepair, type PostCheckContext } from './validate.js';

export type DecryptKey = (provider: ProviderId) => string | null;

export interface RouteStatus {
  provider: ProviderId;
  model: string;
  status: 'ok' | 'no_key' | 'eco';
}

export interface Adapters {
  byTier: Record<Tier, ProviderAdapter>;
  status: Record<Tier, RouteStatus>;
}

const ECO_MODEL = 'eco';

export function isPaid(provider: ProviderId): boolean {
  return provider !== 'eco';
}

/**
 * One adapter per tier, from settings.ai.routes (C-PROVIDERS). A tier whose
 * provider has no working key is served by Eco, never by another provider.
 */
export function makeAdapters(settings: Pick<Settings, 'ai'>, decryptKey: DecryptKey, opts: { baseURLs?: Partial<Record<ProviderId, string>> } = {}): Adapters {
  const eco = ecoAdapter();
  const byTier = {} as Record<Tier, ProviderAdapter>;
  const status = {} as Record<Tier, RouteStatus>;
  for (const tier of ['smart', 'fast', 'bulk'] as Tier[]) {
    const route: TierRoute = settings.ai.routes[tier];
    if (route.provider === 'eco') {
      byTier[tier] = eco;
      status[tier] = { provider: 'eco', model: ECO_MODEL, status: 'eco' };
      continue;
    }
    const key = decryptKey(route.provider);
    if (!key) {
      byTier[tier] = eco;
      status[tier] = { provider: route.provider, model: route.model, status: 'no_key' };
      continue;
    }
    if (route.provider === 'anthropic') {
      byTier[tier] = anthropicAdapter({ apiKey: key, baseURL: opts.baseURLs?.anthropic });
      status[tier] = { provider: 'anthropic', model: route.model, status: 'ok' };
      continue;
    }
    const endpoint = route.provider === 'deepseek' ? settings.ai.endpoints.deepseek.baseUrl : settings.ai.endpoints.openaiCompatible.baseUrl;
    byTier[tier] = openAiCompatAdapter({
      id: route.provider,
      baseUrl: opts.baseURLs?.[route.provider] ?? endpoint,
      apiKey: key,
      sendMaxTokens: route.provider === 'deepseek' ? null : settings.ai.endpoints.openaiCompatible.sendMaxTokens,
      jsonMode: route.provider === 'deepseek' ? 'json_object' : settings.ai.endpoints.openaiCompatible.jsonMode,
    });
    status[tier] = { provider: route.provider, model: route.model, status: 'ok' };
  }
  return { byTier, status };
}

export function isPresetId(v: string): v is PresetId {
  return ['rich', 'balanced', 'deepseek', 'trio', 'eco', 'custom'].includes(v);
}

export type { AiSettingsInput };

export interface CompleteValidatedArgs {
  adapter: ProviderAdapter;
  req: CompletionRequest;
  schemaName: SchemaName;
  signal: AbortSignal;
  ctx?: PostCheckContext;
}

/**
 * One completion plus one repair attempt (P-REPAIR). Returns the validated
 * value, or an error the caller turns into a template result.
 */
export async function completeValidated(args: CompleteValidatedArgs): Promise<{ ok: true; value: unknown } | { ok: false; error: 'refusal' | 'invalid' }> {
  const schema = SCHEMAS[args.schemaName];
  const first = await args.adapter.complete(args.req, args.signal);
  return validateWithRepair(first, {
    schema,
    schemaName: args.schemaName,
    ctx: args.ctx,
    repair: async (bad) => {
      const repaired = await args.adapter.complete(
        {
          ...args.req,
          user: `${args.req.user}\n\nYour previous answer was not valid JSON for the schema (${bad.slice(0, 400)}). Answer again with JSON only.`,
        },
        args.signal,
      );
      return repaired.text;
    },
  });
}

export { ecoAdapter, anthropicAdapter, openAiCompatAdapter };
