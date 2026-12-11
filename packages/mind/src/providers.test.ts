import { DEFAULT_SETTINGS, PRESETS, type Settings } from '@qh/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { anthropicAdapter } from './providers/anthropic.js';
import { openAiCompatAdapter } from './providers/openaiCompat.js';
import { completeValidated, makeAdapters } from './adapters.js';
import { toProviderJsonSchema } from './jsonSchema.js';
import { SCHEMAS } from './schemas.js';
import type { CompletionRequest } from './providers/types.js';
import { fakeAnthropic, fakeOpenAi, type Fake } from './test/fakeServers.js';

const KEY = 'test-key-SECRET9';

const req = (over: Partial<CompletionRequest> = {}): CompletionRequest => ({
  kind: 'PLAN',
  tier: 'fast',
  model: 'claude-haiku-5-5',
  system: { stable: 'You are a person in a stone-age valley.', persona: 'You are Ash.' },
  user: 'It is morning. Answer in JSON.',
  schemaName: 'PLAN',
  jsonSchema: toProviderJsonSchema(SCHEMAS.PLAN),
  effort: 'low',
  ...over,
});

const plan = {
  thought: 'Dig today.',
  intentions: [{ action: 'FORAGE', target: null, when: 'morning', why: 'hunger' }],
  prayer: null,
  prayerTo: null,
  idea: null,
  coin: [],
  tags: { mentionsCreator: false, stanceToCreator: 0, thinksOfCreator: false, signature: 'none', emotions: [] },
};

let fakes: Fake[] = [];
afterEach(async () => {
  await Promise.all(fakes.map((f) => f.close()));
  fakes = [];
});

function settingsWith(over: (s: Settings) => void): Settings {
  const s = structuredClone(DEFAULT_SETTINGS) as Settings;
  over(s);
  return s;
}

