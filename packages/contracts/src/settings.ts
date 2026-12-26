import { z } from 'zod';
import type { Tier } from './mind.js';

export type ProviderId = 'anthropic' | 'deepseek' | 'openai-compatible' | 'eco';
export type PaidProviderId = Exclude<ProviderId, 'eco'>;
export type PresetId = 'rich' | 'balanced' | 'deepseek' | 'trio' | 'eco' | 'custom';
export interface TierRoute { provider: ProviderId; model: string } // model '' for eco
export type Routes = Record<Tier, TierRoute>;                       // Tier from ./mind.js
export interface ModelPrice { inPerM: number; cachedInPerM: number; cacheWritePerM: number; outPerM: number }

const OPUS: TierRoute = { provider: 'anthropic', model: 'claude-opus-5-5' };
const HAIKU: TierRoute = { provider: 'anthropic', model: 'claude-haiku-5-5' };
const DS_PRO: TierRoute = { provider: 'deepseek', model: 'deepseek-v4-pro' };
const DS_FLASH: TierRoute = { provider: 'deepseek', model: 'deepseek-flash' };
const ECO: TierRoute = { provider: 'eco', model: '' };
export const PRESETS: Record<Exclude<PresetId, 'custom'>, Routes> = {
  rich: { smart: OPUS, fast: OPUS, bulk: OPUS },               // Claude Opus 5.5 everywhere
  balanced: { smart: OPUS, fast: HAIKU, bulk: HAIKU },         // Opus 5.5 talks with you, Haiku 5.5 does everyday thinking
  deepseek: { smart: DS_PRO, fast: DS_FLASH, bulk: DS_FLASH }, // DeepSeek only
  trio: { smart: OPUS, fast: HAIKU, bulk: DS_FLASH },          // all three at once
  eco: { smart: ECO, fast: ECO, bulk: ECO },                   // no AI API at all (C-ECO)
};
export interface AiSettingsInput {                // body.ai of POST /api/setup
  preset: PresetId;
  routes?: Routes;                                // required when preset = 'custom'
  keys?: Partial<Record<PaidProviderId, string>>; // write-only
  deepseekBaseUrl?: string;
  openaiCompatible?: { baseUrl: string; jsonMode: 'json_object' | 'none'; sendMaxTokens: number | null };
}
export interface Settings {
  ai: {
    preset: PresetId;
    routes: Routes;                               // PRESETS[preset] unless 'custom'
    endpoints: { deepseek: { baseUrl: string };
                 openaiCompatible: { baseUrl: string; jsonMode: 'json_object' | 'none'; sendMaxTokens: number | null } };
    budget: { dailyCapUsd: number; reservePct: number; maxConcurrent: number; maxRequestsPerMinute: number; maxFocal: number; maxActive: number };
    prices: Record<string, ModelPrice>;           // key = model id
    eco: { everyoneFocal: boolean; typingDelay: boolean };
  };
  network: { trustProxy: boolean; trustedProxies: string[]; allowedOrigins: string[] };
  ui: { autoPause: Record<'prayer' | 'birth' | 'death' | 'discovery' | 'whisper' | 'split' | 'follower' | 'awareness' | 'flood', boolean>;
        showThoughts: boolean; translate: boolean; reducedMotion: boolean };
}
export const DEFAULT_SETTINGS: Settings = {
  ai: {
    preset: 'rich',
    routes: PRESETS.rich,
    endpoints: { deepseek: { baseUrl: 'https://api.deepseek.com' },
                 openaiCompatible: { baseUrl: 'http://localhost:11434/v1', jsonMode: 'json_object', sendMaxTokens: null } },
    budget: { dailyCapUsd: 3, reservePct: 20, maxConcurrent: 8, maxRequestsPerMinute: 60, maxFocal: 6, maxActive: 18 },
    prices: {
      'claude-opus-5-5': { inPerM: 4, cachedInPerM: 0.2, cacheWritePerM: 5, outPerM: 20 },
      'claude-sonnet-5-5': { inPerM: 2, cachedInPerM: 0.1, cacheWritePerM: 2.5, outPerM: 10 },
      'claude-haiku-5-5': { inPerM: 0.1, cachedInPerM: 0.01, cacheWritePerM: 0.125, outPerM: 0.5 },
      'deepseek-flash': { inPerM: 0.14, cachedInPerM: 0.0028, cacheWritePerM: 0.14, outPerM: 0.28 },
      'deepseek-v4-pro': { inPerM: 0.435, cachedInPerM: 0.003625, cacheWritePerM: 0.435, outPerM: 0.87 },
    },
    eco: { everyoneFocal: true, typingDelay: true },
  },
  network: { trustProxy: false, trustedProxies: [], allowedOrigins: [] },
  ui: { autoPause: { prayer: true, birth: false, death: true, discovery: true, whisper: true, split: true, follower: true, awareness: true, flood: true },
        showThoughts: true, translate: true, reducedMotion: false },
};

const ModelPriceSchema = z.object({
  inPerM: z.number(),
  cachedInPerM: z.number(),
  cacheWritePerM: z.number(),
  outPerM: z.number(),
});
const TierRouteSchema = z.object({
  provider: z.enum(['anthropic', 'deepseek', 'openai-compatible', 'eco']),
  model: z.string(),
});
const RoutesSchema = z.object({ smart: TierRouteSchema, fast: TierRouteSchema, bulk: TierRouteSchema });

export const SettingsSchema = z.object({
  ai: z.object({
    preset: z.enum(['rich', 'balanced', 'deepseek', 'trio', 'eco', 'custom']),
    routes: RoutesSchema,
    endpoints: z.object({
      deepseek: z.object({ baseUrl: z.string() }),
      openaiCompatible: z.object({
        baseUrl: z.string(),
        jsonMode: z.enum(['json_object', 'none']),
        sendMaxTokens: z.number().int().nullable(),
      }),
    }),
    budget: z.object({
      dailyCapUsd: z.number(),
      reservePct: z.number(),
      maxConcurrent: z.number().int(),
      maxRequestsPerMinute: z.number().int(),
      maxFocal: z.number().int(),
      maxActive: z.number().int(),
    }),
    prices: z.record(z.string(), ModelPriceSchema),
    eco: z.object({ everyoneFocal: z.boolean(), typingDelay: z.boolean() }),
  }),
  network: z.object({
    trustProxy: z.boolean(),
    trustedProxies: z.array(z.string()),
    allowedOrigins: z.array(z.string()),
  }),
  ui: z.object({
    autoPause: z.object({
      prayer: z.boolean(), birth: z.boolean(), death: z.boolean(), discovery: z.boolean(),
      whisper: z.boolean(), split: z.boolean(), follower: z.boolean(), awareness: z.boolean(), flood: z.boolean(),
    }),
    showThoughts: z.boolean(),
    translate: z.boolean(),
    reducedMotion: z.boolean(),
  }),
});
export type SettingsParsed = z.infer<typeof SettingsSchema>;
