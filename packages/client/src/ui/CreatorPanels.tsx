import { calendarAt } from '@qh/contracts';
import { ledgerDays } from './panels.js';
import { PanelFace, useOriginals } from './PanelPeople.js';
import { phrase } from './words.js';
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
      {prayers.length === 0 ? (
        <p className="qh-hint">
          When someone prays to you, their words and what led them to ask will appear here.
        </p>
      ) : null}
      {prayers.map((p) => (
        <article
          key={p.id}
          ref={p.id === openId ? opened : null}
          className={p.id === openId ? 'qh-prayer qh-prayer-open' : 'qh-prayer'}
          aria-current={p.id === openId ? 'true' : undefined}
          data-testid="prayer-row"
        >
          <div className="qh-identity">
            <PanelFace world={worldId} id={p.humanId} />
            <strong>{p.humanName}</strong>
          </div>
          <p className="qh-sub">
            {[p.context.needsText, p.context.placeText, p.context.eventText]
              .filter(Boolean)
              .map((t) => phrase(t!))
              .join(' · ')}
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
  const originals = useOriginals(worldId, rules);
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
      {rules.length === 0 ? (
        <p className="qh-hint">Send a commandment through the Voice to see how people understand it here.</p>
      ) : null}
      {rules.map((r) => (
        <article key={r.id} className="qh-rule" data-testid="covenant-rule">
          {originals.has(r.messageId) && (
            <>
              <small>Your words</small>
              <blockquote>{originals.get(r.messageId)}</blockquote>
            </>
          )}
          <strong>As people understand it</strong>
          <p>{r.text}</p>
          {originals.has(r.messageId) && (
            <p>
              {originals.get(r.messageId) === r.text ? 'Kept word for word.' : 'Retold in different words.'}
            </p>
          )}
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
  const [earlier, setEarlier] = useState(false);
  const path = '/worlds/' + worldId + '/ledger?limit=100';
  const [failed, setFailed] = useState(false);
  const merge = useCallback((rows: LedgerEntry[]) => {
    setEntries((old) =>
      [...new Map([...old, ...rows].map((e) => [e.seq, e])).values()].sort((a, b) => b.seq - a.seq),
    );
    setFailed(false);
  }, []);
  useEffect(() => {
    let gone = false;
    const refresh = async () => {
      try {
        const rows = await api.get<LedgerEntry[]>(path);
        if (!gone) {
          merge(rows);
          if (rows.length === 100) setEarlier(true);
        }
      } catch {
        if (!gone) setFailed(true);
      }
    };
    void refresh();
    const timer = setInterval(refresh, 2200);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [path, merge]);
  async function older() {
    const before = entries.at(-1)?.seq;
    try {
      const rows = await api.get<LedgerEntry[]>(path + '&before=' + before);
      setEarlier(rows.length === 100);
      merge(rows);
    } catch {
      setFailed(true);
    }
  }
  return (
    <section className="qh-panel" data-testid="ledger-panel" aria-label="The Ledger">
      <header className="qh-panel-head">
        <h2>The Ledger</h2>
        <button type="button" className="qh-small" onClick={onClose}>
          Close
        </button>
      </header>
      <p className="qh-hint">Everything you have done here, in order.</p>
      {failed ? (
        <p>The Ledger could not be read. Trying again shortly.</p>
      ) : entries.length === 0 ? (
        <p className="qh-hint">Shape someone or speak to them to open the first page.</p>
      ) : null}
      {[...ledgerDays(entries)].map(([day, list]) => {
        const cal = calendarAt(list[0]!.tick);
        return (
          <section className="qh-ledger-day" key={day}>
            <h3>
              Year {cal.year} · {cal.season} · Day {cal.dayOfSeason}
            </h3>
            <ol>
              {list.map((e) => (
                <li key={e.seq} data-testid="ledger-row" data-kind={e.kind}>
                  {phrase(e.summary)}
                </li>
              ))}
            </ol>
          </section>
        );
      })}
      {earlier ? <button onClick={() => void older()}>Earlier days</button> : null}
    </section>
  );
}
