import { SkyTitle } from './SkyTitle.js';
import { useState } from 'react';
import { api, ApiError } from '../api/http.js';
import { useSession } from '../store/session.js';

export function Login() {
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await api.post('/auth/login', { passphrase });
      await useSession.getState().checkAuth();
    } catch (err) {
      const e2 = err as ApiError;
      setError(e2.status === 429 ? 'Too many attempts. Wait ten minutes.' : 'That is not the passphrase.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="qh-panel" aria-labelledby="login-title" style={{ maxWidth: 460 }}>
      <SkyTitle id="login-title">Return to the heavens</SkyTitle>
      <form onSubmit={submit} noValidate>
        {error ? (
          <div className="qh-error" role="alert">
            {error}
          </div>
        ) : null}
        <div className="qh-field">
          <label htmlFor="login-passphrase">Passphrase</label>
          <input
            id="login-passphrase"
            type="password"
            autoComplete="current-password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            required
          />
        </div>
        <button type="submit" disabled={busy}>
          {busy ? 'Opening…' : 'Enter'}
        </button>
      </form>
    </section>
  );
}
