import { useEffect, useState } from 'react';
import type { PresetId, SettingsView } from '@qh/contracts';
import { api, ApiError } from '../api/http.js';
import { PresetCards } from './PresetCards.js';

type Route = { provider: 'anthropic' | 'deepseek' | 'openai-compatible' | 'eco'; model: string };
type Routes = { smart: Route; fast: Route; bulk: Route };

const PROVIDERS: Array<Route['provider']> = ['anthropic', 'deepseek', 'openai-compatible', 'eco'];

export function SettingsPage() {
  const [view, setView] = useState<SettingsView | null>(null);
  const [preset, setPreset] = useState<PresetId>('rich');
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [routes, setRoutes] = useState<Routes | null>(null);
  const [cap, setCap] = useState('3');
  const [reserve, setReserve] = useState('20');
  const [maxFocal, setMaxFocal] = useState('6');
  const [maxActive, setMaxActive] = useState('18');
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
      })
      .catch((err: ApiError) => setError(err.message));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setBusy(true);
    try {
      const firstKey = Object.entries(keys).find(([, k]) => k.trim() !== '');
      const body: Record<string, unknown> = {
        ai: {
          preset,
          ...(preset === 'custom' && routes ? { routes } : {}),
          ...(firstKey ? { key: { provider: firstKey[0], apiKey: firstKey[1] } } : {}),
          budget: {
            dailyCapUsd: Number(cap),
            reservePct: Number(reserve),
            maxFocal: Number(maxFocal),
            maxActive: Number(maxActive),
          },
        },
      };
      const next = await api.put<SettingsView>('/settings', body);
      setView(next);
      setKeys({});
      setSaved(true);
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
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

  return (
    <section className="qh-panel wide" aria-labelledby="settings-title">
      <h1 id="settings-title">Settings</h1>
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
        <PresetCards value={preset} onChange={setPreset} keys={keys} onKey={setKeys} />

        <div className="qh-row">
          {(['anthropic', 'deepseek', 'openai-compatible'] as const).map((p) => {
            const k = view.keys[p];
            return (
              <div className="qh-field" key={p}>
                <label htmlFor={`stored-${p}`}>{p} key</label>
                <span id={`stored-${p}`} className="qh-hint">
                  {k.hasKey ? `•••• ${k.keyLast4 ?? ''}` : 'not set'}
                </span>
              </div>
            );
          })}
        </div>

        {preset === 'custom' && routes ? (
          <>
            <h2>Custom routes</h2>
            {(['smart', 'fast', 'bulk'] as const).map((tier) => (
              <div className="qh-row" key={tier}>
                <div className="qh-field">
                  <label htmlFor={`route-${tier}-provider`}>{tier} provider</label>
                  <select
                    id={`route-${tier}-provider`}
                    value={routes[tier].provider}
                    onChange={(e) =>
                      setRoutes({ ...routes, [tier]: { ...routes[tier], provider: e.target.value as Route['provider'] } })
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
                    type="text"
                    value={routes[tier].model}
                    onChange={(e) => setRoutes({ ...routes, [tier]: { ...routes[tier], model: e.target.value } })}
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
            <input id="cap" type="number" min="0" step="0.01" value={cap} onChange={(e) => setCap(e.target.value)} />
          </div>
          <div className="qh-field">
            <label htmlFor="reserve">Reserve for your conversations (%)</label>
            <input id="reserve" type="number" min="0" max="100" value={reserve} onChange={(e) => setReserve(e.target.value)} />
          </div>
          <div className="qh-field">
            <label htmlFor="maxFocal">Max focal minds</label>
            <input id="maxFocal" type="number" min="0" value={maxFocal} onChange={(e) => setMaxFocal(e.target.value)} />
          </div>
          <div className="qh-field">
            <label htmlFor="maxActive">Max active minds</label>
            <input id="maxActive" type="number" min="0" value={maxActive} onChange={(e) => setMaxActive(e.target.value)} />
          </div>
        </div>
        <p className="qh-hint">Prices are defaults: verify with your provider.</p>

        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save settings'}
        </button>
      </form>
    </section>
  );
}
