import { SkyTitle } from './SkyTitle.js';
import { useState } from 'react';
import { DEFAULT_SETTINGS } from '@qh/contracts';
import { api, ApiError } from '../api/http.js';
import { useSession } from '../store/session.js';
import { PresetCards, requiredProviders, type PresetChoice } from './PresetCards.js';

const PASS_MIN = 10;

export function SetupWizard() {
  const [code, setCode] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [confirm, setConfirm] = useState('');
  const [preset, setPreset] = useState<PresetChoice>('eco');
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (passphrase.length < PASS_MIN) {
      setError(`Use at least ${PASS_MIN} characters.`);
      return;
    }
    if (passphrase !== confirm) {
      setError('The two passphrases do not match.');
      return;
    }
    setBusy(true);
    try {
      const keyList = Object.entries(keys).filter(([, v]) => v.trim() !== '');
      await api.post('/setup', {
        setupCode: code.trim(),
        passphrase,
        ai: {
          preset,
          ...(keyList.length ? { keys: Object.fromEntries(keyList) } : {}),
        },
      });
      await useSession.getState().refreshSetup();
      await useSession.getState().checkAuth();
    } catch (err) {
      const e2 = err as ApiError;
      setError(
        e2.code === 'bad_setup_code'
          ? 'That setup code is not right. It is in the container log.'
          : e2.message || 'Setup failed.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="qh-panel" aria-labelledby="setup-title">
      <SkyTitle id="setup-title">Wake the world</SkyTitle>
      <p className="qh-hint">
        Find the one-time setup code in the container log. On the Docker host, run{' '}
        <code>docker compose logs quiet-heavens | grep &quot;setup code&quot;</code>.
      </p>
      <form onSubmit={submit} noValidate>
        {error ? (
          <div className="qh-error" role="alert">
            {error}
          </div>
        ) : null}
        <div className="qh-field">
          <label htmlFor="setup-code">Setup code (see the container log)</label>
          <input
            id="setup-code"
            type="text"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="XXXX-XXXX"
            required
          />
        </div>
        <div className="qh-field">
          <label htmlFor="passphrase">Choose a passphrase (at least 10 characters)</label>
          <input
            id="passphrase"
            type="password"
            autoComplete="new-password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            required
          />
        </div>
        <div className="qh-field">
          <label htmlFor="passphrase-confirm">Repeat the passphrase</label>
          <input
            id="passphrase-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </div>

        <h2>How should minds think?</h2>
        <p>Eco works locally without a key. You can change this in Settings at any time.</p>
        <PresetCards setup value={preset} onChange={setPreset} prices={DEFAULT_SETTINGS.ai.prices} />
        {requiredProviders(preset).map((p) => (
          <div className="qh-field" key={p}>
            <label htmlFor={`setup-key-${p}`}>{p} key (write-only)</label>
            <input
              id={`setup-key-${p}`}
              data-testid={`setup-key-${p}`}
              type="password"
              autoComplete="off"
              value={keys[p] ?? ''}
              onChange={(e) => setKeys({ ...keys, [p]: e.target.value })}
            />
          </div>
        ))}

        <button type="submit" disabled={busy}>
          {busy ? 'Waking…' : 'Wake the world'}
        </button>
      </form>
    </section>
  );
}
