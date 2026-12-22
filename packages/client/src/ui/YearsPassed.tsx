import { useEffect, useState } from 'react';
import type { ChronicleEntry, HumanView, LedgerEntry } from '@qh/contracts';
import { api } from '../api/http.js';
import { passing, type Before, type After } from './years.js';
import { phrase, sentence } from './words.js';

export function YearsPassed({
  worldId,
  start,
  end,
  close,
  open,
  inspect,
  visit,
}: {
  worldId: string;
  start: Before;
  end: After;
  close: () => void;
  open: (panel: 'chronicle' | 'ledger' | 'peoples' | 'charts') => void;
  inspect: (id: number) => void;
  visit: () => void;
}) {
  const [people, setPeople] = useState<HumanView[] | null>(null);
  const [chapters, setChapters] = useState<ChronicleEntry[]>([]);
  const [acts, setActs] = useState<LedgerEntry[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let gone = false;
    const base = '/worlds/' + worldId;
    const failed = () => {
      if (!gone) setUnavailable(true);
    };
    void api
      .get<HumanView[]>(base + '/humans')
      .then((rows) => !gone && setPeople(rows.filter((h) => h.alive)))
      .catch(failed);
    void api
      .get<ChronicleEntry[]>(base + '/chronicle?limit=50')
      .then((rows) => !gone && setChapters(rows))
      .catch(failed);
    void api
      .get<LedgerEntry[]>(base + '/ledger?limit=100')
      .then((rows) => !gone && setActs(rows))
      .catch(failed);
    return () => {
      gone = true;
    };
  }, [worldId]);
  const report = passing(start, end, people ?? start.people, chapters, acts);
  const different = report.after - report.before;
  return (
    <section className="qh-panel qh-years-passed" aria-label="Years passed" data-testid="years-passed">
      <header className="qh-panel-head">
        <h2>
          Years {end.fromYear}–{end.toYear}
        </h2>
        <button onClick={close} className="qh-small">
          Close
        </button>
      </header>
      <button className="qh-counts" onClick={() => open('charts')}>
        <span>
          Before<b data-testid="years-before">{report.before}</b>
        </span>
        <span>→</span>
        <span>
          Now<b data-testid="years-after">{report.after}</b>
        </span>
      </button>
      <p>
        {different
          ? Math.abs(different) + (different > 0 ? ' more' : ' fewer') + ' people live here.'
          : 'The population is unchanged.'}
      </p>
      {report.allGone && <p>No one who was alive before these years is still living.</p>}
      <button className="qh-small" onClick={visit}>
        Visit the village
      </button>{' '}
      <button className="qh-small" onClick={() => open('peoples')}>
        Meet the peoples
      </button>
      {unavailable && <p>Some records could not be read. Open the Chronicle or Ledger to try again.</p>}
      <h3>From the Chronicle</h3>
      {report.chapters.length ? (
        report.chapters.map((chapter) => (
          <button className="qh-record" key={chapter.id} onClick={() => open('chronicle')}>
            <strong>{phrase(chapter.title)}</strong>
            <span>{phrase(chapter.text)}</span>
          </button>
        ))
      ) : (
        <p>No new chapter yet. The Ledger records the passage of time.</p>
      )}
      <h3>In the Ledger</h3>
      {report.acts.length ? (
        report.acts.map((act) => (
          <button className="qh-record" key={act.seq} onClick={() => open('ledger')}>
            {sentence(phrase(act.summary))}
          </button>
        ))
      ) : (
        <button className="qh-record" onClick={() => open('ledger')}>
          Read earlier entries
        </button>
      )}
      {report.deaths.length > 0 && (
        <>
          <h3>In memory</h3>
          <p>Choose a name to read their story.</p>
          <div className="qh-names">
            {report.deaths.map((p) => (
              <button key={p.id} className="qh-small" onClick={() => inspect(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
