import { SkyTitle } from './SkyTitle.js';
import { useEffect, useState } from 'react';
import { PRESETS, type PauseTrigger, type PresetId, type SettingsView } from '@qh/contracts';
import { api, ApiError } from '../api/http.js';
import { PresetCards, requiredProviders } from './PresetCards.js';

type Route = { provider: 'anthropic' | 'deepseek' | 'openai-compatible' | 'eco'; model: string };
type Routes = { smart: Route; fast: Route; bulk: Route };

const PROVIDERS: Array<Route['provider']> = ['anthropic', 'deepseek', 'openai-compatible', 'eco'];
const KEY_LABEL: Record<string, string> = {
  anthropic: 'Anthropic key',
  deepseek: 'DeepSeek key',
  'openai-compatible': 'OpenAI-compatible key',
};
const TIERS = ['smart', 'fast', 'bulk'] as const;
/** C-PAGE-R4 §3: what can stop the world, most important first. */
const PAUSES: ReadonlyArray<[PauseTrigger, string]> = [
  ['prayer', 'Somebody prays to you'],
  ['death', 'Somebody dies (among more than 20 people, only somebody who leads)'],
  ['split', 'People leave to live on their own'],
  ['awareness', 'Somebody comes closer than anyone to believing that the world was made'],
  ['follower', 'Your messenger gains followers (the first three, then the 10th, 25th, 50th…)'],
  ['whisper', 'Somebody hears the Murmur (at most once in 30 days)'],
  ['discovery', 'Somebody discovers what nobody else alive knows'],
  ['birth', 'A child is born'],
  ['flood', 'The great water begins to rise, or has gone'],
];

