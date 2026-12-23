import { roles } from './words.js';
import { Portrait } from './Portrait.js';
import { Followers } from './PanelPeople.js';
import { useEffect, useRef, useState } from 'react';
import type { AgeState, HumanView, HuntView } from '@qh/contracts';
import { api, ApiError } from '../api/http.js';
import { useFocusTrap } from './focusTrap.js';

/**
 * P7.1/P7.7 messenger mode: switch the address mode and choose one living
 * person as the age's messenger. The choice is irreversible: a second
 * selection is refused by the server (409) and the panel locks after one.
 */
export function MessengerPanel({
  worldId,
  humans,
  age,
  addressMode,
  onAddressMode,
  onAge,
  onClose,
}: {
  worldId: string;
  humans: HumanView[];
  age: AgeState | null;
  addressMode: 'anyone' | 'messenger';
  onAddressMode: (mode: 'anyone' | 'messenger') => void;
  onAge: (age: AgeState) => void;
  onClose: () => void;
}) {
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [hunts, setHunts] = useState<HuntView[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .get<HuntView[]>(`/worlds/${worldId}/hunts`)
        .then((list) => !cancelled && setHunts(list))
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 2000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [worldId]);
  const living = humans.filter((h) => h.alive);
  const pending = pendingId === null ? null : (living.find((h) => h.id === pendingId) ?? null);
  const messenger =
    age?.messengerId === null ? null : (living.find((h) => h.id === age?.messengerId) ?? null);
  const locked = age?.messengerId !== null && age?.messengerId !== undefined && age.endTick === null;

  async function chooseMode(mode: 'anyone' | 'messenger') {
    setError(null);
    try {
      setBusy(true);
      const next = await api.post<AgeState>(`/worlds/${worldId}/address-mode`, { mode });
      onAddressMode(mode);
      onAge(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change the address mode.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmSelection() {
    if (!pending) return;
    setError(null);
    try {
      setBusy(true);
      const next = await api.post<AgeState>(`/worlds/${worldId}/messenger`, { humanId: pending.id });
      onAge(next);
      setPendingId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That person cannot be the messenger.');
      setPendingId(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="qh-panel" data-testid="messenger-panel" aria-label="Messenger and ages">
      <header className="qh-panel-head">
        <h2>Messenger</h2>
        <button type="button" className="qh-small" onClick={onClose} aria-label="Close messenger">
          Close
        </button>
      </header>
      <div className="qh-messenger-modes" role="group" aria-label="Address mode">
        <button
          type="button"
          className={`qh-small ${addressMode === 'anyone' ? 'active' : ''}`}
          data-testid="address-mode-anyone"
          aria-pressed={addressMode === 'anyone'}
          disabled={busy}
          onClick={() => void chooseMode('anyone')}
        >
          Anyone may hear me
        </button>
        <button
          type="button"
          className={`qh-small ${addressMode === 'messenger' ? 'active' : ''}`}
          data-testid="address-mode-messenger"
          aria-pressed={addressMode === 'messenger'}
          disabled={busy}
          onClick={() => void chooseMode('messenger')}
        >
          Speak only through a messenger
        </button>
      </div>
      <p className="qh-sub" data-testid="age-state">
        Age {age ? age.index + 1 : 1}
        {messenger ? ` · messenger: ${messenger.name}` : ' · no messenger yet'}
      </p>
      {messenger && <Followers world={worldId} leader={messenger} people={living} />}
      <section aria-label="Hunts" data-testid="hunts-section">
        <h3>Hunt</h3>
        {hunts.length === 0 ? (
          <p className="qh-sub" data-testid="hunt-state" data-active="false">
            No hunt is underway. If a king sends searchers, their target will appear here.
          </p>
        ) : (
          <ul className="qh-hunts">
            {hunts.map((hunt) => (
              <li
                key={hunt.id}
                data-testid="hunt-state"
                data-active={hunt.active ? 'true' : 'false'}
                data-reason={hunt.reason ?? ''}
              >
                {hunt.active ? 'Hunt active: ' : 'Hunt ended: '}
                king {hunt.kingName ?? 'unknown'} searches for {hunt.targetName ?? 'someone'} ·{' '}
                {hunt.searcherCount} searchers
                {hunt.active ? '' : ` · reason ${hunt.reason ?? 'unknown'}`}
              </li>
            ))}
          </ul>
        )}
      </section>
      {locked ? (
        <p className="qh-sub" data-testid="messenger-locked">
          This age already has a messenger. The choice cannot be undone.
        </p>
      ) : null}
      {addressMode === 'messenger' ? (
        <>
          {living.length > 5 && (
            <input
              className="qh-candidate-search"
              type="search"
              aria-label="Find a candidate"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Find a candidate…"
            />
          )}
          <ul className="qh-messenger-list" aria-label="Choose a messenger">
            {living
              .filter((h) => living.length <= 5 || h.name.toLowerCase().includes(search.trim().toLowerCase()))
              .map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    className="qh-small qh-messenger-candidate"
                    data-testid={`messenger-candidate-${h.id}`}
                    title={`Select ${h.name} as messenger`}
                    disabled={busy || locked}
                    onClick={() => {
                      setError(null);
                      setPendingId(h.id);
                    }}
                  >
                    <Portrait person={h} size={48} />
                    <span>
                      <b>{h.name}</b>
                      <small>
                        Age {h.ageYears} · Faith {Math.round(h.faith)}%
                      </small>
                      <small>{h.roles.map((r) => roles[r]).join(', ')}</small>
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </>
      ) : (
        <p className="qh-sub">Switch to messenger mode to choose who carries your voice.</p>
      )}
      {error ? (
        <p className="qh-error" role="alert" data-testid="messenger-error">
          {error}
        </p>
      ) : null}
      {pending ? (
        <ConfirmMessengerDialog
          person={pending}
          busy={busy}
          onConfirm={() => void confirmSelection()}
          onCancel={() => setPendingId(null)}
        />
      ) : null}
    </section>
  );
}

function ConfirmMessengerDialog({
  person,
  busy,
  onConfirm,
  onCancel,
}: {
  person: HumanView;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { name } = person;
  const ref = useRef<HTMLDivElement | null>(null);
  useFocusTrap(ref, onCancel);
  return (
    <div
      ref={ref}
      className="qh-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Confirm messenger"
      data-testid="messenger-confirm"
    >
      <div className="qh-panel">
        <Portrait person={person} size={68} />
        <h2>Select {name} as messenger?</h2>
        <p className="qh-sub">Cannot be undone. Only {name} will hear you in this age.</p>
        <div className="qh-row">
          <button
            type="button"
            className="qh-small"
            data-testid="messenger-confirm-yes"
            disabled={busy}
            onClick={onConfirm}
          >
            Select {name} as messenger? · cannot be undone
          </button>
          <button
            type="button"
            className="qh-small"
            data-testid="messenger-confirm-no"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
