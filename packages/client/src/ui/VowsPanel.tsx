import { useState } from 'react';
import { WONDER_IDS, type AgeState, type WorldSummary } from '@qh/contracts';
import { api, ApiError } from '../api/http.js';

/**
 * C-INTERVENTIONS: the vows chosen at creation, shown in one place.
 * The two changeable vows (No wonders, World not people) and the address mode
 * are logged as vow changes in the Ledger.
 */
export function VowsPanel({
  worldId,
  world,
  addressMode,
  onWorld,
  onAddressMode,
  onAge,
  onClose,
}: {
  worldId: string;
  world: WorldSummary | null;
  addressMode: 'anyone' | 'messenger';
  onWorld: (world: WorldSummary) => void;
  onAddressMode: (mode: 'anyone' | 'messenger') => void;
  onAge: (age: AgeState) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noWonders = world?.vows.noWonders ?? true;
  const worldNotPeople = world?.vows.worldNotPeople ?? false;

  async function setVow(vow: 'noWonders' | 'worldNotPeople', value: boolean) {
    setError(null);
    setBusy(true);
    try {
      const next = await api.post<WorldSummary>(`/worlds/${worldId}/vows`, { vow, value });
      onWorld(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the vow.');
    } finally {
      setBusy(false);
    }
  }

  async function chooseMode(mode: 'anyone' | 'messenger') {
    setError(null);
    setBusy(true);
    try {
      const next = await api.post<AgeState>(`/worlds/${worldId}/address-mode`, { mode });
      onAddressMode(mode);
      onAge(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the address.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="qh-panel" data-testid="vows-panel" aria-label="The Vows">
      <header className="qh-panel-head">
        <h2>The Vows</h2>
        <button
          type="button"
          className="qh-small"
          data-testid="vows-close"
          onClick={onClose}
          aria-label="Close vows"
        >
          Close
        </button>
      </header>
      <p>These promises limit what you can do. Your people still decide how to respond.</p>
      <ul className="qh-vows">
        <li>
          <strong>Words only.</strong> You act only by text.
        </li>
        <li>
          <strong>Their minds are theirs.</strong> You can ask someone to act. They decide whether to listen.
        </li>
        <li>
          <strong>The open Ledger.</strong> Every act stays in the Ledger.
        </li>
        <li>
          <label className="qh-check">
            <input
              type="checkbox"
              data-testid="vow-no-wonders"
              checked={noWonders}
              disabled={busy}
              onChange={(e) => void setVow('noWonders', e.target.checked)}
            />{' '}
            No wonders. While you keep this vow, all {WONDER_IDS.length} wonders are unavailable.
          </label>
          {!noWonders ? (
            <p className="qh-hint" data-testid="vow-broken">
              You broke this vow. The Ledger records when you did.
            </p>
          ) : null}
        </li>
        <li>
          <label className="qh-check">
            <input
              type="checkbox"
              data-testid="vow-world-not-people"
              title="You can change the weather but cannot heal a person directly."
              checked={worldNotPeople}
              disabled={busy}
              onChange={(e) => void setVow('worldNotPeople', e.target.checked)}
            />{' '}
            World, not people. You may change the world, never a person.
          </label>
        </li>
        <li>
          <strong>Address.</strong>{' '}
          <button
            type="button"
            className={`qh-small ${addressMode === 'anyone' ? 'active' : ''}`}
            data-testid="vow-address-anyone"
            aria-pressed={addressMode === 'anyone'}
            disabled={busy}
            onClick={() => void chooseMode('anyone')}
          >
            Anyone
          </button>{' '}
          <button
            type="button"
            className={`qh-small ${addressMode === 'messenger' ? 'active' : ''}`}
            data-testid="vow-address-messenger"
            aria-pressed={addressMode === 'messenger'}
            disabled={busy}
            onClick={() => void chooseMode('messenger')}
          >
            One messenger per age
          </button>
        </li>
        <li>
          <strong>Creation window.</strong> People may be made until the first birth.
        </li>
      </ul>
      {error ? (
        <p className="qh-error" role="alert" data-testid="vows-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