function splitList(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function SettingsPage() {
  const [view, setView] = useState<SettingsView | null>(null);
  const [preset, setPreset] = useState<PresetId>('rich');
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [routes, setRoutes] = useState<Routes | null>(null);
  const [cap, setCap] = useState('3');
  const [reserve, setReserve] = useState('20');
  const [maxFocal, setMaxFocal] = useState('6');
  const [maxActive, setMaxActive] = useState('18');
  const [everyoneFocal, setEveryoneFocal] = useState(true);
  const [typingDelay, setTypingDelay] = useState(true);
  const [autoPause, setAutoPause] = useState<Partial<Record<PauseTrigger, boolean>>>({});
  const [trustProxy, setTrustProxy] = useState(false);
  const [trustedProxies, setTrustedProxies] = useState('');
  const [allowedOrigins, setAllowedOrigins] = useState('');
  const [tests, setTests] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .get<SettingsView>('/settings')
      .then((v) => {
        setView(v);
        setPreset(v.ai.preset);
        setRoutes(v.ai.routes as Routes);
        setCap(String(v.ai.budget.dailyCapUsd));
        setReserve(String(v.ai.budget.reservePct));
        setMaxFocal(String(v.ai.budget.maxFocal));
        setMaxActive(String(v.ai.budget.maxActive));
        setEveryoneFocal(v.ai.eco.everyoneFocal);
        setTypingDelay(v.ai.eco.typingDelay);
        setAutoPause(v.ui.autoPause);
        setTrustProxy(v.network.trustProxy);
        setTrustedProxies(v.network.trustedProxies.join(', '));
        setAllowedOrigins(v.network.allowedOrigins.join(', '));
      })
      .catch((err: ApiError) => setError(err.message));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        ai: {
          preset,
          ...(preset === 'custom' && routes ? { routes } : {}),
          eco: { everyoneFocal, typingDelay },
          budget: {
            dailyCapUsd: Number(cap),
            reservePct: Number(reserve),
            maxFocal: Number(maxFocal),
            maxActive: Number(maxActive),
          },
        },
        ui: { autoPause },
        network: {
          trustProxy,
          trustedProxies: splitList(trustedProxies),
          allowedOrigins: splitList(allowedOrigins),
        },
      };
      let next = await api.put<SettingsView>('/settings', body);
      // Keys are write-only and one per request; Trio saves both in turn.
      for (const [provider, apiKey] of Object.entries(keys)) {
        if (!apiKey.trim()) continue;
        next = await api.put<SettingsView>('/settings', { ai: { key: { provider, apiKey } } });
      }
      setView(next);
      setKeys({});
      setSaved(true);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function test(tier: 'smart' | 'fast' | 'bulk') {
    setTests((t) => ({ ...t, [tier]: 'testing…' }));
    try {
      const res = await api.post<{ ok: boolean; model: string; latencyMs: number; error?: string }>(
        '/settings/test-provider',
        { tier: tier === 'bulk' ? 'fast' : tier },
      );
      setTests((t) => ({
        ...t,
        [tier]: res.ok
          ? `ok — ${res.model} (${Math.round(res.latencyMs)} ms)`
          : `failed — ${res.error ?? 'unknown'}`,
      }));
    } catch (err) {
      setTests((t) => ({ ...t, [tier]: `failed — ${(err as ApiError).message}` }));
    }
  }

  if (!view) {
    return (
      <section className="qh-panel wide">
        <h1>Settings</h1>
        {error ? <div className="qh-error">{error}</div> : <p className="qh-hint">Loading…</p>}
      </section>
    );
  }

  const providers = requiredProviders(preset);
  const activeRoutes = preset === 'custom' ? routes : (PRESETS[preset] as Routes);

  return (
    <section className="qh-panel wide" aria-labelledby="settings-title">
      <SkyTitle id="settings-title">Settings</SkyTitle>
      <form onSubmit={save}>
        {error ? (
          <div className="qh-error" role="alert">
            {error}
          </div>
        ) : null}
        {saved ? (
          <p className="qh-ok" role="status">
            Saved.
          </p>
        ) : null}

        <h2>AI presets</h2>
        <PresetCards value={preset} onChange={setPreset} prices={view.ai.prices} customRoutes={routes} />
        <p className="qh-hint">
          Prices are defaults: verify with your provider. DeepSeek charges double at peak hours.
        </p>

        <h2>Keys</h2>
        <p className="qh-hint">
          Keys are write-only: they are never shown again, only their last four characters.
        </p>
        <div className="qh-row">
          {providers.map((p) => {
            const stored = view.keys[p];
            return (
              <div className="qh-field" key={p}>
                <label htmlFor={`key-${p}`}>{KEY_LABEL[p] ?? `${p} key`}</label>
                <input
                  id={`key-${p}`}
                  data-testid={`key-${p}`}
                  type="password"
                  autoComplete="off"
                  value={keys[p] ?? ''}
                  onChange={(e) => setKeys({ ...keys, [p]: e.target.value })}
                />
                <span className="qh-hint" data-testid={`stored-${p}`}>
                  {stored.hasKey ? `•••• ${stored.keyLast4 ?? ''}` : 'not set'}
                </span>
              </div>
            );
          })}
        </div>

        {preset === 'custom' && routes ? (
          <>
            <h2>Custom routes</h2>
            {TIERS.map((tier) => (
              <div className="qh-row" key={tier}>
                <div className="qh-field">
                  <label htmlFor={`route-${tier}-provider`}>{tier} provider</label>
                  <select
                    id={`route-${tier}-provider`}
                    data-testid={`route-${tier}-provider`}
                    value={routes[tier].provider}
                    onChange={(e) =>
                      setRoutes({
                        ...routes,
                        [tier]: { ...routes[tier], provider: e.target.value as Route['provider'] },
                      })
                    }
                  >
                    {PROVIDERS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="qh-field">
                  <label htmlFor={`route-${tier}-model`}>{tier} model</label>
                  <input
                    id={`route-${tier}-model`}
                    data-testid={`route-${tier}-model`}
                    type="text"
                    value={routes[tier].model}
                    onChange={(e) =>
                      setRoutes({ ...routes, [tier]: { ...routes[tier], model: e.target.value } })
                    }
                  />
                </div>
              </div>
            ))}
          </>
        ) : null}

        <h2>Budget</h2>
        <div className="qh-row">
          <div className="qh-field">
            <label htmlFor="cap">Daily cap (USD)</label>
            <input
              id="cap"
              type="number"
              min="0"
              step="0.01"
              value={cap}
              onChange={(e) => setCap(e.target.value)}
            />
          </div>
          <div className="qh-field">
            <label htmlFor="reserve">Reserve for your conversations (%)</label>
            <input
              id="reserve"
              type="number"
              min="0"
              max="100"
              value={reserve}
              onChange={(e) => setReserve(e.target.value)}
            />
          </div>
          <div className="qh-field">
            <label htmlFor="maxFocal">Max focal minds</label>
            <input
              id="maxFocal"
              type="number"
              min="0"
              value={maxFocal}
              onChange={(e) => setMaxFocal(e.target.value)}
            />
          </div>
          <div className="qh-field">
            <label htmlFor="maxActive">Max active minds</label>
            <input
              id="maxActive"
              type="number"
              min="0"
              value={maxActive}
              onChange={(e) => setMaxActive(e.target.value)}
            />
          </div>
        </div>

        <h2>Eco</h2>
        <label className="qh-check">
          <input
            type="checkbox"
            data-testid="eco-everyone-focal"
            checked={everyoneFocal}
            onChange={(e) => setEveryoneFocal(e.target.checked)}
          />{' '}
          Give everyone frequent thoughts in Eco
        </label>
        <label className="qh-check">
          <input
            type="checkbox"
            data-testid="eco-typing-delay"
            checked={typingDelay}
            onChange={(e) => setTypingDelay(e.target.checked)}
          />{' '}
          Typing delay before a reply
        </label>

        <h2>When the game pauses by itself</h2>
        <p className="qh-hint">The world stops for the things you choose here, and tells you why.</p>
        {PAUSES.map(([trigger, label]) => (
          <label className="qh-check" key={trigger}>
            <input
              type="checkbox"
              data-testid={`autopause-${trigger}`}
              checked={autoPause[trigger] ?? false}
              onChange={(e) => setAutoPause({ ...autoPause, [trigger]: e.target.checked })}
            />{' '}
            {label}
          </label>
        ))}

        <h2>Network</h2>
        <p className="qh-hint">
          Behind a reverse proxy or tunnel, trust the proxy and allow the public origin you open the game
          from.
        </p>
        <label className="qh-check">
          <input
            type="checkbox"
            data-testid="net-trust-proxy"
            checked={trustProxy}
            onChange={(e) => setTrustProxy(e.target.checked)}
          />{' '}
          Trust proxy (forwarded HTTPS and client address)
        </label>
        <div className="qh-row">
          <div className="qh-field">
            <label htmlFor="trusted-proxies">Trusted proxy addresses</label>
            <input
              id="trusted-proxies"
              data-testid="net-trusted-proxies"
              type="text"
              placeholder="203.0.113.10"
              value={trustedProxies}
              onChange={(e) => setTrustedProxies(e.target.value)}
            />
          </div>
          <div className="qh-field">
            <label htmlFor="allowed-origins">Allowed origins</label>
            <input
              id="allowed-origins"
              data-testid="net-allowed-origins"
              type="text"
              placeholder="https://your-domain.example"
              value={allowedOrigins}
              onChange={(e) => setAllowedOrigins(e.target.value)}
            />
          </div>
        </div>

        <h2>Test connection</h2>
        <div className="qh-row">
          {TIERS.filter((t) => activeRoutes?.[t]?.provider !== 'eco').length === 0 ? (
            <div className="qh-field">
              <button
                type="button"
                className="qh-small"
                data-testid="test-provider-fast"
                onClick={() => void test('fast')}
              >
                Test connection
              </button>
              <span className="qh-hint" data-testid="test-result-fast">
                {tests.fast ?? ''}
              </span>
            </div>
          ) : (
            TIERS.map((tier) => (
              <div className="qh-field" key={tier}>
                <button
                  type="button"
                  className="qh-small"
                  data-testid={`test-provider-${tier}`}
                  onClick={() => void test(tier)}
                >
                  Test {tier}
                </button>
                <span className="qh-hint" data-testid={`test-result-${tier}`}>
                  {tests[tier] ?? ''}
                </span>
              </div>
            ))
          )}
        </div>

        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save settings'}
        </button>
      </form>
    </section>
  );
}
