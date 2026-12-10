import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, PRESETS, SettingsSchema } from './settings.js';

describe('settings', () => {
  it('SettingsSchema.parse(DEFAULT_SETTINGS) succeeds', () => {
    const parsed = SettingsSchema.parse(DEFAULT_SETTINGS);
    expect(parsed.ai.preset).toBe('rich');
  });

  it('every default model id in the presets has a price entry', () => {
    for (const routes of Object.values(PRESETS)) {
      for (const route of Object.values(routes)) {
        if (route.provider === 'eco') continue;
        expect(DEFAULT_SETTINGS.ai.prices[route.model], route.model).toBeDefined();
      }
    }
  });

  it('the default provider is anthropic and both anthropic models are claude-opus-5-5', () => {
    const routes = DEFAULT_SETTINGS.ai.routes;
    expect(Object.values(routes).every((r) => r.provider === 'anthropic')).toBe(true);
    expect(routes.smart.model).toBe('claude-opus-5-5');
    expect(routes.fast.model).toBe('claude-opus-5-5');
    expect(routes.bulk.model).toBe('claude-opus-5-5');
    expect(DEFAULT_SETTINGS.ai.preset).toBe('rich');
  });

  it('balanced routes conversation through Opus and everyday thinking through Haiku', () => {
    expect(PRESETS.balanced.smart.model).toBe('claude-opus-5-5');
    expect(PRESETS.balanced.fast.model).toBe('claude-haiku-5-5');
    expect(PRESETS.balanced.bulk.model).toBe('claude-haiku-5-5');
  });

  it('trio uses all three providers', () => {
    expect(PRESETS.trio.smart.provider).toBe('anthropic');
    expect(PRESETS.trio.fast.model).toBe('claude-haiku-5-5');
    expect(PRESETS.trio.bulk.provider).toBe('deepseek');
  });

  it('eco has no paid provider anywhere', () => {
    for (const route of Object.values(PRESETS.eco)) expect(route.provider).toBe('eco');
  });

  it('the budget defaults match the contract', () => {
    expect(DEFAULT_SETTINGS.ai.budget).toEqual({
      dailyCapUsd: 3, reservePct: 20, maxConcurrent: 8, maxRequestsPerMinute: 60, maxFocal: 6, maxActive: 18,
    });
  });
});
