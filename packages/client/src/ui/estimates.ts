import { PRESETS, type ModelPrice, type PresetId, type Routes } from '@qh/contracts';

/** C-SETTINGS shares; replaced by measured shares once a world runs (P4+). */
export const TIER_SHARES = { smart: 0.02, fast: 0.55, bulk: 0.43 } as const;
const TOKENS = { cached: 2000, input: 1000, output: 700 };

/**
 * C-SETTINGS cost estimate: per tier, share × 30 requests/min ×
 * (2,000 cached + 1,000 uncached input + 700 output tokens) at that model's
 * prices, summed and expressed per hour. Eco tiers cost nothing.
 */
export function estimatePerHour(routes: Routes, prices: Record<string, ModelPrice>): number {
  let total = 0;
  for (const tier of ['smart', 'fast', 'bulk'] as const) {
    const route = routes[tier];
    if (route.provider === 'eco') continue;
    const price = prices[route.model];
    if (!price) continue;
    const perRequest =
      (TOKENS.cached * price.cachedInPerM + TOKENS.input * price.inPerM + TOKENS.output * price.outPerM) / 1e6;
    total += TIER_SHARES[tier] * 30 * 60 * perRequest;
  }
  return total;
}

export function presetEstimate(preset: Exclude<PresetId, 'custom'>, prices: Record<string, ModelPrice>): number {
  return estimatePerHour(PRESETS[preset], prices);
}

export function dollars(usd: number): string {
  if (usd <= 0) return '$0';
  if (usd < 1) return `$${usd.toFixed(2)}`;
  return `$${usd.toFixed(2)}`;
}
