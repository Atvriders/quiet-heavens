import { History } from './History.js';
import { phrase } from './words.js';
import { useEffect, useState } from 'react';
import type { ChronicleEntry, LedgerEntry } from '@qh/contracts';
import { api } from '../api/http.js';

/** P7.7 the chronicle reader: world and people entries newest first, paged by `before`. */
export function ChronicleReader({
  worldId,
  onClose,
  recap,
  inspect,
  visit,
}: {
  inspect: (id: number) => void;
  visit: () => void;
  recap: () => void;
  worldId: string;
  onClose: () => void;
}) {
  const [entries, setEntries] = useState<ChronicleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exhausted, setExhausted] = useState(false);
  const [pressureActs, setPressureActs] = useState<LedgerEntry[]>([]);
  const [history, showHistory] = useState(false);
  const PAGE = 50;

  useEffect(() => {
    let cancelled = false;
    api
      .get<ChronicleEntry[]>(`/worlds/${worldId}/chronicle?limit=${PAGE}`)
      .then((list) => {
        if (cancelled) return;
        setEntries(list);
        setExhausted(list.length < PAGE);
      })
      .catch((err: Error) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    api
      .get<LedgerEntry[]>(`/worlds/${worldId}/ledger?limit=100`)
      .then((list) => {
        if (cancelled) return;
        setPressureActs(
          list.filter(
            (e) =>
              e.kind === 'haven.granted' ||
              e.kind.startsWith('exodus.') ||
              e.kind.startsWith('persecution.') ||
              e.kind === 'intervention.counted' ||
              e.kind === 'sign.moved' ||
              e.kind.startsWith('herald.') ||
              e.kind === 'recitation' ||
              e.kind === 'copy_error_found' ||
              e.kind === 'messenger_denounced' ||
              e.kind === 'rescued' ||
              e.kind === 'kingdom.founded' ||
              e.kind === 'made_servants' ||
              e.kind === 'taken_to_serve' ||
              e.kind === 'missionary_preached' ||
              e.kind.startsWith('hunt.') ||
              e.kind === 'household_punished' ||
              e.kind === 'structure.built',
          ),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [worldId]);

  async function loadOlder() {
    const oldest = entries.at(-1);
    if (!oldest) return;
    try {
      setLoading(true);
      const list = await api.get<ChronicleEntry[]>(
        `/worlds/${worldId}/chronicle?limit=${PAGE}&before=${oldest.id}`,
      );
      setEntries((prev) => [...prev, ...list]);
      if (list.length < PAGE) setExhausted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the chronicle.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="qh-panel wide" data-testid="chronicle-reader" aria-label="Chronicle">
      <header className="qh-panel-head">
        <h2>Chronicle</h2>
        <button className="qh-small" data-testid="read-previously" onClick={recap}>
          Previously
        </button>
        <button type="button" className="qh-small" data-testid="chronicle-close" onClick={onClose}>
          Close
        </button>
      </header>
      <button
        className="qh-small"
        data-testid="read-history"
        aria-expanded={history}
        onClick={() => showHistory(!history)}
      >
        {history ? 'Close event records' : 'Event records'}
      </button>
      {history && <History world={worldId} inspect={inspect} visit={visit} />}
      {error ? (
        <p className="qh-error" role="alert">
          {error}
        </p>
      ) : null}
      {loading && entries.length === 0 ? <p className="qh-sub">Reading the chronicle…</p> : null}
      {!loading && entries.length === 0 && !error ? (
        <p className="qh-sub" data-testid="chronicle-empty">
          The first chapter will appear when a season or an age ends.
        </p>
      ) : null}
      <ol className="qh-chronicle-list">
        {[...entries]
          .sort((a, b) => b.toYear - a.toYear || b.id - a.id)
          .map((e) => (
            <li key={e.id} className="qh-chronicle-entry" data-testid="chronicle-entry" data-scope={e.scope}>
              <h3>{phrase(e.title)}</h3>
              <p className="qh-sub">
                Years {e.fromYear}–{e.toYear} · {e.scope === 'world' ? 'the world' : 'a people'}
              </p>
              <p>{phrase(e.text)}</p>
            </li>
          ))}
      </ol>
      {!exhausted && entries.length > 0 ? (
        <button
          type="button"
          className="qh-small"
          data-testid="chronicle-more"
          disabled={loading}
          onClick={() => void loadOlder()}
        >
          Load older entries
        </button>
      ) : null}
      {pressureActs.length > 0 ? (
        <section className="qh-chronicle-acts" aria-label="Marks, journeys and havens">
          <h3>Marks, journeys and havens</h3>
          <ul>
            {pressureActs.map((e) => (
              <li key={`act-${e.seq}`} data-testid="chronicle-act">
                {phrase(e.summary)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}
