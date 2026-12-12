import { useCallback, useEffect, useState } from 'react';
import type { CovenantRule, LedgerEntry, PrayerView } from '@qh/contracts';
import { api } from '../api/http.js';

/** C-API prayers: the Creator's inbox. */
export function PrayersInbox({ worldId }: { worldId: string }) {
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

  const dismiss = async (id: number) => {
    await api.post(`/worlds/${worldId}/prayers/${id}/dismiss`);
    await load();
  };

  return (
    <section className="qh-panel" data-testid="prayers-inbox" aria-label="Prayers">
      <h2>Prayers</h2>
      {prayers.length === 0 ? <p className="qh-hint">No one is asking.</p> : null}
      {prayers.map((p) => (
        <article key={p.id} className="qh-prayer" data-testid="prayer-row">
          <p>
            <strong>{p.humanName}</strong> ({p.context.needsText || 'content'}, {p.context.placeText})
          </p>
          <blockquote>{p.text}</blockquote>
          <button type="button" className="qh-small" onClick={() => void dismiss(p.id)} data-testid="prayer-dismiss">
            Dismiss
          </button>
        </article>
      ))}
      {error ? <p className="qh-error">{error}</p> : null}
    </section>
  );
}

/** C-API covenant: the rules this world lives by. */
export function CovenantPanel({ worldId }: { worldId: string }) {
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
      <h2>Covenant</h2>
      {rules.length === 0 ? <p className="qh-hint">Nothing has been commanded yet.</p> : null}
      {rules.map((r) => (
        <article key={r.id} className="qh-rule" data-testid="covenant-rule">
          <p>{r.text}</p>
          <p className="qh-hint">
            {r.mode} {r.action} · {r.checkable ? 'checked' : 'kept as a story'}
          </p>
        </article>
      ))}
    </section>
  );
}

/** C-API ledger: every act of the Creator, headed The Vows (design §10). */
export function LedgerPanel({ worldId }: { worldId: string }) {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  useEffect(() => {
    void api
      .get<LedgerEntry[]>(`/worlds/${worldId}/ledger?limit=100`)
      .then(setEntries)
      .catch(() => setEntries([]));
  }, [worldId]);
  return (
    <section className="qh-panel" data-testid="ledger-panel" aria-label="The Vows">
      <h2>The Vows</h2>
      {entries.length === 0 ? <p className="qh-hint">Nothing yet.</p> : null}
      <ol>
        {entries.map((e) => (
          <li key={e.seq} data-testid="ledger-row">
            <strong>{e.kind}</strong> — {e.summary}
          </li>
        ))}
      </ol>
    </section>
  );
}