describe('P3.1 provider adapters', () => {
  it('sends the Opus request exactly as C-PROVIDERS says', async () => {
    const fake = await fakeAnthropic([{ text: JSON.stringify(plan) }]);
    fakes.push(fake);
    const adapter = anthropicAdapter({ apiKey: KEY, baseURL: fake.url });
    const out = await adapter.complete(req({ model: 'claude-opus-5-5', tier: 'smart', effort: 'medium' }), new AbortController().signal);
    expect(out.text).toContain('Dig today');

    const r = fake.requests[0]!;
    expect(r.method).toBe('POST');
    expect(r.path.startsWith('/v1/messages')).toBe(true);
    expect(String(r.headers['anthropic-beta'] ?? '')).toContain('server-side-fallback-2026-07-01');
    const body = r.body as Record<string, unknown>;
    expect(body.fallbacks).toBe('default');
    const oc = body.output_config as Record<string, unknown>;
    expect((oc.format as Record<string, unknown>).type).toBe('json_schema');
    expect(oc.effort).toBe('medium');
    const system = body.system as Array<Record<string, unknown>>;
    expect(system).toHaveLength(2);
    for (const block of system) expect((block.cache_control as Record<string, unknown>).type).toBe('ephemeral');
    expect(body.max_tokens).toBe(8000);
    for (const banned of ['temperature', 'top_p', 'top_k', 'thinking']) expect(body).not.toHaveProperty(banned);
    expect(out.usage).toEqual({ inputTokens: 12, cachedInputTokens: 3, cacheWriteTokens: 2, outputTokens: 5, reasoningTokens: 0 });
  });

  it('sends Haiku without betas or fallbacks', async () => {
    const fake = await fakeAnthropic([{ text: JSON.stringify(plan) }]);
    fakes.push(fake);
    const adapter = anthropicAdapter({ apiKey: KEY, baseURL: fake.url });
    await adapter.complete(req(), new AbortController().signal);
    const body = fake.requests[0]!.body as Record<string, unknown>;
    expect(body).not.toHaveProperty('fallbacks');
    expect((body as Record<string, unknown>).betas).toBeUndefined();
    expect(fake.requests[0]!.headers['anthropic-beta']).toBeUndefined();
    expect(body.max_tokens).toBe(8000);
  });

  it('reports a refusal and never repairs it', async () => {
    const fake = await fakeAnthropic([{ text: '', stop_reason: 'refusal' }]);
    fakes.push(fake);
    const adapter = anthropicAdapter({ apiKey: KEY, baseURL: fake.url });
    const res = await completeValidated({ adapter, req: req(), schemaName: 'PLAN', signal: new AbortController().signal });
    expect(res).toEqual({ ok: false, error: 'refusal' });
    expect(fake.requests).toHaveLength(1);
  });

  it('talks to DeepSeek without max_tokens and maps cache usage', async () => {
    const fake = await fakeOpenAi([{ text: JSON.stringify(plan) }]);
    fakes.push(fake);
    const adapter = openAiCompatAdapter({ id: 'deepseek', baseUrl: fake.url, apiKey: KEY, sendMaxTokens: null, jsonMode: 'json_object' });
    const out = await adapter.complete(req({ model: 'deepseek-flash', tier: 'bulk' }), new AbortController().signal);
    const r = fake.requests[0]!;
    expect(r.path).toBe('/chat/completions');
    expect(r.headers.authorization).toBe(`Bearer ${KEY}`);
    const body = r.body as Record<string, unknown>;
    expect((body.response_format as Record<string, unknown>).type).toBe('json_object');
    expect(body).not.toHaveProperty('max_tokens');
    const messages = body.messages as Array<{ role: string; content: string }>;
    expect(messages.map((m) => m.content).join(' ').toLowerCase()).toContain('json');
    expect(out.usage.cachedInputTokens).toBe(4);
    expect(out.usage.reasoningTokens).toBe(1);
  });

  it('honours jsonMode none and sendMaxTokens', async () => {
    const fake = await fakeOpenAi([{ text: JSON.stringify(plan) }]);
    fakes.push(fake);
    const adapter = openAiCompatAdapter({ id: 'openai-compatible', baseUrl: fake.url, apiKey: KEY, sendMaxTokens: 512, jsonMode: 'none' });
    await adapter.complete(req(), new AbortController().signal);
    const body = fake.requests[0]!.body as Record<string, unknown>;
    expect(body.response_format).toBeUndefined();
    expect(body.max_tokens).toBe(512);
  });

  it('repairs once: invalid then valid costs exactly two calls', async () => {
    const fake = await fakeAnthropic([{ text: 'not json at all' }, { text: JSON.stringify(plan) }]);
    fakes.push(fake);
    const adapter = anthropicAdapter({ apiKey: KEY, baseURL: fake.url });
    const res = await completeValidated({ adapter, req: req(), schemaName: 'PLAN', signal: new AbortController().signal });
    expect(res.ok).toBe(true);
    expect(fake.requests).toHaveLength(2);
  });

  it('gives up as invalid after exactly two calls', async () => {
    const fake = await fakeAnthropic([{ text: 'nope' }, { text: '{"thought": 5}' }]);
    fakes.push(fake);
    const adapter = anthropicAdapter({ apiKey: KEY, baseURL: fake.url });
    const res = await completeValidated({ adapter, req: req(), schemaName: 'PLAN', signal: new AbortController().signal });
    expect(res).toEqual({ ok: false, error: 'invalid' });
    expect(fake.requests).toHaveLength(2);
  });

  it('never throws on 200 malformed outputs', async () => {
    const inputs = [
      '', '{', '{}', '[]', 'null', '```json\n{}\n```', '{"thought": 1}', '{"thought":"x"}',
      'prefix {"thought":"x"} suffix', '{"intentions": "no"}', '{"thought":"x","intentions":[]}',
      '{"thought":"x","intentions":[{"action":"FLY","when":"morning","why":"y"}]}',
    ];
    for (let i = 0; i < 200; i++) {
      const text = inputs[i % inputs.length]!;
      const fake = await fakeAnthropic([{ text }, { text }]);
      fakes.push(fake);
      const adapter = anthropicAdapter({ apiKey: KEY, baseURL: fake.url });
      const res = await completeValidated({ adapter, req: req(), schemaName: 'PLAN', signal: new AbortController().signal });
      expect(res.ok === true || res.ok === false).toBe(true);
      await fake.close();
    }
  });

  it('never leaks the key', async () => {
    const fake = await fakeAnthropic([{ text: '', status: 401 }]);
    fakes.push(fake);
    const adapter = anthropicAdapter({ apiKey: KEY, baseURL: fake.url });
    await expect(adapter.complete(req(), new AbortController().signal)).rejects.toSatisfy((err: Error) => {
      expect(err.message).not.toContain('SECRET9');
      expect(err.message).toBeTruthy();
      return true;
    });
  });

  it('routes trio: smart and fast to Anthropic, bulk to DeepSeek', async () => {
    const anthropic = await fakeAnthropic([{ text: JSON.stringify(plan) }]);
    const deepseek = await fakeOpenAi([{ text: JSON.stringify(plan) }]);
    fakes.push(anthropic, deepseek);
    const settings = settingsWith((s) => {
      s.ai.routes = structuredClone(PRESETS.trio);
      s.ai.routes.smart = { provider: 'anthropic', model: 'claude-opus-5-5' };
      s.ai.routes.fast = { provider: 'anthropic', model: 'claude-haiku-5-5' };
      s.ai.routes.bulk = { provider: 'deepseek', model: 'deepseek-flash' };
    });
    const adapters = makeAdapters(settings, () => KEY, { baseURLs: { anthropic: anthropic.url, deepseek: deepseek.url } });
    await adapters.byTier.smart.complete(req({ model: 'claude-opus-5-5', tier: 'smart' }), new AbortController().signal);
    await adapters.byTier.fast.complete(req({ tier: 'fast' }), new AbortController().signal);
    await adapters.byTier.bulk.complete(req({ model: 'deepseek-flash', tier: 'bulk' }), new AbortController().signal);
    expect((anthropic.requests[0]!.body as Record<string, unknown>).model).toBe('claude-opus-5-5');
    expect((anthropic.requests[1]!.body as Record<string, unknown>).model).toBe('claude-haiku-5-5');
    expect(deepseek.requests).toHaveLength(1);
    expect(adapters.status.smart).toEqual({ provider: 'anthropic', model: 'claude-opus-5-5', status: 'ok' });
    expect(adapters.status.bulk).toEqual({ provider: 'deepseek', model: 'deepseek-flash', status: 'ok' });
  });

  it('falls back to Eco when a paid tier has no key', async () => {
    const anthropic = await fakeAnthropic([{ text: JSON.stringify(plan) }]);
    fakes.push(anthropic);
    const settings = settingsWith((s) => {
      s.ai.routes = structuredClone(PRESETS.trio);
      s.ai.routes.bulk = { provider: 'deepseek', model: 'deepseek-flash' };
    });
    const adapters = makeAdapters(settings, (p) => (p === 'anthropic' ? KEY : null), { baseURLs: { anthropic: anthropic.url } });
    expect(adapters.status.bulk.status).toBe('no_key');
    expect(adapters.byTier.bulk.id).toBe('eco');
    const res = await adapters.byTier.bulk.complete(req({ tier: 'bulk', model: '' }), new AbortController().signal);
    expect(res.refusal).toBe(false);
    expect(anthropic.requests).toHaveLength(0);
  });

  it('the provider JSON schema strips ranges and requires every key', () => {
    const js = toProviderJsonSchema(SCHEMAS.PLAN) as Record<string, unknown>;
    const text = JSON.stringify(js);
    for (const banned of ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems', 'maxItems', 'pattern', '$schema']) {
      // 'pattern' is also an enum value (the signature), so look for the key form.
      expect(text.includes(`"${banned}":`)).toBe(false);
    }
    expect(js.additionalProperties).toBe(false);
    expect(Array.isArray(js.required)).toBe(true);
  });
});
