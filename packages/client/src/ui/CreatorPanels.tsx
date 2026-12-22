import { phrase, sentence } from './words.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CovenantRule, LedgerEntry, PrayerView } from '@qh/contracts';
import { api } from '../api/http.js';

/** C-API prayers: the Creator's inbox. `openId` is the prayer the world stopped for. */
export function PrayersInbox({
  onClose,
  worldId,
  openId = null,
  onAnswer,
}: {
  worldId: string;
  onClose: () => void;
  openId?: number | null;
  onAnswer: (humanId: number) => void;
}) {
  const [prayers, setPrayers] = useState<PrayerView[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPrayers(await api.get<PrayerView[]>(`/worlds/${worldId}/prayers?status=open`));
    } catch (err) {
      setError((err as Error).message);
    }
  }, [worldId]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 4000);
    return () => clearInterval(timer);
  }, [load]);

  // Bring the prayer the world stopped for into view, once it is in the list.
  const opened = useRef<HTMLElement | null>(null);
  const listed = prayers.some((p) => p.id === openId);
  useEffect(() => {
    if (listed) opened.current?.scrollIntoView({ block: 'nearest' });
  }, [listed, openId]);

  const dismiss = async (id: number) => {
    await api.post(`/worlds/${worldId}/prayers/${id}/dismiss`);
    await load();
  };

  return (
    <section className="qh-panel" data-testid="prayers-inbox" aria-label="Prayers">
      <header className="qh-panel-head">
        <h2>Prayers</h2>
        <button type="button" className="qh-small" onClick={onClose}>
          Close
        </button>
      </header>
      {prayers.length === 0 ? <p className="qh-hint">No one is asking.</p> : null}
      {prayers.map((p) => (
        <article
          key={p.id}
          ref={p.id === openId ? opened : null}
          className={p.id === openId ? 'qh-prayer qh-prayer-open' : 'qh-prayer'}
          aria-current={p.id === openId ? 'true' : undefined}
          data-testid="prayer-row"
        >
          <p>
            <strong>{p.humanName}</strong> ({p.context.needsText || 'content'}, {p.context.placeText})
          </p>
          <blockquote>{p.text}</blockquote>
          <button
            type="button"
            className="qh-small"
            onClick={() => onAnswer(p.humanId)}
            data-testid="prayer-answer"
          >
            Answer
          </button>{' '}
          <button
            type="button"
            className="qh-small"
            onClick={() => void dismiss(p.id)}
            data-testid="prayer-dismiss"
          >
            Dismiss
          </button>
        </article>
      ))}
      {error ? <p className="qh-error">{error}</p> : null}
    </section>
  );
}

/** C-API covenant: the rules this world lives by. */
export function CovenantPanel({ worldId, onClose }: { worldId: string; onClose: () => void }) {
  const [rules, setRules] = useState<CovenantRule[]>([]);
  useEffect(() => {
    // A commandment is compiled by a mind at the next hour boundary, so the
    // panel keeps looking rather than snapshotting an empty list.
    const load = () =>
      void api
        .get<CovenantRule[]>(`/worlds/${worldId}/covenant`)
        .then(setRules)
        .catch(() => setRules([]));
    load();
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [worldId]);
  return (
    <section className="qh-panel" data-testid="covenant-panel" aria-label="Covenant">
      <header className="qh-panel-head">
        <h2>Covenant</h2>
        <button type="button" className="qh-small" onClick={onClose}>
          Close
        </button>
      </header>
      {rules.length === 0 ? <p className="qh-hint">Nothing has been commanded yet.</p> : null}
      {rules.map((r) => (
        <article key={r.id} className="qh-rule" data-testid="covenant-rule">
          <p>{r.text}</p>
          <p className="qh-hint">
            {r.checkable ? (r.mode === 'FORBID' ? 'Forbidden' : 'Required') : 'Remembered as a story'}
          </p>
        </article>
      ))}
    </section>
  );
}

/** C-API ledger: every act of the Creator (design §10). The vows have a panel of their own. */
export function LedgerPanel({ worldId, onClose }: { worldId: string; onClose: () => void }) {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  useEffect(() => {
    void api
      .get<LedgerEntry[]>(`/worlds/${worldId}/ledger?limit=100`)
      .then(setEntries)
      .catch(() => setEntries([]));
  }, [worldId]);
  return (
    <section className="qh-panel" data-testid="ledger-panel" aria-label="The Ledger">
      <header className="qh-panel-head">
        <h2>The Ledger</h2>
        <button type="button" className="qh-small" onClick={onClose}>
          Close
        </button>
      </header>
      <p className="qh-hint">Everything you have done here, in order.</p>
      {entries.length === 0 ? <p className="qh-hint">Nothing yet.</p> : null}
      <ol>
        {entries.map((e) => (
          <li key={e.seq} data-testid="ledger-row" data-kind={e.kind}>
            {sentence(phrase(e.summary))}
          </li>
        ))}
      </ol>
    </section>
  );
}
