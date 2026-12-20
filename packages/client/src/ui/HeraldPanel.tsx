import { useState } from 'react';
import type { HeraldView, HumanView } from '@qh/contracts';
import { api } from '../api/http.js';

/** ext: r3 C-HERALD: make the Herald and give one idea for tonight. */
export function HeraldPanel({
  worldId,
  humans,
  herald,
  onHerald,
  onClose,
}: {
  worldId: string;
  humans: HumanView[];
  herald: HeraldView | null;
  onHerald: (view: HeraldView) => void;
  onClose: () => void;
}) {
  const living = humans.filter((h) => h.alive);
  const [targetId, setTargetId] = useState<number>(living[0]?.id ?? 0);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const created = herald?.created ?? false;
  const pending = herald?.pending ?? null;
  const last = herald?.last ?? null;
  const who = (id: number) => humans.find((h) => h.id === id)?.name ?? `person ${id}`;

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const view = await api.post<HeraldView>(`/worlds/${worldId}/herald`, {});
      onHerald(view);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const view = await api.post<HeraldView>(`/worlds/${worldId}/herald`, { targetId, text });
      onHerald(view);
      setText('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="qh-panel qh-herald-panel" data-testid="herald-panel" aria-label="The Herald">
      <header className="qh-panel-head">
        <h2>The Herald</h2>
        <button
          type="button"
          className="qh-small"
          data-testid="herald-close"
          onClick={onClose}
          aria-label="Close Herald"
        >
          Close
        </button>
      </header>
      {!created ? (
        <>
          <p className="qh-hint">
            A Herald carries one idea a night to one sleeping mind. It can only be made where
            wonders are allowed.
          </p>
          <button
            type="button"
            data-testid="create-herald"
            disabled={busy}
            onClick={() => void create()}
          >
            Make the Herald
          </button>
        </>
      ) : (
        <>
          <p className="qh-hint" data-testid="herald-created">
            The Herald is listening.
          </p>
          {pending ? (
            <p className="qh-hint" data-testid="herald-pending">
              For {who(pending.targetId)} at 22:00: “{pending.text}”
            </p>
          ) : (
            <div className="qh-field">
              <label htmlFor="herald-target">Who receives the idea</label>
              <select
                id="herald-target"
                data-testid="herald-target"
                value={targetId}
                onChange={(e) => setTargetId(Number(e.target.value))}
              >
                {living.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
              <label htmlFor="herald-idea">The idea (at most 20 words)</label>
              <input
                id="herald-idea"
                type="text"
                data-testid="herald-idea"
                value={text}
                placeholder="Gather wood by the river."
                onChange={(e) => setText(e.target.value)}
              />
              <button
                type="button"
                data-testid="send-idea"
                disabled={busy}
                onClick={() => void send()}
              >
                Give the idea
              </button>
            </div>
          )}
          {last ? (
            <p className="qh-hint" data-testid="herald-last">
              Last night: {who(last.targetId)} — “{last.text}” —{' '}
              {last.perceived ? 'heard' : 'did not hear'}
            </p>
          ) : null}
        </>
      )}
      {error ? (
        <p className="qh-error" data-testid="herald-error">
          {error}
        </p>
      ) : null}
    </section>
  );
}
